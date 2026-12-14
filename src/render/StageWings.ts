import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { addMesh, brushed, HOME, luminous, wash } from './DeckView';
import { coneTravel } from './TouringStack';

const tau=2*Math.PI;
export const STACK_DEPTH=.54;
const metal=(c:number)=>brushed(c,58,0xa3acb6);
const rubber=()=>brushed(0x10131b,12,0x414047);

/** Radii run from the dust cap to the surround. Model the grooves in the paper
 * cone so light moves across them when the voice coil advances along local Z. */
function diaphragm() {
  const section:T.Vector2[]=[];
  for(let j=0;j<=28;j++){
    const u=j/28;
    section.push(new T.Vector2(.102+.207*u,-.081+.101*u+(j%2)*.003));
  }
  const rest=new T.LatheGeometry(section,48).rotateX(Math.PI/2);
  const extended=rest.clone();
  const p=extended.attributes.position;
  for(let i=0;i<p.count;i++){
    const r=Math.hypot(p.getX(i),p.getY(i));
    const t=T.MathUtils.smoothstep(r,.115,.309);
    p.setZ(i,p.getZ(i)+.196-.157*t);
  }
  extended.computeVertexNormals();
  rest.morphAttributes.position=[p];
  rest.morphAttributes.normal=[extended.attributes.normal];
  return rest;
}

function makeCabinet(bloom:T.Texture) {
  const cabinet=new T.Group();
  const trim=metal(0x353638), black=rubber(), steel=metal(0x949098);
  const wood=brushed(0x11131b,7,0x282733);
  const caseGeo=new RoundedBoxGeometry(.91,2.13,.58,2,.048);
  addMesh(cabinet,caseGeo,wood,0,1.11,-.31);
  addMesh(cabinet,new RoundedBoxGeometry(.845,2.04,.026,1,.011),black,0,1.11,-.016);
  for(const x of [-.44,.44]){
    addMesh(cabinet,new T.BoxGeometry(.018,2.04,.028),trim,x,1.11,-.04);
    for(const y of [.11,2.102])addMesh(cabinet,new RoundedBoxGeometry(.069,.137,.591,2,.018),trim,x,y,-.30);
    addMesh(cabinet,new T.BoxGeometry(.118,.089,.4),black,.74*x,.047,-.3);
    addMesh(cabinet,new RoundedBoxGeometry(.027,.325,.18,1,.012),trim,1.033*x,1.35,-.31);
    addMesh(cabinet,new T.BoxGeometry(.032,.28,.13),wood,1.035*x,1.35,-.304);
  }
  const baffle=new T.PlaneGeometry(.875,2.064);
  const uv=baffle.attributes.uv;
  for(let i=0;i<uv.count;i++){
    const x=uv.getX(i);
    uv.setXY(i,(276+587*x)/1024,1-(uv.getY(i)?51+44*x:1451-24*x)/1536);
  }
  const baffleMat=brushed(0x181821,36,0x232225);
  addMesh(cabinet,baffle,baffleMat,0,1.115,-.001);
  const coil=new T.Group();
  const coneMat=brushed(0x121421,25,0x69635f);
  coneMat.side=T.DoubleSide;
  const membrane=diaphragm();
  const dome=addMesh(coil,new T.SphereGeometry(.133,36,20),metal(0x262630),0,0,-.041);
  dome.scale.z=.88;
  addMesh(coil,new T.TorusGeometry(.128,.009,6,40),black,0,0,-.038);
  const bezel=new T.TorusGeometry(.363,.022,8,48);
  const roll=new T.TorusGeometry(.318,.036,12,48);
  const bolt=new T.SphereGeometry(.012,6,4);
  const coils:T.Group[]=[];
  const cones:T.Mesh[]=[];
  const foam:T.Mesh[]=[];
  const splashes:ReturnType<typeof wash>[]=[];
  for(const y of [.49,1.296]){
    addMesh(cabinet,new T.CircleGeometry(.389,48),black,0,y,.002);
    addMesh(cabinet,bezel,trim,0,y,.027);
    foam.push(addMesh(cabinet,roll,black,0,y,.054));
    for(let j=0;j<8;j++)addMesh(cabinet,bolt,steel,.365*Math.cos(j*tau/8),y+.365*Math.sin(j*tau/8),.048);
    cones.push(addMesh(cabinet,membrane,coneMat,0,y,.081));
    const driver=coil.clone();
    driver.position.set(0,y,.055); cabinet.add(driver);coils.push(driver);
    const light=wash(cabinet,bloom,0xffc073,.79,.79);
    light.position.set(0,y,.205);splashes.push(light);
  }
  return {cabinet,coils,cones,foam,splashes,baffleMat};
}

function projector(root:T.Group,light:T.Texture,bloom:T.Texture,i:number) {
  const g=new T.Group();root.add(g);
  const cone=wash(g,light,0xffc887,1,1,20);
  const pos=cone.geometry.attributes.position;
  for(let j=0;j<pos.count;j++) {
    const v=pos.getY(j)+.5;
    pos.setXYZ(j,pos.getX(j)*(.064+v*(i%2===0?3.4:1.15)),v*12,v*4);
  }
  cone.geometry.computeBoundingSphere();
  const lens=wash(g,bloom,0xffcd90,1.8,1.8);
  lens.position.set(0,0,.14);
  addMesh(g,new T.SphereGeometry(.067,8,6),luminous(0xfff8d6));
  return {g,cone,lens};
}

