// Measure the actual skinned sole, not just the animated pelvis.
const fs=require('node:fs'),assert=require('node:assert/strict');
const T=require('three'),{GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const dir=process.argv[2]||'public/art/cast';
const staged=fs.readdirSync(dir).filter(f=>f.endsWith('.glb')).sort().slice(0,16);
assert.equal(staged.length,16);
const support=new Set(['idle','hello','ready','great','hold','flick','miss','lastChance','plead','cry','sleep','heart']);
(async()=>{
 let worst=0,checked=0,landing=0;
 const v=new T.Vector3();
 for(const name of staged){
  const b=fs.readFileSync(dir+'/'+name),end=20+b.readUInt32LE(12),d=JSON.parse(b.toString('utf8',20,end));
  for(const p of d.meshes[0].primitives)delete p.material;
  b.fill(32,20,end);b.write(JSON.stringify(d),20);
  const {scene,animations}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'');
  const mix=new T.AnimationMixer(scene);
  let mesh;scene.traverse(o=>{if(o.isSkinnedMesh)mesh=o});
  scene.updateMatrixWorld(true);
  const points=[[],[]],read=i=>mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
  for(let j=0;j<mesh.geometry.attributes.position.count;j++){
    read(j);if(v.y<.032)points[Number(v.x>(name==='06_penguin.glb'?.049:0))].push([j,v.clone()]);
  }
  const contacts=points.map(p=>p.filter((_,k)=>k%Math.ceil(p.length/12)===0));
  const feet=contacts.flat();
  assert(feet.length>=6);
  let drift=0,ask=0,cycle=0;
  // Sample the triangle edges of the moving skin, including the shoulder
  // seam. Highly stretched edges are visible even with the feet planted.
  const shape=mesh.geometry,index=shape.index.array,edges=[];
  const aPos=new T.Vector3(),bPos=new T.Vector3();
  const distance=(a,b)=>mesh.getVertexPosition(a,aPos).distanceTo(mesh.getVertexPosition(b,bPos));
  for(let j=0;j<index.length-3;j+=71){
    const a=index[j],b=index[j+1],length=distance(a,b);
    if(length>.006&&length<.034)edges.push([a,b,length]);
  }
  let severe=0,seen=0;
  for(const a of animations){
   const clip=mix.clipAction(a).play();
   for(const tr of a.tracks) {
     const stride=tr.getValueSize(),values=tr.values;
     for(let i=0;i<stride;i++)cycle=Math.max(cycle,Math.abs(values[i]-values[values.length-stride+i]));
   }
   for(let f=0;f<60;f++){
    mix.setTime(f*a.duration/60);scene.updateMatrixWorld(true);
    if(f%6===0&&['plead','heart','step','perfect','combo','fever','sleep','hello'].includes(a.name)){
      for(const [a,b,length] of edges){
        if(distance(a,b)>2*length)severe++;
        seen++;
      }
    }
    if(support.has(a.name)){
     for(const [j,rest] of feet){
       const delta=read(j).distanceTo(rest);
       if(a.name==='plead')ask=Math.max(ask,delta);
       drift=Math.max(drift,delta);
     }
    } else if(a.name==='step'&&contacts.every(c=>c.length)){
      landing=Math.max(landing,Math.min(...contacts.map(c=>Math.max(...c.map(([j,rest])=>read(j).distanceTo(rest))))));
    }
   }
   if(support.has(a.name))checked++;
   clip.stop();
  }
  assert(seen>0&&severe/seen<.002,name+' excess distortion '+severe+'/'+seen);
  assert(cycle<1e-5,name+' loop discontinuity '+cycle);
  console.log(name,'max planted displacement in % of height', (drift*100).toFixed(3),'plead',(ask*100).toFixed(3));
  worst=Math.max(drift,worst);
 }
 console.log('Anchored clips',checked,'worst displacement',worst.toFixed(6),'support foot while stepping',landing.toFixed(6));
 assert.equal(checked,192);
 assert(worst<.002,'standing foot slipped');
 assert(landing<.004,'lost contact between steps');
})().catch(e=>{console.error(e);process.exitCode=1});
