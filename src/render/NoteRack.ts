import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { addMesh, brushed, HOME, luminous, wash } from './DeckView';
import { RELEASE_DEPTH, railScale, type RailTimeline } from './StageRig';
import type { SekaiRenderState } from './SekaiStageRenderer';
import type { NoteSkinId } from '../config/gameConfig';

const hues=[0x27dcff,0xff53a4,0xffb930];
const box=(x:number,y:number,z:number,r:number)=>new RoundedBoxGeometry(x,y,z,2,r);
function poly(coords:number[][],depth=.078) {
  const path=new T.Shape(coords.map(([x,y])=>new T.Vector2(x,y)));
  const geo=new T.ExtrudeGeometry(path,{depth,bevelSize:.006,bevelThickness:.006,bevelSegments:2});
  return geo.translate(0,0,-depth/2);
}

function key(scene:T.Scene,i:number,bloom:T.Texture) {
  const base=new T.Group();scene.add(base);
  base.position.set(i-1,0,-HOME);
  const shell=brushed(0x141722,50,0x8f9db5),steel=brushed(0x494b5a,48,0xcdcacc);
  const lens=brushed(0x293752,43,0xb7beff),light=luminous(hues[i]);
  const cap=new T.Group();base.add(cap);
  addMesh(base,box(.99,.202,.415,.049),shell,0,-.105,.024);
  addMesh(base,box(.955,.142,.405,.044),steel,0,-.078,.056);
  addMesh(base,box(.915,.155,.363,.032),shell,0,-.054,.074);
  addMesh(cap,box(.887,.108,.29,.044),light,0,-.02,.065);
  addMesh(cap,box(.846,.11,.263,.038),lens,0,-.003,.07);
  addMesh(base,box(.84,.015,.024,.007),light,0,-.116,.255);
  const reflection=wash(base,bloom,hues[i],1.20,.46);
  reflection.position.set(0,-.122,.26);
  return {cap,light,lens,reflection};
}

function head(scene:T.Scene,bloom:T.Texture) {
  const root=new T.Group();scene.add(root);
  const glass=brushed(0xffffff,43,0xbaceff);
  const edge=luminous(0xffffff),filament=luminous(0xfffafa);
  const slab=addMesh(root,new T.BufferGeometry(),glass);
  const inlay=addMesh(root,slab.geometry,edge,0,0,.012);
  inlay.scale.set(.934,.66,1);
  const spec=addMesh(root,box(.648,.013,.014,.005),filament,0,.027,.072);
  const chevron=addMesh(root,poly([[-.132,0],[0,.117],[.132,0],[0,.05]],.025),filament,0,.114,0);
  const star=addMesh(root,poly([[0,.11],[.025,.029],[.103,0],[.025,-.029],[0,-.11],[-.025,-.029],[-.103,0],[-.025,.029]],.022),filament,0,0,.074);
  const shine=wash(root,bloom,0xffffff,1.28,.38);
  shine.position.set(0,0,-.085);
  return {root,glass,edge,slab,inlay,chevron,star,spec,shine};
}

/** Mesh pools are sized by visible polyphony, not by the length of the recording. */
export class NoteRack {
  private readonly heads:ReturnType<typeof head>[]=[];
  private readonly keys:ReturnType<typeof key>[];
  private readonly slab=box(.78,.139,.112,.036);
  private readonly shapes:Record<NoteSkinId,T.BufferGeometry>={
    classic_neon:this.slab,
    crystal_glass:poly([[-.39,.025],[-.344,.068],[.344,.068],[.39,.025],[.39,-.025],[.344,-.068],[-.344,-.068],[-.39,-.025]]),
    neon_capsule:box(.78,.142,.142,.071),
    cyber_blade:poly([[-.39,0],[-.29,.064],[.29,.064],[.39,0],[.29,-.064],[-.29,-.064]]),
    chevron_wing:poly([[-.39,.09],[0,.038],[.39,.09],[.35,-.02],[0,-.09],[-.35,-.02]]),
    star_jewel:this.slab,
    holo_rainbow:poly([[-.39,-.062],[-.34,.062],[.39,.062],[.34,-.062]]),
  };
  private readonly bars:T.Mesh[]=[];
  private readonly ribbon=new T.MeshBasicMaterial({color:0x20f7a8,transparent:true,opacity:.72,depthWrite:false});
  private readonly link=luminous(0xd4eeff);
  private readonly barShape=new T.BoxGeometry(1,1,1);
  private used=0;
  private drawn=0;
  private front=false;
  private readonly scene:T.Scene;
  private readonly bloom:T.Texture;
  constructor(scene:T.Scene,bloom:T.Texture) {
    this.scene=scene;
    this.bloom=bloom;
    this.keys=hues.map((_,i)=>key(scene,i,bloom));
  }

