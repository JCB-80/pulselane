/* No real accounts, IAP, or browser. Inspect actual scene objects and save transitions. */
const assert=require('node:assert/strict');
const {registerHooks}=require('node:module');
registerHooks({resolve(id,ctx,next){
  return next(id.startsWith('.')&&!id.includes('.js')&&!id.endsWith('.ts')&&ctx.parentURL?.endsWith('.ts')?id+'.ts':id,ctx);
}});
const {OfflineStorage}=require('../src/services/OfflineStorage.ts');
const {BUILTIN_TRACKS,PERFORMANCE_PACKS}=require('../src/config/gameConfig.ts');
const initial={gems:2680,clearedStages:[1,2],highScores:{first:34000},equippedRailEq:'eq_pulse',
  unlockedRailEqs:['eq_neon','eq_pulse'],equippedBeamShape:'plasma_helix',unlockedBeamShapes:['classic_beam','plasma_helix']};
assert(PERFORMANCE_PACKS.some(p=>p.id==='lumina_veil'));
let saved=JSON.stringify(initial),fault=false;
global.localStorage={getItem:()=>saved,setItem:(_,v)=>{if(fault)throw Error('quota');saved=v}};
const account=new OfflineStorage(),data=account.getSave();
assert.equal(data.equippedPerformancePack,null);
assert.deepEqual(data.unlockedPerformancePacks,[]);
assert.equal(account.setPerformancePack('unknown').ok,false);
let balance=initial.gems;
for(const {id,priceGems} of PERFORMANCE_PACKS){
  assert(priceGems>0);
  fault=true;
  assert.equal(account.setPerformancePack(id).ok,false);
  assert.equal(data.gems,balance);
  assert(!data.unlockedPerformancePacks.includes(id));
  fault=false;
  assert(account.setPerformancePack(id).ok);
  balance-=priceGems;
  assert.equal(new OfflineStorage().getSave().equippedPerformancePack,id);
  assert(account.setPerformancePack(id).ok);
  assert(account.setPerformancePack(null).ok);
  assert.equal(data.equippedBeamShape,initial.equippedBeamShape);
  assert.equal(data.equippedRailEq,initial.equippedRailEq);
  assert(account.setPerformancePack(id).ok);
  assert(account.buyOrEquipRailEq('eq_pulse').ok);
  assert.equal(data.equippedPerformancePack,null);
  assert(account.setPerformancePack(id).ok);
  assert(account.buyOrEquipBeamShape('plasma_helix',380).ok);
  assert.equal(data.equippedPerformancePack,null);
  assert.equal(new OfflineStorage().getSave().gems,balance);
}
assert.deepEqual(data.highScores,initial.highScores);
assert.deepEqual(data.clearedStages,initial.clearedStages);
saved=JSON.stringify({gems:0,equippedPerformancePack:PERFORMANCE_PACKS[0].id,unlockedPerformancePacks:['stale']});
const empty=new OfflineStorage();
assert.equal(empty.getSave().equippedPerformancePack,null);
assert.equal(empty.setPerformancePack(PERFORMANCE_PACKS[0].id).ok,false);
console.log('Pack ownership, atomic debit, no duplicates, restoration, legacy users and failed writes passed.');

