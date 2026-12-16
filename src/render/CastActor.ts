import {readAsset,withDeadline} from '../platform/limits.ts';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {CAST} from '../config/cast.ts';
import type {Clip} from '../gameplay/CastCues.ts';

// For WKWebView (madhand://app) the iOS exporter puts each binary in its own
// adjacent classic script. Don't decode the entire wardrobe on startup.
declare const __MADHAND_CAST_SCRIPTS__:boolean|undefined;
declare global {
  interface Window { madhandCastFiles?:Record<string,string> }
}
const buffers=new Map<number,Promise<ArrayBuffer>>();
async function bytes(id:number){
  const file=CAST[id-1][0];
  const base='./art/cast/'+file;
  if(typeof __MADHAND_CAST_SCRIPTS__!=='undefined'&&__MADHAND_CAST_SCRIPTS__){
    const source=document.createElement('script');
    const parts=window.madhandCastFiles??={};
    try{
      await withDeadline(new Promise<void>((resolve,reject)=>{
        source.src=base+'.js';
        source.onload=()=>resolve();
        source.onerror=()=>reject(Error('Missing '+file));
        document.head.appendChild(source);
      }),10000);
      const str=atob(parts[file]);
      const data=new Uint8Array(str.length);
      for(let i=0;i<str.length;i++)data[i]=str.charCodeAt(i);
      return data.buffer;
    }finally{delete parts[file];source.remove();}
  }
  return readAsset(base+'.glb',16*1024*1024);
}

function getModel(id:number){
  let task=buffers.get(id);
  if(!task){
    task=bytes(id);
    buffers.set(id,task);
    const remove=()=>{if(buffers.get(id)===task)buffers.delete(id)};
    task.then(()=>{
      if(buffers.size>(document.documentElement.dataset.light?2:5))buffers.delete(buffers.keys().next().value!);
    },remove);
  }
  return task;
}

export function castLights(scene:T.Scene) {
  scene.add(new T.HemisphereLight(0xfff5e5,0xc9ceff,1.54));
  for(const [color,power,x,y,z] of [[0xffe8c4,1.54,4,8,4],[0x74ddff,2.65,-4,3,-3],
    [0xff7049,2.05,4,3,-2],[0xfff3eb,.59,-3,1,3]]){
    const lamp=new T.DirectionalLight(color,power);
    lamp.position.set(x,y,z);scene.add(lamp);
  }
}

function release(model:T.Object3D){
  const done=new Set<unknown>();
  const dispose=(r?:{dispose:()=>void})=>{if(r&&!done.has(r)){done.add(r);r.dispose()}};
  model.traverse(o=>{
    if(o instanceof T.SkinnedMesh){
      dispose(o.geometry);
      for(const m of [o.material].flat()){
        if(m.map&&!done.has(m.map))m.map.image?.close?.();
        dispose(m.map);dispose(m);
      }
      dispose(o.skeleton);
    }
  });
}

function reactionShapes(){
  const group=new T.Group(),path=new T.Shape();
  path.moveTo(0,-.9);
  path.bezierCurveTo(-.22,-.58,-1,.01,-.93,.54);
  path.bezierCurveTo(-.86,1.15,-.22,1.03,0,.62);
  path.bezierCurveTo(.22,1.03,.86,1.15,.93,.54);
  path.bezierCurveTo(1,.01,.22,-.58,0,-.9);
  const love=new T.Mesh(new T.ExtrudeGeometry(path,{depth:.24,bevelSize:.084,bevelThickness:.08,bevelSegments:4}),
    new T.MeshStandardMaterial({color:0xff325e,emissive:0x9a152e,roughness:.22,metalness:.26}));
  const tear=new T.Mesh(new T.SphereGeometry(1,14,10),new T.MeshStandardMaterial({color:0x89eaff,emissive:0x156bbb,roughness:.12}));
  const shine=new T.Mesh(new T.OctahedronGeometry(1),new T.MeshStandardMaterial({color:0xfff4ad,emissive:0xf48b1c}));
  group.add(love,tear,tear.clone(),shine,shine.clone());
  return group;
}

// An independent mixer per mount. The phase comes from the actual beat grid
// so a throttled tab or a missed frame can't put the dancer behind the audio.
export class ActorSlot {
  readonly root=new T.Group();
  private actor?:T.Group;
  private mixer?:T.AnimationMixer;
  private readonly symbols=reactionShapes();
  private readonly actions=new Map<Clip,T.AnimationAction>();
  private current?:T.AnimationAction;
  private previous?:T.AnimationAction;
  private fade=0;
  private lastPhase=0;
  private velocity=0;
  private coast=0;
  private version=0;
  private height=1;
  private wanted=0;
  private retryAfter=0;
  width=1;
  id=0;
  failed=false;

