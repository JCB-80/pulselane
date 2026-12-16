import {CAST} from '../../src/config/cast.ts';
// Run from any working directory with Node 22.18+ and FFmpeg (libmp3lame).
import {build} from 'esbuild';
import {BUILTIN_TRACKS as tracks,WING_MODELS} from '../../src/config/gameConfig.ts';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync as read,writeFileSync as write,existsSync,copyFileSync,mkdirSync,renameSync} from 'node:fs';
import {dirname,join,resolve,basename} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../',import.meta.url));
const arg=process.argv.indexOf('--out');
const out=arg===-1?join(root,'ios/Web'):resolve(process.argv[arg+1]);
const config=read(join(root,'src/config/gameConfig.ts'),'utf8');
if(tracks.length!==25||tracks.some((track,i)=>track.stageNo!==i+1 ||
  !/^\.\/music\/[\w/-]+\.(ogg|mp3)$/.test(track.audioUrl)))throw Error('Expected all 25 songs, in stage order');
const audio=url=>url.replace(/\.ogg$/,'.mp3');
const appleConfig=tracks.reduce((source,track)=>{
  if(!source.includes(track.audioUrl)) throw Error('Missing track path '+track.id);
  return source.replaceAll(track.audioUrl,audio(track.audioUrl));
},config);
mkdirSync(join(out,'sfx'),{recursive:true});
for(const cue of ['crazy-hand.mp3','god-hand.mp3']){
  copyFileSync(join(root,'public/sfx',cue),join(out,'sfx',cue));
}
mkdirSync(join(out,'art'),{recursive:true});
for(const art of ['concert-sets','eclipse-arena','pulse-stage-lobby-v1','sunset-arena','touring-stack','track-sleeves','store-art','studio-art','headliner','festival-pack','tour-posters']){
  copyFileSync(join(root,'public/art',art+'.png'),join(out,'art',art+'.png'));
}
// Read one character at a time on madhand://app. No local cross-file XHR.
mkdirSync(join(out,'art/cast'),{recursive:true});
for(const [name] of CAST){
  const data=read(join(root,'public/art/cast',name+'.glb')).toString('base64');
  write(join(out,'art/cast',name+'.js'),'window.madhandCastFiles['+JSON.stringify(name)+']="'+data+'";');
}
// A classic script also works on early WKWebView. Do not inject Vite's
// module preload code, which assumes fetch on every protocol.
await build({
  absWorkingDir:root,entryPoints:['ios/Scripts/boot.ts'],bundle:true,format:'iife',
  target:'safari12',platform:'browser',minify:true,legalComments:'eof',charset:'utf8',
  define:{__MADHAND_CAST_SCRIPTS__:"true",__MADHAND_FLIGHTS__:JSON.stringify(Object.fromEntries(
    Object.entries(WING_MODELS).map(([id,{file}])=>[id,read(join(root,'public/art',file)).toString('base64')])
  ))},
  outfile:join(out,'madhand.js'),
  plugins:[{name:'ios-bundle',setup(b){
    b.onLoad({filter:/gameConfig\.ts$/},()=>({contents:appleConfig,loader:'ts'}));
    b.onResolve({filter:/\.css\?raw$/},args=>({path:resolve(args.resolveDir,args.path.slice(0,-4)),namespace:'sheet'}));
    b.onLoad({filter:/.*/,namespace:'sheet'},args=>({contents:read(args.path,'utf8'),loader:'text'}));
  }}],
});
const html=read(join(root,'index.html'),'utf8')
  .replace('<html lang="ko">','<html lang="ko" data-platform="ios">')
  .replace('<script type="module" src="/src/main.ts"></script>',
    '<link rel="stylesheet" href="./mobile.css"><script src="./madhand.js"></script>');
if(!html.includes('src="./madhand.js"') || !html.includes('data-platform="ios"'))throw Error('Unknown HTML entry point');
write(join(out,'index.html'),html);
copyFileSync(join(root,'ios/Scripts/mobile.css'),join(out,'mobile.css'));
copyFileSync(join(root,'node_modules/three/LICENSE'),join(out,'THREE-LICENSE.txt'));
function ffmpeg(args){
  const r=spawnSync(process.env.FFMPEG||'ffmpeg',['-nostdin','-hide_banner','-loglevel','error',...args],{encoding:'utf8'});
  if(r.status!==0)throw new Error(String(r.error||r.stderr||'FFmpeg failed'));
  return r.stdout;
}
const sha=file=>createHash('sha256').update(read(file)).digest('hex');
const manifest=join(out,'tracks.json');
const last=existsSync(manifest)?JSON.parse(read(manifest,'utf8')):[];
const records=[];
for(const {stageNo:n,durationSec:duration,audioUrl:url} of tracks){
  const input=join(root,'public',url),dest=join(out,audio(url));
  const source=sha(input);
  const previous=last.find(t=>t.stage===n && t.source===source);
  mkdirSync(dirname(dest),{recursive:true});
  let seconds;
  if(previous&&existsSync(dest)&&sha(dest)===previous.sha256){
    seconds=previous.seconds;
  }else{
    const scratch=dest+'.partial.mp3';
    if(input.endsWith('.mp3'))copyFileSync(input,scratch);
    else ffmpeg(['-y','-i',input,'-map','0:a:0','-map_metadata','-1','-vn','-c:a','libmp3lame','-b:a','192k','-threads','1','-write_xing','1',scratch]);
    const proof=ffmpeg(['-progress','pipe:1','-i',scratch,'-map','0:a:0','-f','null','-']);
    const times=[...proof.matchAll(/out_time_us=(\d+)/g)];
    seconds=Number(times[times.length-1]?.[1])/1e6;
    if(!(seconds>0))throw Error('Empty or unreadable audio '+n);
    renameSync(scratch,dest);
  }
  if(!Number.isFinite(seconds)||Math.abs(seconds-duration)>=.1)throw Error('Chart length mismatch at '+n+': '+seconds+' / '+duration);
  records.push({stage:n,path:audio(url),seconds,source,sha256:sha(dest)});
  console.log('ST.'+n,basename(dest),seconds);
}
write(manifest,JSON.stringify(records,null,2)+'\n');
console.log('MADHAND iOS prepared',records.length,'tracks in',out);