const T=require('three');
const {GlassTrack}=require('../src/render/GlassTrack.ts');
const {PerformanceRig}=require('../src/render/PerformanceRig.ts');
const {NoteRack}=require('../src/render/NoteRack.ts');
const {BeamShow}=require('../src/render/LightPillars.ts');
const {railScale,RELEASE_DEPTH,RailTimeline}=require('../src/render/StageRig.ts');
const {frameCamera,HOME,HORIZON}=require('../src/render/DeckView.ts');
const {steadyGrid}=require('../src/gameplay/SekaiChart.ts');
const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.2,600);
const {arenaPlate}=require('../src/render/StageSets.ts');
for(const [w,h] of [[375,667],[447,678],[413,626],[430,932]]){
  const plate=arenaPlate(w,h,true),landing=plate.stairs;
  frameCamera(camera,w,h,landing);
  for(const x of [-1.5,0,1.5]){
    const p=new T.Vector3(x,0,-HORIZON).project(camera);
    assert(p.z<1 && Math.abs(p.x*w/2-x/1.5*18.9*w/447)<.01 && Math.abs((1-p.y)*h/2-landing)<.5,
      'WebGL track and EQ must start at the stair landing, including the last visible triangle');
  }
}
const track=new GlassTrack(scene),bloom=new T.Texture();
const packs=new PerformanceRig(scene,track.map,bloom),rack=new NoteRack(scene,bloom);
const geom=packs.root.children;
const show=new BeamShow();
const impulses=[0,0,0],held=[false,false,false],spectrum=new Float32Array(8);
const near=(a,b)=>assert(Math.abs(a-b)<1e-5,a+' != '+b);
function assertBirth(stage,bpm,width,height,pack){
  const grid=steadyGrid(bpm,12);
  const timeSec=grid[18][0]/1000;
  const notes=[0,1,2].map(lane=>({timeSec,endTimeSec:timeSec,kind:'TAP',chordCount:3,lane,hit:false,missed:false}));
  const rig=new RailTimeline(grid,notes,stage,9.5,1,bpm);
  const at=rig.shots[0].at;
  frameCamera(camera,width,height,height*.35);
  function tick(sec,reduced=false){
    rig.setTime(sec);
    const heights=track.update({width:1,height:1},'QA',camera,.35,rig,spectrum,'eq_neon',sec,impulses,reduced,false,true);
    packs.update(pack,sec,heights,rig.launch,held,show,camera.position.y,reduced);
    rack.update({performancePack:pack,songTimeSec:sec,noteSkin:'classic_neon',notes,heldLanes:held},rig,impulses,reduced);
    scene.updateMatrixWorld();
  }
  assert.equal(geom.length,3);
  tick(at-.052);
  assert(packs.units.every(unit=>unit.body.position.z<-HOME/railScale(RELEASE_DEPTH)));
  assert(rack.heads.every(h=>!h.root.visible));
  tick(at);
  for(let i=0;i<3;i++){
    const tip=packs.units[i].body.getWorldPosition(new T.Vector3());
    const head=rack.heads[i].root.getWorldPosition(new T.Vector3());
    assert(rack.heads[i].root.visible);
    assert(rack.heads[i].root.renderOrder>packs.units[i].rings.renderOrder);
    assert(rack.heads[i].glass.transparent&&rack.heads[i].glass.opacity===1);
    near(tip.z,-HOME/railScale(RELEASE_DEPTH));
    near(tip.x,i-1);
    near(tip.distanceTo(head),0);
    near(tip.project(camera).distanceTo(head.project(camera)),0);
  }
  tick(at+.05);
  for(let i=0;i<3;i++)assert(packs.units[i].body.position.z<rack.heads[i].root.position.z);
  tick(timeSec);
  for(let i=0;i<3;i++)near(rack.heads[i].root.position.z,-HOME);
  tick(at,true);
  for(let i=0;i<3;i++)near(packs.units[i].body.position.z,rack.heads[i].root.position.z);
}
for(const {id} of PERFORMANCE_PACKS){
  for(const {stageNo:stage,bpm} of BUILTIN_TRACKS)for(const [w,h] of [[320,568],[390,844],[432,936]]){
    assertBirth(stage,bpm,w,h,id);
  }
}
console.log('3 emitter tips coincide with 3 simultaneous note heads in all packs, all 25 tracks, 3 screens and reduced motion.');
const count=()=>{let n=0;scene.traverse(()=>n++);return n};
const allocation=count();
for(const {id} of PERFORMANCE_PACKS){
  const prism=id==='polar_crown';
  const unit=packs.units[1];
  const veil=id==='lumina_veil';
  const obj=veil?unit.curtains:prism?unit.rays:unit.rings;
  const step=(beat,reduced=false)=>packs.update(id,beat,new T.Vector3(.1,.1,.1),[0,1,0],held,show,3,reduced);
  const matrix=()=>Array.from(obj.instanceMatrix.array.slice(0,16));
  let last=0;
  for(const combo of [1,5,10,20,50,100]){
    show.hit(1,'PERFECT',350);show.step(combo,.045);step(.2);
    assert.equal(unit.rings.visible,!prism&&!veil);
    assert.equal(unit.curtains.visible,veil);
    if(veil)assert.equal(unit.curtains.count,1+Math.floor(show.tier/2));
    assert.equal(unit.rays.visible,prism&&combo>=5);
    if(prism)assert.equal(unit.rays.count,2*Math.min(show.tier,4));
    assert(unit.light.visible&&!packs.units[0].light.visible&&!packs.units[2].light.visible);
    assert(unit.column.scale.y>last);
    last=unit.column.scale.y;
    const initial=matrix();
    show.step(combo,.06);step(.4);
    if(!prism||unit.rays.visible)assert.notDeepEqual(matrix(),initial);
    step(.6,true);
    assert(!unit.rings.visible&&!unit.rays.visible&&!unit.dust.visible&&!unit.curtains.visible);
    show.step(combo,.4);step(.7);
    assert(!unit.light.visible);
  }
  for(let beat=0;beat<200;beat++){
    for(const lane of [0,1,2])show.hit(lane,'PERFECT',300);
    show.step(100+beat,.012);step(beat);
    for(const u of packs.units){
      assert(u.light.visible);
      assert(u.dust.count<=u.dust.instanceMatrix.count);
      assert(u.curtains.count<=u.curtains.instanceMatrix.count);
      assert(u.rays.count<=u.rays.instanceMatrix.count);
      assert(u.rings.count<=u.rings.instanceMatrix.count);
    }
  }
  show.step(0,.01);step(201);
  assert(packs.units.every(u=>!u.light.visible));
  assert.equal(count(),allocation);
}
console.log('Six tiers, ring, spotlight and veil movement, release, motion settings and 400 three-note chords without scene growth passed.');