  constructor(){this.root.add(this.symbols);this.symbols.visible=false;}
  private clear(){
    if(this.actor){
      this.mixer?.stopAllAction();this.mixer?.uncacheRoot(this.actor);
      this.actor.removeFromParent();
      release(this.actor);
    }
    this.actions.clear();this.current=this.previous=undefined;
    this.actor=undefined;this.mixer=undefined;this.id=0;
    this.symbols.visible=false;
  }
  select(id:number){
    if(this.wanted===id&&(!this.failed||performance.now()<this.retryAfter))return;
    const seq=++this.version;
    this.wanted=id;this.failed=false;
    this.clear();
    if(!id)return;
    getModel(id).then(buffer=>new GLTFLoader().parseAsync(buffer,'')).then(({scene,animations})=>{
      if(this.version!==seq){release(scene);return;}
      const bounds=new T.Box3().setFromObject(scene,true),sz=bounds.getSize(new T.Vector3());
      this.width=sz.x/sz.y;this.height=sz.y;
      this.actor=scene;this.id=id;this.root.add(scene);
      this.mixer=new T.AnimationMixer(scene);
      for(const a of animations)this.actions.set(a.name as Clip,this.mixer.clipAction(a));
      scene.traverse(o=>{if(o instanceof T.SkinnedMesh)o.frustumCulled=false});
    }).catch(()=>{
      if(this.version!==seq)return;
      this.clear();this.failed=true;this.retryAfter=performance.now()+10000;
    });
  }
  get move(){return this.current?.getClip().name}
  pose(move:Clip,phase:number,dt:number,still:boolean,seek=false){
    if(!this.mixer)return;
    const action=this.actions.get(move);
    if(!action)return;
    const u=still?.37:phase-Math.floor(phase);
    if(action!==this.current){
      this.previous?.stop();
      this.previous=this.current;this.current=action;
      this.coast=this.velocity;this.velocity=0;
      this.fade=this.previous&&!still&&!seek?0:1;
      action.reset().play();
    }else if(dt>0&&!seek&&!still){
      const delta=u-this.lastPhase;
      this.velocity=T.MathUtils.clamp((delta<-.5?delta+1:delta)/dt,0,3);
    }
    this.lastPhase=u;
    this.fade=still||seek?1:Math.min(1,this.fade+Math.max(0,dt)/.138);
    const blend=this.fade*this.fade*(3-2*this.fade);
    if(this.previous){
      // Continue the outgoing motion for the overlap instead of freezing
      // its final pose while the incoming action gathers weight.
      const length=this.previous.getClip().duration;
      this.previous.time=(this.previous.time+dt*this.coast*length)%length;
      this.previous.setEffectiveWeight(1-blend);
      if(this.fade===1){this.previous.stop();this.previous=undefined;}
    }
    action.setEffectiveWeight(blend);
    action.time=u*action.getClip().duration;
    this.mixer.update(0);
    this.symbols.visible=['heart','cry','shieldRestore','victory','revive'].includes(move);
    if(!this.symbols.visible)return;
    const [heart,l,r,a,b]=this.symbols.children;
    heart.visible=move==='heart';
    l.visible=r.visible=move==='cry';
    a.visible=b.visible=!heart.visible&&!l.visible;
    if(heart.visible){
      const t=Math.max(0,(u-.22)/.78);
      heart.position.set(.34*t,.46+.73*t,.41);
      heart.rotation.set(.15,Math.sin(t*5)*.55,-t*.26);
      heart.scale.setScalar(.148*Math.sin(Math.PI*t));
    }else{
      const pair=l.visible?[l,r]:[a,b];
      pair.forEach((o,i)=>{
        const side=i?1:-1,t=(u*2+i*.4)%1,k=Math.sin(Math.PI*t);
        if(l.visible){
          o.position.set((.123+.082*t)*side,.67-.41*t*t,.39);
          o.scale.set(.034*k,.059*k,.031*k);
        }else{
          o.position.set((.41+.11*t)*side,.4+.76*t,.18);
          o.rotation.y=t*4;o.scale.set(.049*k,.136*k,.05*k);
        }
      });
    }
  }
  scale(size:number){this.root.scale.setScalar(size/this.height)}
}
