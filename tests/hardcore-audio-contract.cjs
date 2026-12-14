/* Independently decode the imported recordings. Check each playable attack against
 * actual sound and compare the pitched events with a transposed control. */
const assert=require('node:assert/strict');
const cp=require('node:child_process');
const {BUILTIN_TRACKS}=require('../src/config/gameConfig.ts');
const {generateSekaiChartFromAudio}=require('../src/gameplay/SekaiChart.ts');
const {RailTimeline}=require('../src/render/StageRig.ts');
const maps={...require('../src/audio/songBeats.json'),...require('../src/audio/hardcoreBeats.json')};
const rate=12000;
function partial(pcm,sec,midi) {
  const start=Math.round((sec+.021)*rate);
  const phase=2*Math.PI*440*2**((midi-69)/12)/rate;
  const stepCos=Math.cos(phase),stepSin=Math.sin(phase);
  let c=0,s=0,x=1,y=0;
  for(let i=0;i<1090;i++) {
    const p=pcm[start+i]; c+=x*p;s+=y*p;
    const next=x*stepCos-y*stepSin;
    y=y*stepCos+x*stepSin;x=next;
  }
  return Math.hypot(c,s);
}
let heads=0, events=0;
for (const t of BUILTIN_TRACKS){
  const score=maps[t.id];
  assert(score,t.title);
  const notes=generateSekaiChartFromAudio({duration:t.durationSec},t.difficulty,t.seed,t.stageNo,score.grid,t.speedMult);
  const timeline=new RailTimeline(score.grid,notes,t.stageNo,9.5,t.speedMult,t.bpm);
  const measured=new Set(score.grid.map(g=>g[0]));
  assert.equal(timeline.shots.length,notes.length);
  for(const {at,note} of timeline.shots) {
    assert(measured.has(Math.round(at*1000)),t.title+' pulse outside recorded grid');
    timeline.setTime(at-.0001);
    assert(timeline.depth(note.timeSec)>1);
    timeline.setTime(at);
    assert(Math.abs(timeline.stroke[note.lane]-1)<1e-7);
    assert.equal(timeline.depth(note.timeSec),1);
    timeline.setTime(note.timeSec);
    assert.equal(timeline.depth(note.timeSec),0);
    heads++;
  }
  const raw=cp.execFileSync(process.env.NEON_FFMPEG||'ffmpeg',['-v','error','-threads','1','-i','public/'+t.audioUrl,
    '-ac','1','-ar',String(rate),'-f','f32le','pipe:1'],{maxBuffer:20000000});
  const pcm=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4);
  assert(Math.abs(pcm.length/rate-t.durationSec)<.04);
  let last=-1,strong=0,pitched=0,played=0;
  for(const n of notes){
    if(n.timeSec===last)continue;
    last=n.timeSec; played++;
    const s=Math.round(n.timeSec*rate);
    let peak=0;
    for(let i=s-210;i<s+1050;i++)peak=Math.max(peak,Math.abs(pcm[i]));
    assert(peak>.0009,t.title+' silent at '+n.timeSec);
    if(n.midi){
      pitched++;
      const strength=m=>Math.max(partial(pcm,n.timeSec,m-.24),partial(pcm,n.timeSec,m),partial(pcm,n.timeSec,m+.24));
      if(strength(n.midi)>strength(n.midi+5))strong++;
    }
  }
  assert(pitched>0 && strong/pitched>.55,t.title+' pitch vs +5 control '+strong+'/'+pitched);
  console.log(t.stageNo,t.title,played,'audible attacks, pitch vs +5 control',strong,'/',pitched);
  events+=played;
}
console.log('25 songs,',heads,'box launches and landings,',events,'distinct audible attacks');
