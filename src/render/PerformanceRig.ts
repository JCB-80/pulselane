import * as T from 'three';
import type { PerformancePackId } from '../config/gameConfig';
import { addMesh, HOME, HORIZON, wash } from './DeckView';
import type { BeamShow } from './LightPillars';
import { concertMaterials } from './PerformanceMaterials';

export type BeamFrame = Pick<BeamShow, 'tier' | 'energy'>;

const TAU=2*Math.PI;
function bar(points:number[][]) {
  const profile=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
  return new T.ExtrudeGeometry(profile,{depth:1,bevelEnabled:false}).translate(0,0,-1);
}

function parts() {
  // Closed lathed section with two chamfers, a recess and a polished lip.
  const section=[[.91,-.024],[.97,-.024],[1,-.013],[1,.013],[.97,.024],
    [.938,.024],[.926,.016],[.906,.016],[.89,.006],[.89,-.012],[.91,-.024]];
  return {
    sheet:new T.PlaneGeometry(2,1,28,32).translate(0,.5,0),
    ray:new T.CylinderGeometry(1.65,.23,1,12,1,true).translate(0,.5,0),
    ring:new T.LatheGeometry(section.map(([x,y])=>new T.Vector2(x,y)),64),
    shard:new T.OctahedronGeometry(1,0),
    shaft:new T.CylinderGeometry(1,1,1,32).translate(0,.5,0),
    rounded:bar([[-.39,-.071],[-.39,.026],[-.35,.066],[-.28,.082],[0,.093],
      [.28,.082],[.35,.066],[.39,.026],[.39,-.071]]),
    faceted:bar([[-.39,-.071],[-.39,.014],[-.224,.067],[0,.11],[.224,.067],[.39,.014],[.39,-.071]]),
  };
}

function batch(geo:T.BufferGeometry,mat:T.Material,count:number,parent:T.Object3D) {
  const mesh=new T.InstancedMesh(geo,mat,count);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  // Every instance stays inside the same small envelope over its pad.
  mesh.frustumCulled=false;
  mesh.renderOrder=4;
  parent.add(mesh);
  return mesh;
}

function laneUnit(parent:T.Group,lane:number,geo:ReturnType<typeof parts>,map:T.Texture,bloom:T.Texture) {
  const mat=concertMaterials(map,lane);
  const root=new T.Group();
  parent.add(root);
  root.position.x=lane-1;
  const body=addMesh(root,geo.rounded,mat.body);
  const light=new T.Group();
  root.add(light);
  light.position.set(0,.028,-HOME-.056);
  const column=addMesh(light,geo.shaft,mat.column);
  column.renderOrder=3;
  const curtains=batch(geo.sheet,mat.curtain,3,light);
  const rings=batch(geo.ring,mat.jewel,3,light);
  const rays=batch(geo.ray,mat.fan,8,light);
  const dust=batch(geo.shard,mat.jewel,28,light);
  const pool=wash(light,bloom,0xffffff,1.65,2.2);
  pool.rotation.x=-Math.PI/2;
  pool.position.set(0,-.118,-.77);
  const flare=wash(light,bloom,0xffffff,1.15,.36);
  flare.position.set(0,.076,.03);
  return {body,mat,light,column,rings,rays,curtains,dust,pool,flare};
}

/** Three continuous emitters on the note timeline. No second clock or audio
 * graph. All ornaments are bounded instanced geometry, including on chords. */
export class PerformanceRig {
  readonly root=new T.Group();
  private readonly geo=parts();
  private readonly units:ReturnType<typeof laneUnit>[];
  private readonly pose=new T.Object3D();

  constructor(scene:T.Scene,venue:T.Texture,bloom:T.Texture) {
    scene.add(this.root);
    this.units=[0,1,2].map(i=>laneUnit(this.root,i,this.geo,venue,bloom));
  }

