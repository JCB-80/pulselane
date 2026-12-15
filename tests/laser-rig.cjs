const assert=require('node:assert/strict');
const {registerHooks}=require('node:module');
registerHooks({resolve(id,ctx,next){
  return next(id.startsWith('./')&&!id.includes('.js')&&!id.endsWith('.ts')&&ctx.parentURL?.endsWith('.ts')?id+'.ts':id,ctx);
}});
const {STAGE_DECORS}=require('../src/config/gameConfig.ts');
const {ConcertLasers}=require('../src/render/ConcertLasers.ts');
const {arenaPlate}=require('../src/render/StageSets.ts');
const T=require('three');
const {frameCamera}=require('../src/render/DeckView.ts');
assert.equal(STAGE_DECORS.find(d=>d.id==='laser_grid').priceGems,320);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.2,600);
const lasers=new ConcertLasers(scene);
for(const [w,h] of [[320,568],[390,844],[447,678],[413,626]]){
  const plate=arenaPlate(w,h,true);
  frameCamera(camera,w,h,plate.stairs);
  const render=(beat,still=false)=>lasers.update(camera,w,h,plate.stairs,plate.center,plate.radius,beat,.5,still);
  render(0);
  const mesh=lasers.mesh;
  const vertices=()=>Array.from(mesh.geometry.getAttribute('position').array);
  const a=vertices();
  assert(a.length>=3*4*12 && a.every(Number.isFinite));
  const light=()=>mesh.material.uniforms.gain.value;
  const peak=light();
  render(.55);
  assert(peak>light()*2,'strong beat should be at least double the brightness between beats');
  render(1);assert.notDeepEqual(vertices(),a);
  const fast=b=>lasers.update(camera,w,h,plate.stairs,plate.center,plate.radius,b,.5,false,222);
  fast(0);const accent=light();fast(1);assert(light()<accent*.55);
  fast(2);assert.equal(light(),accent);
  render(2,true);const frozen=vertices(),calm=light();render(4.5,true);assert.equal(calm,light());assert.deepEqual(vertices(),frozen);
  const v=new T.Vector3();
  for(let i=0;i<a.length;i+=3){
    v.fromArray(a,i).project(camera);
    assert((1-v.y)*h/2<plate.stairs,'no beam over notes or strike line');
  }
  assert.equal(scene.children.length,1);
}
console.log('320-gem laser mesh, moving / reduced motion, 4 viewports and stair clearance passed');
