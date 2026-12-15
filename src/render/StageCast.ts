import * as T from 'three';
import {ActorSlot,castLights} from './CastActor';
import type {SekaiRenderState} from './SekaiStageRenderer';
import type {CastFrame,Clip} from '../gameplay/CastCues.ts';
import {stageMark} from './CastLayout';
import type {Lineup} from '../config/cast.ts';

export interface Performance extends Lineup, CastFrame { dt:number }

function riser(color:number){
  const stand=new T.Group();
  const base=new T.Mesh(new T.CylinderGeometry(.49,.52,.079,48),
    new T.MeshStandardMaterial({color:0x232237,metalness:.62,roughness:.39}));
  base.position.y=-.046;
  const band=new T.Mesh(new T.TorusGeometry(.492,.009,6,60),new T.MeshBasicMaterial({color}));
  band.rotation.x=Math.PI/2;band.position.y=-.023;
  stand.add(base,band);return stand;
}

// Place the performers on the two existing stage wings. The last rail step,
// equalizer bars, note travel and target coordinates remain in the main pass.
export class StageCast {
  private scene=new T.Scene();
  private camera=new T.OrthographicCamera(-1,1,1,-1,.1,30000);
  private players=[new ActorSlot(),new ActorSlot()];
  private booths=[riser(0x7eefff),riser(0xffbc76)];
  private fixtures=[new ActorSlot(),new ActorSlot(),new ActorSlot(),new ActorSlot()];
  constructor(){
    castLights(this.scene);
    this.scene.add(...this.booths,...[...this.players,...this.fixtures].map(p=>p.root));
    this.camera.position.z=10000;
  }
  draw(renderer:T.WebGLRenderer,st:SekaiRenderState,w:number,h:number,origin:number,still:boolean){
    const cast=st.cast;
    if(!cast)return;
    const {dt,hero,monster,move,phase}=cast;
    const cam=this.camera;
    cam.left=-w*.5;cam.right=w*.5;cam.top=0;cam.bottom=-h;cam.updateProjectionMatrix();
    const start=still?0:st.beat;
    for(let i=0;i<2;i++){
      const side=i===0?-1:1,slot=this.players[i],base=this.booths[i];
      slot.select(i===0?hero:monster);
      const {x,floor,size,pitch,yaw}=stageMark(side,w,h,origin,slot.width);
      base.visible=!!slot.id;
      base.position.set(x,-floor,0);
      base.rotation.x=.232;base.scale.setScalar(w*.174);
      slot.scale(size);
      slot.root.position.set(x,-floor,0);
      slot.root.rotation.set(pitch,yaw,0);
      // Keep the call and response on a shared downbeat.
      const answer=i===1&&['combo','step','fever'].includes(move);
      slot.pose(move,phase+(answer ? .5 : 0),dt,still);
    }
    const has=(id:typeof st.equippedDecors[number])=>st.equippedDecors.includes(id);
    const ids=[has('woofer_speaker')?17:0,has('laser_grid')?18:0,has('club_spotlights')?19:0,has('woofer_speaker')?17:0];
    const prop:Clip=st.feverActive?'finale':st.songTimeSec<0?'standby':'sweep';
    this.fixtures.forEach((slot,i)=>{
      const id=ids[i],side=i<2?-1:1;
      slot.select(id);
      if(!id)return;
      const speaker=id===17;
      slot.scale(Math.min(w*(speaker ? .111 : .094),h*.077));
      slot.root.position.set(side*w*(speaker ? .455 : .381),-h*.992,0);
      slot.root.rotation.set(.07,-side*(speaker ? .22 : .34),0);
      slot.pose(speaker&&!st.feverActive?'pulse':prop,start/4+(i===2 ? .5 : 0),dt,still);
    });
    const auto=renderer.autoClear;
    try{
      renderer.autoClear=false;renderer.clearDepth();renderer.render(this.scene,cam);
    }finally{renderer.autoClear=auto;}
  }
}