export class StageWings {
  private readonly stacks:ReturnType<typeof makeCabinet>[]=[];
  private readonly fixtures:ReturnType<typeof projector>[]=[];
  private readonly spills:ReturnType<typeof wash>[]=[];
  private readonly pools:ReturnType<typeof wash>[]=[];
  private readonly lights:T.PointLight[]=[];
  private loading=false;
  constructor(scene:T.Scene,shaft:T.Texture,bloom:T.Texture) {
    const rigs=new T.Group();scene.add(rigs);
    for(const side of [-1,1]){
      const stack=makeCabinet(bloom);this.stacks.push(stack);
      const u=STACK_DEPTH;
      stack.cabinet.position.set(side*1.24/u,0,-HOME/u);
      stack.cabinet.rotation.y=-side*.53;
      scene.add(stack.cabinet);
      const spill=wash(scene,shaft,0xffb666,.86,2.7);
      spill.position.copy(stack.cabinet.position);spill.position.z+=1.16;spill.position.y=.014;
      spill.rotation.x=-Math.PI/2; spill.rotation.z=Math.PI;
      this.spills.push(spill);
      const pool=wash(scene,bloom,0xffbd74,2.15,3.8);
      pool.position.copy(stack.cabinet.position);pool.position.x*=.94;
      pool.position.y=.008;pool.rotation.x=-Math.PI/2;this.pools.push(pool);
      const key=new T.PointLight(0xffd4aa,5,5,2);
      key.position.set(side*1.65,2.48,-HOME/u+1.65);scene.add(key);this.lights.push(key);
      for(let i=0;i<5;i++){
        const fixture=projector(rigs,shaft,bloom,i);
        fixture.g.position.set(side*(1.69+.41*i),1.32-i*.093,-32+i*1.6);
        this.fixtures.push(fixture);
      }
    }
  }

  update(beat:number,bands:Float32Array,flash:number,warm:boolean,red:boolean,
         speakers:boolean,lasers:boolean,spots:boolean,reduced:boolean) {
    const energy=.68*bands[0]+.32*bands[1];
    if(speakers && !this.loading){
      this.loading=true;
      new T.TextureLoader().load('./art/touring-stack.png',map=>{
        map.colorSpace=T.SRGBColorSpace;
        for(const s of this.stacks){
          s.baffleMat.map=map;s.baffleMat.color.setHex(0xeeeaf3);s.baffleMat.needsUpdate=true;
        }
      });
    }
    const extension=coneTravel(energy,beat,reduced);
    const pulse=reduced ? 0 : Math.exp(-5*(beat-Math.floor(beat)));
    const time=reduced ? 0 : beat;
    const sweep=Math.cos(time*Math.PI/4);
    for(let k=0;k<2;k++){
      const side=k?1:-1;
      const tint=red?0xff4329:warm?0xffb557:k?0xff75b8:0x4fcfff;
      const stack=this.stacks[k];
      const power=energy*(.23+.77*pulse);
      stack.cabinet.visible=speakers;
      stack.cabinet.rotation.x=-extension*.016;
      this.spills[k].visible=this.pools[k].visible=speakers;
      for(const spill of [this.spills[k],this.pools[k]]) {
        spill.material.color.setHex(tint);
        spill.material.opacity=.18+power*.33;
      }
      for(let j=0;j<2;j++) {
        const motion=extension*(j?.9:1);
        const speaker=stack.coils[j];
        stack.cones[j].morphTargetInfluences![0]=motion;
        speaker.position.z=.081+motion*.196;
        speaker.scale.set(1+.07*motion,1+.07*motion,1+motion*.47);
        stack.foam[j].scale.z=1+motion*1.1;
        stack.foam[j].position.z=.054+motion*.047;
        const reflection=stack.splashes[j];
        reflection.position.z=speaker.position.z+.095;
        reflection.material.color.setHex(tint);
        reflection.material.opacity=.045+power*.42;
      }
      const key=this.lights[k];
      key.color.setHex(warm?0xffd5a0:tint);
      key.position.x=side*(1.66+sweep*.71);
      key.position.y=1.68+Math.sin(time*.89)*.83;
      key.intensity=speakers ? 2.2+6.4*power+flash*1.35:0;
      for(let i=0;i<5;i++){
        const {g,cone,lens}=this.fixtures[k*5+i];
        g.visible=i===0 || (i%2===1 ? lasers : spots);
        g.rotation.z=-side*(.27+i*.235+.22*sweep+.046*pulse);
        const col=i%2===0?tint:warm?0xbcdfff:0xffedd9;
        cone.material.color.setHex(col);
        lens.material.color.setHex(col);
        cone.material.opacity=(i%2===0?.72:.92)*(.76+pulse*.42+flash*.23);
        lens.material.opacity=.58+.4*pulse;
      }
    }
  }
}
