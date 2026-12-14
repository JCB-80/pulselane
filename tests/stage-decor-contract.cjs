/* In-memory save. Check ownership, matching stages and rail entry independent of any UI clock. */
const assert = require('node:assert/strict');
const { STAGE_DECORS, stageDecorFor, RAIL_EQS } = require('../src/config/gameConfig.ts');
const { OfflineStorage } = require('../src/services/OfflineStorage.ts');
assert.equal(STAGE_DECORS.filter(s=>!s.stages).length, 8);
const packs = STAGE_DECORS.filter(s=>s.stages);
assert.equal(packs.length, 5, 'one collection per five songs');
assert.equal(new Set(STAGE_DECORS.map(s=>s.id)).size,13);
for (let stage = 1; stage <= 25; stage++) {
  assert.equal(stageDecorFor(stage), packs[Math.floor((stage - 1) / 5)]);
  assert.equal(packs.filter(s=>stage>=s.stages[0] && stage<=s.stages[1]).length,1);
}
assert.equal(stageDecorFor(0),undefined);
assert.equal(stageDecorFor(26),undefined);
const start={gems:4000, unlockedDecors:['woofer_speaker'], equippedDecors:['woofer_speaker'],
  clearedStages:[1,2,3], highScores:{st01_funky_overdrive:1350}};
let snapshot=JSON.stringify(start), fail=true;
Object.defineProperty(globalThis,'localStorage',{value:{
  getItem:()=>snapshot,
  setItem:(_,data)=>{ if(fail)throw Error('quota'); snapshot=data; },
}});
let store=new OfflineStorage();
const buy=spec=>store.buyOrToggleDecor(spec.id,spec.priceGems);
for (const spec of [packs[0],STAGE_DECORS.find(s=>s.id==='club_spotlights')]) {
  assert(!buy(spec).ok);
  assert.deepEqual(store.getSave().unlockedDecors,['woofer_speaker']);
  assert.deepEqual(store.getSave().equippedDecors,['woofer_speaker']);
  assert.equal(store.getSave().gems,4000);
}
fail=false;
let balance=4000;
for(const spec of packs) {
  assert(!store.buyOrToggleDecor(spec.id,0).ok,'reject changed price');
  assert(buy(spec).ok);
  balance-=spec.priceGems;
  store=new OfflineStorage();
  assert.equal(store.getSave().gems,balance);
  assert(store.getSave().equippedDecors.includes(spec.id));
  assert(buy(spec).ok);
  assert(!store.getSave().equippedDecors.includes(spec.id));
  assert(buy(spec).ok);
  assert.equal(store.getSave().gems,balance);
}
assert.deepEqual(store.getSave().equippedDecors,['woofer_speaker', ...packs.map(d=>d.id)]);
assert.deepEqual(store.getSave().clearedStages,start.clearedStages);
assert.deepEqual(store.getSave().highScores,start.highScores);
snapshot=JSON.stringify({...start,gems:0});
store=new OfflineStorage();
assert(!buy(packs[4]).ok);
assert.equal(store.getSave().gems,0);
console.log('5 stage ranges, 8 existing props, save failure, price, gems, restore and re-equip passed');

