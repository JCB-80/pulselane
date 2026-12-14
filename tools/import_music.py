"""Import numbered songs while keeping the existing stage IDs and progression data.

Use --inspect for source analysis. Mastering should run in the shared build queue.
The originals stay read-only. The catalog is switched only after every file decodes.
"""
from pathlib import Path
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess as sp

os.environ["OPENBLAS_NUM_THREADS"] = "1"
os.environ["OMP_NUM_THREADS"] = "1"
import numpy as np
from measure_music import RATE, FPS, HOP, attacks, pitch, pulse_positions

# Pulse estimates for this session, using half/double time where appropriate.
# Stage 4 can be supplied independently, using its measured pulse.
TEMPOS = [92,111,104,None,120,130,125.4,130,130,136,140,140,140,150,168,160,171.42857,168,184,168,185,210,210,130,150]
FFMPEG = os.environ.get('NEON_FFMPEG','ffmpeg')
CONFIG = Path('src/config/gameConfig.ts')


def decoded(path):
    data = sp.check_output([FFMPEG,'-v','error','-threads','1','-i',str(path),'-ar',str(RATE),
                            '-ac','1','-f','f32le','pipe:1'])
    return np.frombuffer(data,dtype='<f4')


def tempo_of(env, target):
    signal = env-env.mean()
    ac = np.fft.irfft(abs(np.fft.rfft(signal,n=2*len(signal)))**2)[:4000]
    bpm = np.arange(67,218,.05)
    score = sum(np.interp(m*FPS*60/bpm,np.arange(len(ac)),ac)*w
                for m,w in [(1,1),(2,.9),(3,.6),(4,.8),(6,.45)])
    score *= np.exp(-.22*np.abs(np.log2(bpm/target)))
    return round(float(bpm[score.argmax()]),2)


def timing(pcm, bpm, speed=1):
    env = attacks(pcm)
    period = 60*FPS/bpm
    # Follow the local phase over the entire take, retaining the ordering of the score.
    start = pulse_positions(env,period)[0]
    if start<0:
        start += period
    ticks = np.arange(start,len(env)-1,period/2)
    # A second, shorter analysis window helps separate a quiet drum hit from a sustained pad.
    frames = np.lib.stride_tricks.sliding_window_view(pcm, 144)[::HOP]
    bands = np.sqrt(np.abs(np.fft.rfft(frames*np.hanning(144), axis=1)))
    change = np.maximum(0,np.diff(bands,axis=0)[1:])
    local = change[:,1:9].mean(axis=1) + 1.6*change[:,9:].mean(axis=1)
    local = np.convolve(np.pad(local,(6,0)),[1,2,1],mode='same')[:len(env)]
    local /= max(1e-6,np.percentile(local,93))
    prominent = np.maximum(0,local - np.convolve(local,np.ones(57)/57,mode='same'))
    clarity = np.minimum(1.4,1.8*prominent)
    # Select one smooth tempo path through the varying local phases. Short syncopations
    # may be accents, but must not move the entire downbeat grid by an eighth note.
    offsets = np.arange(-round(.45*period),round(.45*period)+1)
    evidence = .50*env + .50*clarity
    candidates = evidence[np.clip(np.rint(ticks[:,None]+offsets).astype(int),0,len(env)-1)]
    weight = candidates[::2].copy()
    weight[:len(candidates[1::2])] += .44*candidates[1::2]
    weight -= .18*(offsets/(.45*period))**2
    cost = ((offsets[:,None]-offsets[None,:])/(.09*period))**2
    previous = np.zeros_like(weight,dtype=int)
    values = weight[0]
    for k in range(1,len(weight)):
        options = values[None,:]-cost
        previous[k]=np.argmax(options,axis=1)
        values=weight[k]+options[np.arange(len(offsets)),previous[k]]
    selected=int(values.argmax())
    lead=[]
    for k in range(len(weight)-1,-1,-1):
        lead.append(offsets[selected])
        selected=previous[k,selected]
    smooth=np.convolve(np.pad(lead[::-1],1,mode='edge'),[.16,.68,.16],mode='valid')
    ticks+=np.interp(np.arange(len(ticks)),np.arange(len(smooth))*2,smooth)
    ticks[0]=max(0,ticks[0])
    # Preserve a readable 126ms minimum interval in the fastest performed passages.
    minimum = min(.48*period,.127*FPS*speed)
    limit = min(.043*FPS,period*.13)
    grid=[]
    last=-1e4
    for index,t in enumerate(ticks):
        lo=max(0,round(t-limit))
        hi=min(len(env),round(t+limit)+1)
        if lo>=hi:
            break
        near=evidence[lo:hi]*(1-.4*((np.arange(lo,hi)-t)/limit)**2)
        k=int(np.argmax(near))
        peak=near[k]
        onset=lo+k if peak>=.2 else t
        latest=ticks[index+1]-minimum if index+1<len(ticks) else t+limit
        at=max(0,last+minimum,min(latest,onset))
        if at>=len(env)-2:
            break
        last=at
        rms=float(env[max(0,round(at)-7):round(at)+8].max())
        value=min(1.,max(0.,peak if abs(at-onset)<8 else rms))
        # A bar is optional in a sustained passage. Do not demand a tap if two
        # different window sizes both show a flat envelope near the target.
        band=clarity[max(0,round(at)-14):round(at)+15]
        if not len(band) or (band.max()<.15 and value<.75):
            value=0
        grid.append([round(at*1000/FPS),round(100*value),pitch(pcm,round(at*HOP))])
    return grid


