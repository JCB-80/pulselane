const assert = require('node:assert/strict');
const { BUILTIN_TRACKS, HARDCORE_START } = require('../src/config/gameConfig.ts');
const { OfflineStorage } = require('../src/services/OfflineStorage.ts');
const { generateSekaiChartFromAudio, steadyGrid } = require('../src/gameplay/SekaiChart.ts');
assert.equal(BUILTIN_TRACKS.length,25);
assert.equal(HARDCORE_START,21);
assert.equal(new Set(BUILTIN_TRACKS.map(t=>t.id)).size,25);
assert.equal(new Set(BUILTIN_TRACKS.map(t=>t.audioUrl)).size,25);
let stored = JSON.stringify({ clearedStages:Array.from({length:19},(_,i)=>i+1),gems:301,
  highScores:{ st01_funky_overdrive:4332 },equippedHitEffect:'gold_fireworks',
  unlockedHitEffects:['neon_ring','gold_fireworks'] });
Object.defineProperty(globalThis,'localStorage',{value:{
  getItem:()=>stored,setItem:(_,s)=>{stored=s;}
}});
const account=new OfflineStorage();
assert.equal(account.getMaxUnlockedStage(),20);
assert(!account.isStageUnlocked(21),'need tour clear');
account.markStageCleared(20);
for (let stage=21;stage<=25;stage++){
  const t=BUILTIN_TRACKS[stage-1];
  assert.equal(t.stageNo,stage);
  assert.equal(t.difficulty,'HARDCORE');
  assert(t.bpm>BUILTIN_TRACKS[stage-2].bpm);
  const recording=require('../src/audio/hardcoreBeats.json')[t.id];
  assert(Math.abs(t.speedMult*recording.tempo-t.bpm)<.001,'hardcore recording plays at the intended tempo');
  if(t.audioUrl.endsWith('.ogg'))assert.equal(t.speedMult,1,'mastered tracks play at normal speed');
  const save=new OfflineStorage();
  assert.equal(save.getMaxUnlockedStage(),stage);
  assert(!save.isStageUnlocked(stage+1));
  assert(save.isStageUnlocked(stage));
  const grid=steadyGrid(t.bpm,t.durationSec);
  const notes=generateSekaiChartFromAudio({duration:t.durationSec},t.difficulty,t.seed,stage,grid);
  const times=[...new Set(notes.map(n=>n.timeSec))];
  assert(times.length>280 && times[0]>=1.4);
  assert(notes.some(n=>n.chordCount===3));
  save.markStageCleared(stage);
  save.markStageCleared(stage);
}
const finalSave=new OfflineStorage();
assert.equal(finalSave.getMaxUnlockedStage(),25);
assert.equal(finalSave.getSave().clearedStages.length,25);
assert.equal(finalSave.getSave().gems,301);
assert.equal(finalSave.getSave().highScores.st01_funky_overdrive,4332);
assert.equal(finalSave.getSave().equippedHitEffect,'gold_fireworks');
console.log('Hardcore unlock, re-open, final cap and original data passed');