assert.equal(RAIL_EQS.length,5);
assert.deepEqual(RAIL_EQS.filter(d=>!d.priceGems).map(d=>d.id),['eq_neon']);
assert.equal(store.getSave().equippedRailEq,'eq_neon','free rig on old saves');
assert(!store.buyOrEquipRailEq('eq_solar').ok);
snapshot=JSON.stringify(start);
store=new OfflineStorage();
fail=true;
assert(!store.buyOrEquipRailEq('eq_solar').ok);
assert.equal(store.getSave().gems,start.gems);
assert.deepEqual(store.getSave().unlockedRailEqs,['eq_neon']);
fail=false;
balance=start.gems;
for(const spec of RAIL_EQS){
  assert(store.buyOrEquipRailEq(spec.id).ok);
  balance-=spec.priceGems;
  store=new OfflineStorage();
  assert.equal(store.getSave().equippedRailEq,spec.id);
  assert.equal(store.getSave().gems,balance);
}
for(const spec of RAIL_EQS)assert(store.buyOrEquipRailEq(spec.id).ok);
assert.equal(store.getSave().gems,balance);
assert.deepEqual(store.getSave().highScores,start.highScores);
assert.deepEqual(store.getSave().equippedDecors,start.equippedDecors);
snapshot=JSON.stringify({...start,unlockedRailEqs:['unknown','eq_neon','eq_neon'],equippedRailEq:'eq_solar'});
store=new OfflineStorage();
assert.equal(store.getSave().equippedRailEq,'eq_neon');
assert.deepEqual(store.getSave().unlockedRailEqs,['eq_neon']);
console.log('5 rail EQs, migration, failed purchase, 4 unlocks, restore and free re-equip passed');
const { readSpectrum, RailTimeline, RELEASE_DEPTH } = require('../src/render/StageRig.ts');
const spectrum = new Float32Array(8);
for (const sampleRate of [44100,48000]){
  const pcm = new Float32Array(sampleRate);
  const buffer = {sampleRate,getChannelData:()=>pcm};
  readSpectrum(buffer,.5,1,spectrum);
  assert(spectrum.every(v=>v===0));
  for(const [hz,rate,peak] of [[140,1,1],[1120,1,4],[2240,1,5],[280,.5,1],[1120,2,5]]){
    for(let i=0;i<pcm.length;i++)pcm[i]=.06*Math.sin(2*Math.PI*hz*i/sampleRate);
    readSpectrum(buffer,.5,rate,spectrum);
    assert.equal(spectrum.indexOf(Math.max(...spectrum)),peak,'frequency at current playback speed');
  }
}
const notes=[{timeSec:5,lane:0},{timeSec:5,lane:2},{timeSec:5.4,lane:1}].map(n=>({...n,endTimeSec:n.timeSec}));
const grid=Array.from({length:100},(_,i)=>[i*200,75,58]);
assert(RELEASE_DEPTH<1 && RELEASE_DEPTH>0);
for (const stage of [1,6,16,21,25]) {
  for (const speed of [6,9.5,12]) for (const rate of [.7419,1,1.2558]) {
    const clock=new RailTimeline(grid,notes,stage,speed,rate,150*rate);
    const entry=clock.shots[0].at;
    assert(grid.some(g=>g[0]===Math.round(1000*entry)),'align strokes to the audio');
    clock.setTime(entry-.04);
    assert.deepEqual(clock.launch,[0,0,0]);
    assert(clock.stroke[0]>.32 && clock.stroke[1]===.32 && clock.stroke[2]>.32);
    assert(clock.depth(5)>1,'no box before the peak');
    clock.setTime(entry);
    assert.deepEqual(clock.launch.map(Math.round),[1,0,1]);
    assert.equal(clock.stroke.length,3,'a single height for each of three rails');
    assert.deepEqual(clock.stroke,[1,.32,1]);
    assert.equal(clock.depth(5),1,'edge of stroke coincides with box origin');
    clock.setTime(entry+.04);
    assert(clock.depth(5)<1 && clock.stroke[0]<1,'box separates as the emitter retracts');
    clock.setTime(entry+.4);
    assert.deepEqual(clock.launch.map(Math.round),[0,1,0]);
    clock.setTime(5);
    assert.equal(clock.depth(5),0,'lands on the judgment line');
    clock.setTime(5.4);
    assert.deepEqual(clock.launch,[0,0,0]);
    assert.equal(clock.depth(5.4),0);
  }
}
console.log('3 physical strokes, note separation, 45 flight and playback combinations and chords passed');

const { SfxSynthesizer } = require('../src/audio/SfxSynthesizer.ts');
const synth = new SfxSynthesizer({getContext:()=>({state:'running',currentTime:1}),getMasterGain:()=>({})});
function strike(id,bpm=72,ms=0,chordSize=1,grade='PERFECT'){
  const voices=[];
  synth.tone=(_ctx,_dest,f0,f1,dur,type,vol,t)=>voices.push({f0,f1,dur,type,vol,t});
  synth.playLanding(grade,10,false,1,69,1,chordSize,id,bpm,ms);
  return voices;
}
const base=strike('eq_neon');
assert.equal(base.length,3);
for(const { id } of RAIL_EQS.slice(1)) {
  const all=strike(id);
  const count=all.length-base.length;
  assert(count>0 && count<=2);
  assert.deepEqual(all.slice(count),base,'keep the same playable voice');
  const fast=strike(id,222);
  const chord=strike(id,72,0,3);
  for(let i=0;i<count;i++){
    assert(fast[i].dur < all[i].dur,'fast songs need shorter tails');
    assert(fast[i].t+fast[i].dur-1 < 30/222,'leave the next subdivision clear');
    assert(Math.abs(3*chord[i].vol-all[i].vol)<1e-7);
    assert(strike(id,72,52)[i].vol < all[i].vol);
  }
  for(const grade of ['GREAT','MISS'])assert.deepEqual(strike(id,72,80,1,grade),strike('eq_neon',72,80,1,grade));
}
console.log('Rail sound accents, chord gain, timing, fast eighth notes and misses passed');
