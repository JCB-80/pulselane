const assert = require('node:assert/strict');
const { projectRail, railReach, RELEASE_DEPTH } = require('../src/render/StageRig.ts');
for (const [w,h] of [[320,568],[390,844],[416,740],[360,780]]) {
  const center = h * .264, r = Math.max(w,.52*h)*.1;
  const frame = z=>projectRail(w,h,center,r,z);
  const top=frame(1), tip=frame(RELEASE_DEPTH), key=frame(0);
  assert.equal(top.y,center+r,'lanes begin at the underside of the circular screen');
  assert.equal(top.halfW,0,'the three lanes share a single vanishing point');
  assert(tip.y>center+r && tip.y<.46*h);
  assert((1-railReach(.32,1,false))*(tip.y-top.y)>.055*h,'visible stroke even on sustained bass');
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
console.log('Disc origin, perspective, strike line, active EQ with reduced motion and exact release passed');
