/* Dump only scored musical timestamps. The comparison program separately decodes audio. */
const path=require('node:path');
const root=process.argv[2];
const { BUILTIN_TRACKS }=require(root?path.resolve(root,'gameConfig.ts'):'../src/config/gameConfig.ts');
const { generateSekaiChartFromAudio }=require('../src/gameplay/SekaiChart.ts');
const { RailTimeline }=require('../src/render/StageRig.ts');
const data=root||path.resolve('src/audio');
const scores={...require(path.join(data,'songBeats.json')),...require(path.join(data,'hardcoreBeats.json'))};
const events=BUILTIN_TRACKS.map(t=>{
  const {grid}=scores[t.id];
  const notes=generateSekaiChartFromAudio({duration:t.durationSec},t.difficulty,t.seed,t.stageNo,grid,t.speedMult);
  const timeline=new RailTimeline(grid,notes,t.stageNo,9.5,t.speedMult,t.bpm);
  const unique=new Map();
  for(const {note,at} of timeline.shots){
    const target=note.timeSec;
    const e=unique.get(target)||{launch:at,press:target,lanes:[]};
    e.lanes.push(note.lane);
    unique.set(target,e);
  }
  return {stage:t.stageNo,title:t.title,bpm:t.bpm,speedMult:t.speedMult,
    file:t.audioUrl,imported:!!scores[t.id].originalSha256,heads:notes.length,events:[...unique.values()]};
});
process.stdout.write(JSON.stringify(events));
