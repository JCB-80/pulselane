const assert=require('node:assert/strict');
const {registerHooks}=require('node:module');
registerHooks({resolve(id,ctx,next){
  return next(id.startsWith('./')&&!id.includes('.js')&&!id.endsWith('.ts')&&ctx.parentURL?.endsWith('.ts')?id+'.ts':id,ctx);
}});
const T=require('three');
const {ConcertLasers}=require('../src/render/ConcertLasers.ts');
const {frameCamera}=require('../src/render/DeckView.ts');
const {arenaPlate}=require('../src/render/StageSets.ts');
const {OrbFire}=require('../src/render/OrbFire.ts');
const span=a=>Math.max(...a)-Math.min(...a);
for(const [w,h] of [[320,568],[447,678],[395,857],[413,626]]){
  const scene=new T.Scene(),rig=new ConcertLasers(scene),camera=new T.PerspectiveCamera(60,1,.2,600);
  const p=arenaPlate(w,h,true);
  frameCamera(camera,w,h,p.stairs);
  const buf=rig.mesh.geometry.getAttribute('position');
  const center=i=>{
    const v=new T.Vector3().fromBufferAttribute(buf,i).lerp(new T.Vector3().fromBufferAttribute(buf,i+1),.5).project(camera);
    return {x:(1+v.x)/2,y:(1-v.y)/2};
  };
  for(const bpm of [72,222]){
    const samples=[];
    for(let i=0;i<65;i++){
      rig.update(camera,w,h,p.stairs,p.center,p.radius,bpm*i/60/30,.48,false,bpm);
      const start=center(8),end=center(10);
      for(let j=0;j<buf.count;j++)assert(new T.Vector3().fromBufferAttribute(buf,j).project(camera).y>1-2*p.stairs/h,'beam over notes');
      // Measure the fan where the viewer sees it, below the wing tips.
      samples.push(start.x+(end.x-start.x)*.078/(start.y-end.y));
    }
    assert(span(samples)>.107,'laser sweep obscured '+bpm+' BPM, visible width '+span(samples));
  }
}
const fire=new OrbFire();
function flames(t,still=false){
  fire.update(t*1.2,t,.72,.4,.2,still,t/100,3.25);
  assert(fire.root.visible&&fire.crown?.visible,'visible fire on first beats');
  return [...fire.crown.geometry.getAttribute('position').array];
}
const a=flames(1);
assert(a.every(Number.isFinite));
const b=flames(1.2);
assert(a.some((v,i)=>Math.abs(b[i]-v)>.1),'flames rise');
assert.deepEqual(a,flames(1),'seeking reproduces exact plume geometry');
fire.update(129,50,.8,.4,.8,true,.5,3.4);
assert(!fire.crown.visible && !fire.motes.visible);
console.log('Visible laser spread at 72 and 222 BPM, 4 viewports, animated fire, seek and reduced motion passed');