def render(src, target, ratio, duration):
    # Joint stereo, preserve the key and the vocal formants. Leave source files untouched.
    if target.exists():
        return
    tmp=target.with_suffix('.part.ogg')
    chain=(f'rubberband=tempo={ratio:.10f}:pitch=1:channels=together:formant=preserved,'
           f'apad,atrim=duration={duration:.7f}')
    sp.run([FFMPEG,'-nostdin','-v','error','-y','-threads','1','-filter_threads','1','-i',str(src),
            '-vn','-map_metadata','-1','-af',chain,'-c:a','libvorbis','-q:a','6','-threads','1',str(tmp)],check=True)
    if abs(len(decoded(tmp))/RATE-duration)>.04:
        raise RuntimeError('Master duration mismatch: '+str(src))
    tmp.replace(target)


def write_json(path,obj):
    text = '{\n'+',\n'.join('  '+json.dumps(k)+': '+json.dumps(v,ensure_ascii=False,separators=(',',':'))
                               for k,v in obj.items())+'\n}\n'
    path.write_text(text,encoding='utf8')


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('folder',type=Path)
    parser.add_argument('work',type=Path)
    parser.add_argument('--inspect',action='store_true')
    parser.add_argument('--stage-four-bpm',type=float)
    args=parser.parse_args()
    args.work.mkdir(exist_ok=True,parents=True)
    items={}
    for path in args.folder.iterdir():
        match=re.fullmatch(r'0*(\d{1,2})[\s._-]*(.+)',path.stem)
        if path.suffix.lower()!='.mp3' or not match:
            continue
        n=int(match[1])
        if not 1<=n<=25 or n in items:
            raise ValueError('Duplicate or invalid stage: '+str(path))
        title=re.sub(r'[_\s]+',' ',match[2]).strip()
        if not title or any(ch in title for ch in '<>&"'):
            raise ValueError('Unsupported display title')
        items[n]=(path,title)
    missing=set(range(1,26))-items.keys()
    if missing-{4}:
        raise ValueError('Missing numbered recordings: '+str(missing))
    tracks=json.loads(sp.check_output(['node','-e',"console.log(JSON.stringify(require('./src/config/gameConfig.ts').BUILTIN_TRACKS))"]))
    sections = [json.loads(Path('src/audio/'+name).read_text(encoding='utf8'))
                for name in ('songBeats.json','hardcoreBeats.json')]
    manifest={}
    for track in tracks:
        n=track['stageNo']
        if n not in items:
            print('Keep existing:',n,track['title'],flush=True)
            continue
        src,title=items[n]
        target=track['bpm']
        source_hash=hashlib.sha256(src.read_bytes()).hexdigest()
        original=decoded(src)
        tempo=TEMPOS[n-1] or args.stage_four_bpm or tempo_of(attacks(original),target)
        ratio=target/tempo
        duration=len(original)/RATE/ratio
        direct=abs(ratio-1)<1e-6
        filename=f'{n:02}-{source_hash[:10]}-{target}'+('.mp3' if direct else '.ogg')
        asset=args.work/filename
        if args.inspect:
            grid=timing(original,tempo,ratio)
            # Source-only preview. The final chart is measured against the actual delivered file.
            for row in grid:
                row[0]=round(row[0]/ratio)
        else:
            if direct:
                shutil.copyfile(src,asset)
            else:
                render(src,asset,ratio,duration)
            pcm=decoded(asset)
            if abs(len(pcm)/RATE-duration)>.04 or not np.isfinite(pcm).all():
                raise ValueError('Invalid master for '+str(n))
            duration=len(pcm)/RATE
            grid=timing(pcm,target)
        score={'sha256':source_hash if args.inspect else hashlib.sha256(asset.read_bytes()).hexdigest(),
               'originalSha256':source_hash,'originalBpm':tempo,'tempo':target,'grid':grid}
        sections[int(n>20)][track['id']]=score
        track.update(title=title,artist='PulseLane',genre=track['difficulty'].title(),durationSec=round(duration,5),
                     sourceBpm=target,speedMult=1,audioUrl='./music/sets/'+filename)
        manifest[str(n)]={'title':title,'stage':n,'file':src.name,'sourceBpm':tempo,'bpm':target,
                          'seconds':track['durationSec'],'rawSeconds':len(original)/RATE,'sourceSha256':source_hash,
                          'asset':filename,'sha256':score['sha256']}
        print(n,title,'%.2fs'%duration,tempo,'->',target,len(grid)//2,'beats',flush=True)
    write_json(args.work/'manifest.json',manifest)
    # Keep all game and leaderboard IDs stable. Only the performance fields change.
    text=CONFIG.read_text(encoding='utf8')
    start=text.index("  // === LV.01", text.index('export const BUILTIN_TRACKS')) if "  // === LV.01" in text else text.index('  // Performance catalog')
    end=text.index('] as const).map(track =>',start)
    result=['  // Performance catalog. Stage IDs are stable across changes to music.']
    for t in tracks:
        fields=['id','stageNo','title','artist','genre','bpm','sourceBpm','durationSec','difficulty','accentHex','secondaryHex','bgHex','seed','audioUrl']
        t.setdefault('sourceBpm',round(t['bpm']/t['speedMult'],5))
        def ts(key):
            val=t[key]
            return f'0x{val:06x}' if key.endswith('Hex') else json.dumps(val,ensure_ascii=False)
        result.append('  {')
        for keys in (fields[:3],fields[3:5],fields[5:9],fields[9:13],fields[13:]):
            result.append('    '+', '.join(k+': '+ts(k) for k in keys)+',')
        result.append('  },')
    (args.work/'gameConfig.ts').write_text(text[:start]+'\n'.join(result)+'\n'+text[end:],encoding='utf8')
    for name,section in zip(('songBeats.json','hardcoreBeats.json'),sections):
        write_json(args.work/name,section)
    if args.inspect:
        return
    dest=Path('public/music/sets')
    dest.mkdir(exist_ok=True)
    for item in manifest.values():
        asset=dest/item['asset']
        if asset.exists() and hashlib.sha256(asset.read_bytes()).hexdigest()!=item['sha256']:
            raise RuntimeError('Conflicting music asset '+str(asset))
        if not asset.exists():
            shutil.copyfile(args.work/asset.name,asset)
        if hashlib.sha256(asset.read_bytes()).hexdigest()!=item['sha256']:
            raise RuntimeError('Copy check failed: '+str(asset))
    for path in (Path('src/audio/songBeats.json'),Path('src/audio/hardcoreBeats.json'),CONFIG):
        tmp=path.with_suffix(path.suffix+'.importing')
        shutil.copyfile(args.work/path.name,tmp)
        tmp.replace(path)
    print('Imported',len(items),'verified songs. Preserved stage numbers:',sorted(missing))


if __name__ == '__main__':
    main()