  update(pack:PerformancePackId, beat:number, heights:T.Vector3, launch:readonly number[],
         held:readonly boolean[], show:BeamFrame, viewHeight:number, reduced:boolean) {
    this.root.visible=true;
    const prism=pack==='polar_crown', veil=pack==='lumina_veil';
    const clock=reduced?0:beat;
    const tier=show.tier;
    for(let i=0;i<3;i++) {
      const unit=this.units[i];
      const {mat,body,light,column,rings,rays,curtains,dust,flare,pool}=unit;
      const tip=HOME/heights.getComponent(i);
      body.geometry=prism?this.geo.faceted:this.geo.rounded;
      body.position.z=-tip;
      body.scale.z=HORIZON-tip;
      const u=mat.uniforms;
      u.prism.value=prism?1:0;
      u.veil.value=veil?1:0;
      u.clock.value=clock;
      u.edge.value=tip;
      u.strike.value=reduced?0:launch[i];
      u.level.value=tier/5;
      const e=show.energy(i);
      const power=Math.max(e,held[i] ? .22 : 0);
      u.power.value=power*(reduced ? .28 : 1);
      light.visible=power>.01;
      if(!light.visible)continue;
      const age=1-e;
      // The column blooms over the first ~60ms and then sheds particles.
      const attack=1-Math.exp(-age*16);
      const lift=reduced ? .22 : (.59+.073*tier)*(.77+.23*attack)*(.84+.16*power);
      const height=viewHeight*lift*(prism && !reduced ? (.68+.062*tier)*(i===1?1:.84) : 1);
      column.scale.set(.40+.023*tier,height,.29);
      const color=veil?0x36ffce:prism?0xff59a2:0xffb349;
      pool.material.color.setHex(color);
      pool.material.opacity=u.power.value*.46;
      flare.material.color.setHex(veil?0x8dffe9:prism?0xffeac0:0xffdf99);
      flare.material.opacity=u.power.value*.42;
      curtains.visible=!reduced&&veil&&e>.01;
      rings.visible=!reduced&&!prism&&!veil&&e>.01;
      rays.visible=!reduced&&prism&&e>.01;
      dust.visible=!reduced&&e>.01;
      if(!dust.visible)continue;
      const phase=clock*1.68+i*2.09;
      const p=this.pose;
      if(veil) {
        curtains.count=1+Math.floor(tier/2);
        for(let k=0;k<curtains.count;k++){
          const a=phase*.62+k*2.09;
          const radius=(.71+.28*attack)*(1-.055*k);
          p.position.set(0,.02,0);
          p.rotation.set(.036*Math.cos(a),k*2.09+.45*Math.sin(a),.04*Math.cos(a*1.24),'YXZ');
          p.scale.set(radius,height*(1-.065*k),radius);
          p.updateMatrix();
          curtains.setMatrixAt(k,p.matrix);
        }
        curtains.instanceMatrix.needsUpdate=true;
      } else if(!prism) {
        rings.count=tier<1?1:tier<3?2:3;
        for(let k=0;k<rings.count;k++) {
          const spin=(phase+age*2.5)*(k===1?-1:1)+k*2.06;
          const radius=(.365-k*.049)*(.76+.3*attack+.055*Math.sin(spin*2));
          p.position.set(0,height*(.115+.148*k+age*.32),0);
          p.rotation.set(.45*Math.sin(spin),spin,.53*Math.cos(spin),'YXZ');
          p.scale.set(radius,.88,radius);
          p.updateMatrix();
          rings.setMatrixAt(k,p.matrix);
        }
        rings.instanceMatrix.needsUpdate=true;
      } else {
        // One core at entry, then pairs of moving spotlights at combo
        // milestones. Restrict outer fans to the space over their own keys.
        const pairs=Math.min(i===1?4:3,tier);
        rays.count=pairs*2;
        rays.visible=pairs>0;
        for(let k=0;k<rays.count;k++){
          const pair=Math.floor(k/2), side=k%2?1:-1;
          const angle=phase*.56+pair*1.07+age*.88;
          const opening=(.081+.076*pair)*(.64+.45*attack)*(i===1?1:.78);
          const yaw=.28*Math.cos(angle);
          const span=height*(.98-pair*.061+.086*Math.sin(angle));
          const width=.029+.007*Math.sin(angle)+.008*attack;
          p.position.set(side*.044,.012,-.04);
          p.rotation.set(.065*Math.cos(angle+side),yaw,side*(opening+.028*Math.sin(angle)),'YXZ');
          p.scale.set(width,span,width);
          p.updateMatrix();
          rays.setMatrixAt(k,p.matrix);
        }
        rays.instanceMatrix.needsUpdate=true;
      }
      dust.count=8+tier*4;
      for(let k=0;k<dust.count;k++) {
        const seed=(k*.61803399)%1;
        const a=phase*(.7+seed*.38)+k*2.4+age;
        const r=.12+.22*seed+.09*Math.sin(k*12+age*3);
        const t=(k*.39+age*(.65+.31*seed))%1;
        p.position.set(r*Math.sin(a),height*(.045+.8*t),r*Math.cos(a));
        p.rotation.set(a,t*8,seed*.85,'XYZ');
        const size=(.009+.013*seed)*Math.sin(t*Math.PI);
        p.scale.set(size,size*(prism?2.45:1.45),size);
        p.updateMatrix();
        dust.setMatrixAt(k,p.matrix);
      }
      dust.instanceMatrix.needsUpdate=true;
    }
  }
}