const changing=new GlassTrack(new T.Scene());
const backdrop={width:540,height:666};
let disposals=0;
changing.map.addEventListener('dispose',()=>disposals++);
function redraw(){
  changing.update(backdrop,'sunset',camera,.35,{stroke:[0,0,0],launch:[0,0,0]},spectrum,'eq_neon',1,impulses,false,false,true);
}
redraw();redraw();
assert.equal(disposals,0);
backdrop.width=585;backdrop.height=1266;
redraw();redraw();
assert.equal(disposals,1,'preview-to-stage must release immutable WebGL texture storage before a larger plate upload');
console.log('Preview and stage share one texture reference and reallocate storage on resize.');

const {SekaiStageRenderer}=require('../src/render/SekaiStageRenderer.ts');
const {StageCelebration}=require('../src/render/StageCelebration.ts');
// The audio clock can deliver multiple hits before a slow frame. Score labels
// must stay readable even then, without dropping any scoring events.
const feedback=Object.assign(Object.create(SekaiStageRenderer.prototype),{
  beamShow:new BeamShow(),celebration:new StageCelebration(),laneFlash:[0,0,0],
  beatPulse:0,height:844,width:390,bursts:[],sparks:[],
});
for(let n=0;n<12;n++)for(let lane=0;lane<3;lane++)feedback.triggerHit(lane,'PERFECT',false,false,300);
assert.equal(feedback.bursts.length,3);
assert(feedback.bursts.every(hit=>hit.points===3600));
for(const item of feedback.bursts)item.life-=.01;
feedback.triggerHit(0,'PERFECT',true,false,520);
assert.equal(feedback.bursts.find(x=>x.lane===0).points,520);
feedback.triggerHit(1,'MISS',false,false,0);
assert.equal(feedback.bursts.find(x=>x.lane===1).points,0);
assert.equal(feedback.bursts.length,3);
console.log('One readable contact and one aggregate score per lane per frame, including missed and repeated taps.');

