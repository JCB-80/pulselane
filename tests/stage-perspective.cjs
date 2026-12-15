const assert = require('node:assert/strict');
const { projectRail, railReach, RELEASE_DEPTH } = require('../src/render/StageRig.ts');
// Independent texture measurements. A camera tangent to the orb hides the steps.
const {arenaPlate,venuePlate}=require('../src/render/StageSets.ts');
for (const [w,h] of [[320,568],[375,667],[390,844],[447,678],[413,626],[360,780],[430,932]]) {
  const plates = [false,true].map(eclipse=>{
    const p=arenaPlate(w,h,eclipse);
    assert(Math.abs(p.stairs-(p.top+692*p.height/1672))<.01);
    return p;
  });
  const art=['sunset_sails','neon_skyline','prism_bloom','golden_organ','eclipse_corona'];
  for(const [index,id] of art.entries()){
    const p=venuePlate(id,w,h);
    const lastStep=[255,611,963,1319,1699][index];
    assert.equal(p.sy,Math.ceil(index*1774/5)+2);
    assert(Math.abs(p.stairs-(p.top+(lastStep-p.sy)*p.width/887))<.01);
    plates.push(p);
  }
  for(const p of plates){
    const frame = z=>projectRail(w,h,p.stairs,z);
    const top=frame(1), tip=frame(RELEASE_DEPTH), key=frame(0);
    assert.equal(top.y,p.stairs,'three rails and EQ start at the foot of the steps');
    assert(top.y>p.center+p.radius+8,'stairs must remain visible under the disc');
    assert(Math.abs(2*top.halfW-54*.70*w/447)<.001,'keep 70% of the approved 54px entrance on a 447px stage');
    assert(tip.y>top.y && tip.y<.51*h);
    assert((1-railReach(.32,1,false))*(tip.y-top.y)>.041*h,'visible stroke even on sustained bass');
    assert(tip.halfW < key.halfW*.29 && tip.halfW>.085*w,'distant but readable');
    assert.equal(key.y,.805*h); assert.equal(key.halfW,.465*w);
    let last=top;
    for(let i=1;i<=100;i++){
      let p=frame(1-i/100);
      assert(p.halfW>last.halfW && p.y>last.y);
      assert(Math.abs((p.halfW-top.halfW)/(key.halfW-top.halfW)-(p.y-top.y)/(key.y-top.y))<1e-7);
      last=p;
    }
    assert.deepEqual(frame(-.24),key,'late notes stay at their key until judged');
  }
}
for (const reduce of [true,false]) {
  assert(railReach(.32,0,reduce)<railReach(1,0,reduce));
  for(const energy of [0,.3,.99,1])assert.equal(railReach(1,energy,reduce),1);
}
assert(railReach(.32,.9,false)>railReach(.32,.05,false)+.14);
const {TouringStack,coneTravel}=require('../src/render/TouringStack.ts');
assert.equal(coneTravel(0,0,false),0,'silence');
assert.equal(coneTravel(1,0,true),0,'reduced motion');
assert(coneTravel(.9,0,false)>.7,'strong downbeat extends the cone');
assert(coneTravel(.9,.32,false)<0,'negative rebound even with sustained bass');
assert(coneTravel(.9,1,false)===coneTravel(.9,0,false));
assert(coneTravel(.12,0,false)<coneTravel(.7,0,false));
let paints=0;
global.Image=class {complete=false; naturalWidth=1024;};
global.document={createElement:()=>({getContext:()=>({
  drawImage(){paints++},save(){},restore(){},translate(){},scale(){},fillRect(){},
  createLinearGradient:()=>({addColorStop(){}})
})})};
const stack=new TouringStack();
assert.equal(stack.prepare(150),false,'do not cache an incomplete PNG');
assert.equal(paints,0);
stack.image.complete=true;
assert.equal(stack.prepare(150),true);
assert.equal(stack.prepare(150),true);
assert.equal(paints,2,'one cabinet and one reflection, reused on both sides');
assert.equal(stack.prepare(200),true);
assert.equal(paints,4,'refresh both on resize');
console.log('Stair origin on 7 backgrounds and 7 layouts, perspective, strike line, active EQ with reduced motion and exact release passed');
