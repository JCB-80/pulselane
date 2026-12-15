const assert=require('node:assert/strict');
const fs=require('node:fs');
const {registerHooks}=require('node:module');
registerHooks({resolve(id,ctx,next){
  return next(id.startsWith('./')&&!id.includes('.js')&&!id.endsWith('.ts')&&ctx.parentURL?.endsWith('.ts')?id+'.ts':id,ctx);
}});
const T=require('three');
const {StellarWings}=require('../src/render/StellarWings.ts');
const {featherEdges}=require('../src/render/CanvasConcert.ts');
const {wingSpan}=require('../src/render/WingFlight.ts');
const {arenaPlate,venuePlate}=require('../src/render/StageSets.ts');
const {opticalHorizon,STRIKE_HALF_WIDTH}=require('../src/render/StageRig.ts');
const {HOME}=require('../src/render/DeckView.ts');
const {WING_MODELS}=require('../src/config/gameConfig.ts');
(async()=>{
  const clips=new Set(), shapes=new Set(),poses=new Set();
  for(const [id,spec] of Object.entries(WING_MODELS)){
    const wings=new StellarWings(new T.Texture(),id);
    const binary=fs.readFileSync('public/art/'+spec.file);
    await wings.attachFlight(binary.buffer.slice(binary.byteOffset,binary.byteOffset+binary.byteLength));
    assert.equal(wings.status,'ready');
    const group=wings.root.getObjectByName(spec.clip);
    assert(group&&group.visible);
    const sparks=group.children.find(o=>o.isPoints);
    assert(sparks && sparks.geometry.getAttribute('position').count>50);
    const count=featherEdges(group).length;
    assert.equal(count,{stellar_wings:124,phoenix_wings:124,prism_wings:144,eclipse_wings:128}[id]);
    clips.add(group.name);
    const parts=[];
    wings.root.traverse(m=>{if(m.isSkinnedMesh)parts.push(m)});
    assert.equal(parts.length,2);
    assert.equal(parts.reduce((n,m)=>n+m.skeleton.bones.length,0),18);
    assert(parts.every(m=>m.skeleton.bones.every(b=>group.getObjectByName(b.name)===b)));
    assert.equal(wings.root.children.filter(m=>m.visible&&m.isInstancedMesh).length,0);
    shapes.add(parts[0].geometry.index.count);
    const box=new T.Box3(),v=new T.Vector3();
    function frame(t,still=false){
      wings.update(t,1,1,3.22,false,still);
      wings.root.updateMatrixWorld(true);
      assert.equal(sparks.visible,!still);
      const pose=[];
      box.makeEmpty();
      for(const m of parts) {
        m.skeleton.update();
        pose.push(...m.skeleton.boneMatrices);
        for(let i=0;i<m.geometry.attributes.position.count;i+=5){
          m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld);
          assert(Number.isFinite(v.x+v.y+v.z));
          assert(Math.abs(v.x)>.79 && Math.abs(v.x)<4.25 && v.y>-1.08 && v.y<2.08,id+' clear orb, steps and HUD '+v.toArray());
          box.expandByPoint(v);
        }
      }
      assert(Math.abs(box.min.x+box.max.x)<.015,'symmetric flight');
      return {pose,tip:box.max.y};
    }
    assert.notDeepEqual(frame(.5).pose,frame(2.5).pose);
    assert.deepEqual(frame(.5).pose,frame(4.5).pose);
    assert.deepEqual(frame(.5,true).pose,frame(3,true).pose);
    for(const [w,h] of [[320,568],[447,678],[395,855],[447,715]]){
      for(const plate of [arenaPlate(w,h,true),venuePlate('eclipse_corona',w,h),venuePlate('sunset_sails',w,h)]){
        const lens=opticalHorizon(h,plate.stairs);
        const radius=plate.radius;
        for(let sample=0;sample<12;sample++){
          wings.update(sample/3,1,1,wingSpan(w,radius),false,false);
          wings.root.updateMatrixWorld(true);
          const m=parts[1];
          for(let j=0;j<m.geometry.attributes.position.count;j+=19){
            m.getVertexPosition(j,v).applyMatrix4(m.matrixWorld);
            const z=1-v.z*radius/(w*STRIKE_HALF_WIDTH*HOME/1.5);
            const dx=Math.abs(v.x)*radius/z;
            const screenY=lens+(plate.center-lens-v.y*radius)/z;
            assert(dx<w/2 && screenY>=0 && screenY<plate.stairs,
              id+' projected out of venue '+[w,h,dx,screenY,plate.stairs]);
          }
        }
      }
    }
    const y=Array.from({length:49},(_,i)=>frame(i/12).tip);
    poses.add(JSON.stringify(frame(.75).pose));
    console.log(id,count,'parts, 18 animated joints, 49 poses. Peak range',Math.min(...y).toFixed(2),Math.max(...y).toFixed(2));
    assert(Math.max(...y)-Math.min(...y)>.15);
  }
  assert.equal(clips.size,4);assert.equal(shapes.size,4);assert.equal(poses.size,4);
})().catch(e=>{console.error(e);process.exitCode=1});