for (const head of rack.heads) {
  assert(!head.pool,'no offset note reflection beneath the moving face');
}
const {StellarWings}=require('../src/render/StellarWings.ts');
const {orbHeat,OrbFire}=require('../src/render/OrbFire.ts');
const fire=new OrbFire();
for(const material of [fire.skin.material, ...['column','fan','curtain','body','jewel'].map(id=>packs.units[0].mat[id])]){
  for(const part of ['vertexShader','fragmentShader']){
    const shader=material[part].replace(/\/\/[^\n]*/g,'');
    let depth=0;
    for(const char of shader){
      if(char==='{')depth++;
      if(char==='}')depth--;
      if(depth<0)assert.fail('unexpected closing brace in '+part);
    }
    assert.equal(depth,0,'unfinished block in '+part);
  }
}
const fireWidth=(t,low=1,reduced=false)=>{
  fire.update(t*240,t*65,low,1,1,reduced,t,3.67);
  return fire.skin.material.uniforms.reach.value;
};
assert.equal(fireWidth(.01),0);
let previousWidth=0;
for(const t of [.10,.18,.31,.52,.72,.86,.95]){
  const width=fireWidth(t,0);
  assert(width>previousWidth,'flame must grow through the finale');
  previousWidth=width;
}
assert(previousWidth>3.4,'end of song spreads out over both wings');
assert(fireWidth(.95,1,true)<1.5&&!fire.motes.visible);
assert.equal(fireWidth(.01),0,'restart clears the outer fire');
const wings=new StellarWings(track.map);
assert.equal(orbHeat(15.99,1,1),0);
assert(orbHeat(24,0,0)<orbHeat(40,0,0));
assert(orbHeat(40,0,0)<orbHeat(72,0,0));
assert(orbHeat(72,0,0)<orbHeat(72,1,1));
assert(orbHeat(180,1,1)<=1);
assert.equal(orbHeat(0,1,1),0,'restarting the song cools the disc');
const left=wings.root.children[0],right=wings.root.children[1];
assert(left.isInstancedMesh&&right.isInstancedMesh);
assert(left.count>=18&&left.count===right.count);
assert(left.geometry.getAttribute('normal'));
function pose(beat,reduced=false,hit=1) {
  wings.update(beat,1,hit,2.63,true,reduced);
  wings.root.updateMatrixWorld();
  assert(left.matrixWorld.determinant()*right.matrixWorld.determinant()<0);
  return Array.from(right.instanceMatrix.array);
}
assert.notDeepEqual(pose(11.9),pose(12.4));
assert.deepEqual(pose(0,true),pose(12.4,true));
const point=new T.Vector3(),transform=new T.Matrix4();
for(const hit of [0,1])for(let beat=0;beat<4;beat+=.1){
  pose(beat,false,hit);
  for(let i=0;i<right.count;i++){
    right.getMatrixAt(i,transform);
    transform.premultiply(right.matrixWorld);
    const v=right.geometry.attributes.position;
    for(let j=0;j<v.count;j+=3){
      point.fromBufferAttribute(v,j).applyMatrix4(transform);
      assert(point.x>.78&&point.x<3.8&&point.y>-.95&&point.y<1.53,'clear count, HUD, and note birth: '+point.toArray());
    }
  }
}
console.log('Moving 3D feathers, disc clearance, heat ramps, reduced motion and note reflection removal passed.');

const {FrontRow}=require('../src/render/FrontRow.ts');
const crowd=new FrontRow();
for(const [w,h] of [[320,568],[390,844],[432,936]]){
  const horizon=h*.32;
  frameCamera(camera,w,h,horizon);
  const tick=(beat,reduced=false)=>{
    crowd.update(w,h,horizon,camera.position.y,beat,1,reduced);
    assert.equal(crowd.index,crowd.bodies.count);
    for(const actor of crowd.root.children){
      for(let i=0;i<actor.count;i++){
        actor.getMatrixAt(i,transform);
        for(const t of [-1,0,1]){
          point.set(0,t,0).applyMatrix4(transform).project(camera);
          assert((1-point.y)*.5>.86,'dancers stay below the keys');
          assert(Math.abs(point.x)>.4,'leave the judgment clear');
        }
      }
    }
    return Array.from(crowd.sticks.instanceMatrix.array);
  };
  assert.notDeepEqual(tick(.12),tick(2));
  assert.deepEqual(tick(0,true),tick(2,true));
  for(let t=0;t<4;t+=.1)tick(t);
}
console.log('Audience joints, motion preferences and clearance below the keys passed at three sizes.');
