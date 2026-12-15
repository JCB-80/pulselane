// Read the delivered files through the game loader. In Node only, omit raster
// materials to avoid needing a DOM. Textures are checked by the stage smoke test.
const fs=require('node:fs'), assert=require('node:assert/strict');
const T=require('three'),{GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {stageMark}=require('../src/render/CastLayout.ts');
const {projectRail}=require('../src/render/StageRig.ts');
const {createHash}=require('node:crypto');
const folder=(process.argv[2]||'public/art/cast')+'/';
const moves=['idle','hello','ready','step','perfect','great','hold','flick','combo','fever','shieldBreak','shieldRestore','miss','lastChance','plead','cry','revive','sleep','victory','heart'];
const models=fs.existsSync(folder)?fs.readdirSync(folder).filter(n=>n.endsWith('.glb')).sort():[];
assert.equal(models.length,19,'14 mascots, 2 monsters and 3 stage props required');
(async()=>{
 let count=0;
 for (const [i,name] of models.entries()){
   const b=fs.readFileSync(folder+name),end=b.readUInt32LE(12)+20;
   const gltf=JSON.parse(b.toString('utf8',20,end));
   assert.equal(b.readUInt32LE(8),b.length);assert(gltf.images.length && !gltf.images.some(img=>img.uri));

   for (const prim of gltf.meshes[0].primitives)delete prim.material;
   const bytes=b.slice();bytes.fill(32,20,end);bytes.write(JSON.stringify(gltf),20);
   const {scene,animations}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
   assert.deepEqual(animations.map(a=>a.name),i<16?moves:['standby','pulse','sweep','finale']);
   const parts=[],signatures=new Set();
   const bounds=new T.Box3().setFromObject(scene,true),sz=bounds.getSize(new T.Vector3());
   const side=i<14?-1:1;
   // The critical gap is between the outer edge of the rail and the dancer
   // on the same side. Use actual projected skinned vertices, including leaps.
   const views=[[320,568,.32],[447,715,.35],[390,844,.33],[447,678,.365]].map(([w,h,y])=>{
      const pose=stageMark(side,w,h,y*h,sz.x/sz.y);
      const transform=new T.Matrix4().compose(new T.Vector3(pose.x+w*.5,-pose.floor,0),
        new T.Quaternion().setFromEuler(new T.Euler(pose.pitch,pose.yaw,0)),
        new T.Vector3().setScalar(pose.size/sz.y));
      const from=projectRail(w,h,y*h,1),to=projectRail(w,h,y*h,0);
      return {w,transform,from,slope:(to.halfW-from.halfW)/(to.y-from.y)};
   });
   const target=new T.Vector3();
   scene.traverse(p=>{if(p.isSkinnedMesh)parts.push(p)});
   assert.equal(parts.length,2);const mesh=parts[0],mixer=new T.AnimationMixer(scene);
   scene.updateMatrixWorld(true);
   const ref=new T.Vector3(),point=new T.Vector3();
   for(let j=0;j<mesh.geometry.attributes.position.count;j++){
     ref.fromBufferAttribute(mesh.geometry.attributes.position,j);
     mesh.getVertexPosition(j,point);
     if(point.distanceTo(ref)>.0001)assert.fail(name+' bind at '+j+' moved by '+point.distanceTo(ref).toFixed(3));
   }
   const mask=i===0||i===7||i===14;
   const skull=new Set([0,1,2,3,4,5]);
   if(i===14){skull.clear();for(let n=10;n<=18;n++)skull.add(n)}
   if(mask)for(let j=0;j<mesh.geometry.attributes.position.count;j++){
     ref.fromBufferAttribute(mesh.geometry.attributes.position,j);
     if(Math.abs(ref.x)>.1||ref.z>-.125||ref.y<(i===14?.49:.595))continue;
     for(let k=0;k<4;k++){
        const w=mesh.geometry.attributes.skinWeight.getComponent(j,k);
        const bone=mesh.geometry.attributes.skinIndex.getComponent(j,k);
        if(w>.015&&!skull.has(bone))assert.fail(name+' face pulled by limb '+bone+' (weight '+w.toFixed(2)+')');
     }
   }
   for(const clip of animations){
     assert(clip.validate()&&clip.duration>0);
     const action=mixer.clipAction(clip).play(),v=new T.Vector3(),poses=new Set(),skin=new Set(),sum=createHash('sha256');
     const face=new Set();
     for(let frame=0;frame<16;frame++){
       mixer.setTime(frame/16*clip.duration);scene.updateMatrixWorld(true);mesh.skeleton.update();
       if(i<16)face.add(mesh.morphTargetInfluences.map(x=>x.toFixed(3)).join(','));
       const bones=mesh.skeleton.bones.map(o=>o.quaternion.toArray().map(q=>q.toFixed(4)).join(',')).join('/');
       poses.add(bones);sum.update(bones);
       const sample=[];
       for(let j=0;j<mesh.geometry.attributes.position.count;j+=97){
         mesh.getVertexPosition(j,v).applyMatrix4(mesh.matrixWorld);
         assert(Number.isFinite(v.x+v.y+v.z)&&v.y>-.25&&v.y<1.45&&Math.abs(v.x)<.92&&Math.abs(v.z)<.91,name+' / '+clip.name+' '+v.toArray());
         if(i<16){
           for(const {w,transform,from,slope} of views){
             target.copy(v).applyMatrix4(transform);
             const d=(target.x-w*.5)*side;
             if(d>=w/2||d<=from.halfW+Math.max(0,-target.y-from.y)*slope)assert.fail(name+' '+clip.name+' edge/rail overlap at '+w+' x='+target.x);
           }
         }
         sample.push(Math.round(v.x*10000),Math.round(v.y*10000),Math.round(v.z*10000));
       }
       skin.add(sample.join());
     }
     assert(poses.size>=4&&skin.size>=4,name+' frozen '+clip.name);
     if(i<16&&clip.name!=='sleep')assert(face.size>=2,name+' frozen expression '+clip.name);
     signatures.add(sum.digest('hex'));action.stop();count++;
   }
   assert.equal(signatures.size,animations.length,'Duplicate moves '+name);
   console.log(name,animations.length,'animated, skinned & distinct');
 }
 console.log('Motion clips verified',count);
})().catch(e=>{console.error(e);process.exitCode=1})