  private bar(material:T.Material,x:number,y:number,z:number,w:number,h:number,d:number){
    const b=this.bars[this.used]??(this.bars[this.used]=addMesh(this.scene,this.barShape,material));
    b.renderOrder=this.front?5:0;
    this.used++;b.visible=true;b.material=material;b.position.set(x,y,z);b.scale.set(w,h,d);
  }

  private place(style:NoteSkinId,x:number,z:number,hue:number,flick:boolean,now:number,near:boolean) {
    const m=this.heads[this.drawn]??(this.heads[this.drawn]=head(this.scene,this.bloom));
    this.drawn++;
    // Composite the fully opaque note faces after the translucent shaft and
    // ornaments. They still depth-test against the physical keys and each other.
    m.root.renderOrder=this.front?6:0;
    m.glass.transparent=m.edge.transparent=m.spec.material.transparent=this.front;
    m.root.visible=true;m.root.position.set(x,0,-z);
    const tint=m.edge.color.setHex(hue);
    if(style==='holo_rainbow'&&!flick && hue!==0xfde047)tint.setHSL((now*.36-z*.09+5)%1,.98,.54);
    m.slab.geometry=m.inlay.geometry=this.shapes[style];
    m.glass.color.copy(tint);
    m.glass.emissive.copy(tint).multiplyScalar(.72);
    m.shine.material.color.copy(tint);
    m.shine.material.opacity=near?.71:.39;
    m.chevron.visible=flick;
    m.chevron.scale.setScalar(Math.min(1.7,Math.sqrt(z/HOME)));
    m.star.visible=style==='star_jewel';
    m.spec.visible=style!=='chevron_wing';
  }

  update(st:SekaiRenderState,rig:RailTimeline,impulse:readonly number[],reduced:boolean) {
    this.drawn=0;this.used=0;
    this.front=this.link.transparent=!!st.performancePack;
    const now=reduced?0:st.songTimeSec;
    const exit=HOME/railScale(RELEASE_DEPTH);
    let first=-1,lastTime=-1,lastLane=0;
    const lit=[0,0,0];
    for(const n of st.notes){
      const hold=n.kind==='HOLD'&&!n.holdCompleted;
      if(n.missed||(n.hit&&!hold))continue;
      const depth=rig.depth(n.timeSec);
      if(depth>1)break;
      if(depth<-.15&&!n.holding)continue;
      const z=HOME/railScale(depth*RELEASE_DEPTH);
      const x=n.lane-1;
      if(hold) {
        const tail=rig.depth(n.endTimeSec);
        const end=tail>1?exit:HOME/railScale(tail*RELEASE_DEPTH);
        if(end>z)this.bar(this.ribbon,x,-.065,-(end+z)*.5,.67,.025,end-z);
        if(tail<=1&&tail>-.06)this.place(st.noteSkin,x,end,0x3be8b1,false,now,false);
      }
      if(n.hit)continue;
      if(first<0)first=n.timeSec;
      const near=Math.abs(first-n.timeSec)<.002;
      if(near)lit[n.lane]=1-Math.max(0,depth);
      if(n.chordCount>1 && Math.abs(lastTime-n.timeSec)<.002)
        this.bar(this.link,(x+lastLane)*.5,0,-z-.008,Math.abs(x-lastLane),.026,.017);
      lastTime=n.timeSec;lastLane=x;
      const color=n.kind==='CRITICAL'?0xfde047:hold?0x20eeb2:n.kind==='FLICK'?0xff557b:hues[n.lane];
      this.place(st.noteSkin,x,z,color,n.kind==='FLICK',now,near);
    }
    for(let i=this.drawn;i<this.heads.length;i++)this.heads[i].root.visible=false;
    for(let i=this.used;i<this.bars.length;i++)this.bars[i].visible=false;
    for(let i=0;i<3;i++){
      const k=this.keys[i];
      const down=st.heldLanes[i]?1:impulse[i];
      k.cap.position.y=reduced?0:-.054*down;
      k.light.color.setHex(hues[i]);
      k.lens.emissive.copy(k.light.color).multiplyScalar(.084+.19*lit[i]+.45*down);
      k.reflection.material.opacity=.24+.4*lit[i]+.52*down;
    }
  }
}
