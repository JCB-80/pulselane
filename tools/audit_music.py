"""Independent 12 kHz transient check. Does not import the chart's estimator.

Decodes a second PCM stream, finds all spectral peaks *before* seeing the expected
event times, and matches the nearest prominent peak. A missing peak is counted
as unconfirmed. This cannot measure speaker-to-finger latency.
"""
import argparse
import csv
import json
import os
from pathlib import Path
import subprocess as sp

os.environ['OPENBLAS_NUM_THREADS']='1'
os.environ['OMP_NUM_THREADS']='1'
import numpy as np

SR=12000
HOP=48
WIN=256


def transients(samples):
    frames=np.lib.stride_tricks.sliding_window_view(samples,WIN)[::HOP]
    # Half-wave rectified spectral changes in four registers, a different window,
    # hop and weighting than the data used to build the beat maps.
    diff=np.maximum(0,np.diff(np.sqrt(np.abs(np.fft.rfft(frames*np.hanning(WIN),axis=1))),axis=0))
    trace=np.zeros(len(diff))
    for start,end,weight in [(1,5,1.4),(5,15,1),(15,48,1),(48,115,.8)]:
        local=diff[:,start:end].mean(axis=1)
        trace+=weight*local/(1e-6+np.percentile(local,90))
    trace=np.convolve(trace,[.18,.64,.18],mode='same')
    threshold=np.maximum(.17*np.percentile(trace,92),np.convolve(trace,np.ones(49)/49,'same')*1.17)
    mask=(trace>=np.roll(trace,1))&(trace>np.roll(trace,-1))&(trace>threshold)
    candidates=np.flatnonzero(mask)
    selected=[]
    for p in candidates:
        if selected and p-selected[-1]<10:
            if trace[p]>trace[selected[-1]]:
                selected[-1]=p
        else:
            selected.append(p)
    return (np.array(selected)*HOP+HOP+WIN/2)/SR


def measure(path,times,speed):
    raw=sp.check_output([os.environ.get('NEON_FFMPEG','ffmpeg'),'-v','error','-threads','1',
                         '-i',str(path),'-ar',str(SR),'-ac','1','-f','f32le','pipe:1'])
    peaks=transients(np.frombuffer(raw,dtype='<f4'))
    signed=[]
    for t in times:
        p=int(np.searchsorted(peaks,t))
        nearest=min(peaks[max(0,p-1):p+1],key=lambda x:abs(t-x),default=9999)
        delta=(t-nearest)*1000/speed
        signed.append(round(float(delta),2) if abs(delta)<100 else None)
    return signed


def summary(delta):
    known=np.abs([v for v in delta if v is not None])
    return dict(total=len(delta),ok53=int(sum(known<=53)),ok25=int(sum(known<=25)),
                unknown=len(delta)-len(known),median=round(float(np.median(known)),1),
                p90=round(float(np.percentile(known,90)),1))


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('output',type=Path)
    ap.add_argument('--sources',type=Path)
    ap.add_argument('--plan',type=Path)
    args=ap.parse_args()
    code=['node','tests/beat-events.cjs']
    if args.plan:
        code.append(str(args.plan.resolve()))
        plan=json.loads((args.plan/'manifest.json').read_text(encoding='utf8'))
    chart=json.loads(sp.check_output(code))
    result=[]
    all_delta=[]
    all_launch=[]
    supplied={'press':[],'launch':[],'control':[]}
    for t in chart:
        if args.sources:
            if str(t['stage']) not in plan:
                continue
            entry=plan[str(t['stage'])]
            file=args.sources/entry['file']
            speed=entry['bpm']/entry['sourceBpm']
            seconds=[e['press']*speed for e in t['events']]
            launch=[e['launch']*speed for e in t['events']]
            quarter=15/entry['sourceBpm']
            # Source-only audit reports original file milliseconds.
            speed=1
        else:
            file=Path('public')/t['file']
            speed=t['speedMult']
            seconds=[e['press'] for e in t['events']]
            launch=[e['launch'] for e in t['events']]
            quarter=15*speed/t['bpm']
        # A dense mix can contain many attacks near arbitrary timestamps. Check
        # the same note pattern shifted a quarter of one beat as a control.
        count=len(seconds)
        measured=measure(file,seconds+launch+[s+quarter for s in seconds],speed)
        delta,early,control=measured[:count],measured[count:2*count],measured[2*count:]
        if t['imported']:
            supplied['press']+=delta
            supplied['launch']+=early
            supplied['control']+=control
        row={'stage':t['stage'],'title':t['title'],**summary(delta),
             **{'launch_'+k:v for k,v in summary(early).items() if k!='total'},
             'control25':summary(control)['ok25']}
        print(row['stage'],row['ok53'],'/',row['total'],row['median'],row['p90'],row['unknown'],flush=True)
        result.append(row)
        all_delta+=delta
        all_launch+=early
        for e,v,w in zip(t['events'],delta,early):
            e['errorMs']=v
            e['launchErrorMs']=w
    args.output.mkdir(parents=True,exist_ok=True)
    data={'mode':'original' if args.sources else 'game','summary':summary(all_delta),'launch':summary(all_launch),'stages':result}
    data['supplied']={key:summary(values) for key,values in supplied.items() if values}
    (args.output/'beat-check.json').write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')
    (args.output/'events.json').write_text(json.dumps([t for t in chart if 'errorMs' in t['events'][0]],ensure_ascii=False),encoding='utf8')
    with (args.output/'beat-check.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f)
        w.writerow(['단계','곡명','입력 시점 수','±53ms 이내','±25ms 이내','100ms 내 검출 불가','절대 오차 중앙값(ms)','90백분위(ms)',
                    '출발 ±53ms 이내','출발 ±25ms 이내','출발 100ms 내 검출 불가','출발 절대 오차 중앙값(ms)','출발 90백분위(ms)','비교용 ¼박 늦췄을 때 ±25ms 이내'])
        for r in result:
            w.writerow(r.values())
    print('Press',data['summary'])
    print('Launch',data['launch'])


if __name__=='__main__':
    main()
