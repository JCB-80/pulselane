// Test real Three.js geometry and lens projection without starting a GPU or a browser.
const assert=require('node:assert/strict');
const {registerHooks}=require('node:module');
registerHooks({resolve(id,ctx,next){
  return next(id.startsWith('./')&&!id.includes('.js')&&!id.endsWith('.ts')&&ctx.parentURL?.endsWith('.ts')?id+'.ts':id,ctx);
}});
const T=require('three');
const {projectRail,railScale,RELEASE_DEPTH}=require('../src/render/StageRig.ts');
const {frameCamera,HOME}=require('../src/render/DeckView.ts');
const {NoteRack}=require('../src/render/NoteRack.ts');
const {StageWings}=require('../src/render/StageWings.ts');
const camera=new T.PerspectiveCamera(60,1,.2,600);
const near=(a,b)=>assert(Math.abs(a-b)<1e-5,a+' != '+b);
for(const [w,h] of [[320,568],[390,844],[416,740],[430,932]]){
  const {arenaPlate,venuePlate}=require('../src/render/StageSets.ts');
  for(const {stairs} of [arenaPlate(w,h,false),arenaPlate(w,h,true),
    venuePlate('sunset_sails',w,h),venuePlate('eclipse_corona',w,h)]){
    frameCamera(camera,w,h,stairs);
    for(const depth of [1,.9,RELEASE_DEPTH,.4,.1,0,-.08]){
      const expected=projectRail(w,h,stairs,depth);
      for(const x of [-1.5,-1,0,1,1.5]){
        const v=new T.Vector3(x,0,-HOME/railScale(depth)).project(camera);
        near((1+v.x)*w/2,w/2+x*expected.halfW/1.5);
        near((1-v.y)*h/2,expected.y);
      }
    }
  }
}
const scene=new T.Scene();
const rack=new NoteRack(scene,new T.Texture());
const st={noteSkin:'classic_neon',songTimeSec:0,heldLanes:[false,false,false],notes:[
  {kind:'TAP',lane:0,timeSec:1,chordCount:2},
  {kind:'FLICK',lane:2,timeSec:1,chordCount:2},
  {kind:'HOLD',lane:1,timeSec:1.3,endTimeSec:1.8,chordCount:1},
]};
const rig={depth:t=>t-st.songTimeSec};
function step(t){
  st.songTimeSec=t;rack.update(st,rig,[0,0,0],false);
  return rack.heads.filter(m=>m.root.visible);
}
assert.equal(step(-.01).length,0);
const entry=step(0);
assert.equal(entry.length,2);
near(entry[0].root.position.z,-HOME/railScale(RELEASE_DEPTH));
assert.equal(entry[1].chevron.visible,true);
assert.equal(rack.bars.filter(m=>m.visible).length,1);
assert.equal(step(.32).length,3);
const keys=step(1);
near(keys[0].root.position.z,-HOME);
assert.equal(keys.length,4);
st.notes[0].hit=true;st.notes[1].hit=true;st.notes[2].hit=true;st.notes[2].holding=true;
assert.equal(step(1.31).length,1);
st.notes[2].holdCompleted=true;st.notes[2].holding=false;
assert.equal(step(1.8).length,0);
assert(!rack.bars.some(m=>m.visible));
const wings=new StageWings(scene,new T.Texture(),new T.Texture());
wings.loading=true; // No browser image loader in this geometry-only test.
const bands=new Float32Array(8).fill(.86);
function pump(beat,reduced=false){
  wings.update(beat,bands,.8,true,false,true,true,true,reduced);
  return wings.stacks.flatMap(stack=>stack.coils.map(m=>m.position.z));
}
const front=pump(0),back=pump(.32),still=pump(0,true);
assert.equal(front.length,4);
assert(front.every((z,i)=>z>still[i]&&still[i]>back[i]));
assert.deepEqual(still,pump(.32,true));
assert.equal(wings.fixtures.filter(m=>m.g.visible).length,10);
wings.update(.5,bands,0,true,false,false,false,false,false);
assert(!wings.stacks.some(s=>s.cabinet.visible));
assert.equal(wings.fixtures.filter(m=>m.g.visible).length,2);
console.log('Three.js projection aligned at 300 points. Note birth, chords, flick, hold, key arrival, four cones, ten spotlights and reduced motion passed.');
