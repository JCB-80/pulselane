import * as T from 'three';
import {isWingEffect,type WingId} from '../config/gameConfig.ts';
import { WingFlight, flightData } from './WingFlight';
import { FlameCrown, STRIDE } from './FlameCrown';
import { orbHeat } from './OrbFire';
import type { SekaiRenderState } from './SekaiStageRenderer';

const colours={
  stellar_wings:['#9c4324','#efa754','#fff1c5','#ffcb77','#fffde8'],
  phoenix_wings:['#961437','#f1340c','#ff941f','#ffbf3c','#fff3a9'],
  prism_wings:['#402983','#8173ff','#c5f4ff','#41d9ff','#f3faff'],
  eclipse_wings:['#1b1225','#521434','#381536','#8e1732','#ff5372'],
};

type Vane={ mesh:T.SkinnedMesh; rim:number[]; xy:Float32Array; depth:number };

// Older WebViews can lack WebGL2. Follow the GLB's actual joint weights there
// too. Sample the opposite edges of each curved vane using the UV seams.
export function featherEdges(scene:T.Group){
  const feathers:Vane[]=[];
  scene.traverse(node=>{
    const mesh=node as T.SkinnedMesh;
    if(!mesh.isSkinnedMesh)return;
    const uv=mesh.geometry.getAttribute('uv');
    let i=0;
    while(i<uv.count){
      const top:number[]=[],bottom:number[]=[];
      let step=0;
      do {
        const t=uv.getX(i);
        let hi=i,lo=i;
        while(i<uv.count && uv.getX(i)===t){
          if(uv.getY(i)>uv.getY(hi))hi=i;
          if(uv.getY(i)<uv.getY(lo))lo=i;
          i++;
        }
        if(step++%2===0||t===1){top.push(hi);bottom.push(lo)}
      }while(i<uv.count && uv.getX(i)>0);
      const rim=top.concat(bottom.reverse());
      feathers.push({mesh,rim,xy:new Float32Array(rim.length*2),depth:0});
    }
  });
  return feathers;
}

export class CanvasConcert {
  private readonly crown=new FlameCrown();
  private readonly point=new T.Vector3();
  private selected?:WingId;
  private readonly flights=new Map<WingId,{flight:WingFlight;feathers:Vane[]}>();
  private flight?:WingFlight;
  private feathers:Vane[]=[];
  private load(id:WingId){
    if(this.selected===id)return;
    this.selected=id;
    const found=this.flights.get(id);
    this.flight=found?.flight;
    if(found){this.feathers=found.feathers;return}
    void flightData(id).then(data=>WingFlight.decode(data,new T.Texture(),id)).then(flight=>{
      const feathers=featherEdges(flight.scene);
      this.flights.set(id,{flight,feathers});
      if(this.selected!==id)return;
      this.feathers=feathers;
      this.flight=flight;
    }).catch(()=>{ /* Keep tap effects and the rest of the scene playable. */ });
  }
  private project(ctx:CanvasRenderingContext2D,ratio:number,prism:boolean){
    const v=this.point;
    this.flight!.scene.updateMatrixWorld(true);
    for(const f of this.feathers){
      let z=0;
      for(let i=0;i<f.rim.length;i++){
        f.mesh.getVertexPosition(f.rim[i],v).applyMatrix4(f.mesh.matrixWorld);
        const scale=1/(1-ratio*v.z);
        f.xy[i*2]=v.x*scale;
        f.xy[i*2+1]=v.y*scale;
        z+=v.z;
      }
      f.depth=z/f.rim.length;
    }
    this.feathers.sort((a,b)=>a.depth-b.depth);
    const id=this.selected!;
    const ink=colours[id==='stellar_wings'&&prism?'prism_wings':id];
    for(const f of this.feathers){
      const p=f.xy, tip=f.rim.length;
      const g=ctx.createLinearGradient(p[0],p[1],p[tip],p[tip+1]);
      const glint=.47+.16*Math.sin(7*f.depth);
      g.addColorStop(0,ink[0]);g.addColorStop(glint,ink[1]);
      g.addColorStop(glint+.16,ink[2]);g.addColorStop(.88,ink[3]);g.addColorStop(1,ink[4]);
      ctx.beginPath();ctx.moveTo(p[0],p[1]);
      for(let i=2;i<p.length;i+=2)ctx.lineTo(p[i],p[i+1]);
      ctx.closePath();
      ctx.fillStyle=g;ctx.fill();
      ctx.strokeStyle=ink[4];ctx.lineWidth=.009;ctx.stroke();
      ctx.beginPath();ctx.moveTo(p[0],p[1]);
      for(let i=2;i<=tip;i+=2)ctx.lineTo((p[i]+p[p.length-2-i])*.5,(p[i+1]+p[p.length-1-i])*.5);
      ctx.strokeStyle=id==='eclipse_wings'?'#ee2143':'rgba(255,255,249,.66)';ctx.stroke();
    }
  }
  draw(ctx:CanvasRenderingContext2D,w:number,cy:number,r:number,state:SekaiRenderState,
       tier:number,hit:number,reduced:boolean){
    if(state.isLobby||!state.notes.length||r<=0)return false;
    ctx.save();ctx.translate(w/2,cy);ctx.scale(r,-r);
    const id=state.hitEffect;
    const useWings=isWingEffect(id);
    if(useWings){
      this.load(id);
      if(this.flight){
        const prism=state.performancePack==='polar_crown';
        this.flight.update(state.beat,tier,hit,Math.min(2.63,w*.456/r-1),prism,reduced);
        this.project(ctx,r/(w*1.736),prism);
      }
    }
    const heat=orbHeat(state.beat,state.spectrum?.[0]??state.musicLevel,tier);
    this.crown.step(state.beat,state.songTimeSec,heat,hit,reduced);
    if(this.crown.visible){
      const p=this.crown.geometry.getAttribute('position');
      ctx.globalCompositeOperation='lighter';
      const g=ctx.createRadialGradient(0,0,.94,0,0,1.68);
      g.addColorStop(0,'#ff8825cb');g.addColorStop(.29,'#ff41138a');g.addColorStop(1,'#de173800');
      ctx.fillStyle=g;
      for(let i=0;i<p.count;i+=STRIDE){
        ctx.beginPath();
        for(let j=i;j<i+STRIDE;j+=2)ctx.lineTo(p.getX(j),p.getY(j));
        for(let j=i+STRIDE-1;j>i;j-=2)ctx.lineTo(p.getX(j),p.getY(j));
        ctx.closePath();ctx.fill();
      }
    }
    ctx.restore();
    return useWings && !!this.flight;
  }
}
