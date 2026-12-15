import * as T from 'three';
import { FlameCrown } from './FlameCrown';

const ramp=(beat:number,from:number)=>T.MathUtils.smoothstep(beat,from,from+8);

/** Driven by the local beat grid, even when the playhead seeks or the combo breaks. */
export function orbHeat(beat:number,low:number,streak:number){
  const heat=.36*ramp(beat,16)+.31*ramp(beat,32)+.33*ramp(beat,64);
  return heat*(.76+.14*T.MathUtils.clamp(low,0,1)+.10*T.MathUtils.clamp(streak,0,1));
}

// Turbulence advects up around the limb. Domain warping breaks the radial
// symmetry while keeping the centre and the three release points unlit.
function corona() {
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{clock:{value:0},heat:{value:0},accent:{value:0},reach:{value:0},growth:{value:0}},
    vertexShader:`
      varying vec2 p;
      uniform float reach;
      void main(){
        p=position.xy*vec2(reach+.13,1.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,0.,1.);
      }
    `,
    fragmentShader:`
      varying vec2 p;
      uniform float clock,heat,accent,reach,growth;
      float hash(vec2 v) {
        vec3 s=fract(v.xyx*vec3(.1031,.11369,.13787));
        s+=dot(s,s.yzx+19.19);
        return fract((s.x+s.y)*s.z);
      }
      float noise(vec2 p) {
        vec2 a=floor(p), b=fract(p);
        b=b*b*(3.-2.*b);
        return mix(mix(hash(a),hash(a+vec2(1.,0.)),b.x),
                   mix(hash(a+vec2(0.,1.)),hash(a+vec2(1.)),b.x),b.y);
      }
      float curl(vec2 v) {
        mat2 m=mat2(1.67,-1.24,1.24,1.67);
        return .56*noise(v)+.29*noise(m*v+27.)+.15*noise(m*m*v-15.);
      }
      void main(){
        float r=length(p), d=r-1.;
        float x=abs(p.x);
        // Only the shoulders can trail below the disc equator. The dark
        // centre, HUD above it and the note exit directly below stay clear.
        float side=smoothstep(.68,1.45,x);
        float ceiling=1.58+.47*side;
        float floorY=-.96-.34*side;
        if(d<-.18||p.y<floorY||p.y>ceiling)discard;
        float envelope=smoothstep(floorY,floorY+.28,p.y)*(1.-smoothstep(ceiling-.26,ceiling,p.y));
        float limb=exp(-abs(d+.01)*25.);
        vec2 n=p/r;
        // Advect the noise fields separately. Multiplying time by a spatially
        // varying velocity stretches the side flames to stripes in long songs.
        float t=clock*2.25;
        vec2 up=p*vec2(4.1,3.1)-vec2(.34*sin(t*.67),t*1.14);
        vec2 outflow=vec2(x*3.9-t*1.16,p.y*3.85-t*.71+sign(p.x)*12.);
        float body=curl(up*.69+vec2(clock*.19,9.));
        float trail=curl(outflow*.78);
        float bend=mix(body,trail,side);
        vec2 flow=up;
        flow+=vec2(2.24,-1.29)*(bend-.5);
        float ridge=mix(curl(flow*vec2(1.37,1.24)+bend*2.1),
                        curl(outflow*vec2(1.12,1.49)+vec2(-1.8,1.52)*bend),side);
        float sparks=curl(up*vec2(2.91,2.04)+ridge*3.58);
        float fuel=.32*bend+.43*ridge+.25*sparks;
        float lift=.17+heat*(.47+.59*max(n.y,0.))+.17*accent+.47*growth;
        float mantle=fuel-.31-max(0.,d)*.49/lift;
        float core=smoothstep(-.105,.16,mantle);
        float front=clamp((x-.76)/max(.12,reach-.76),0.,1.);
        float drift=.12*sin(4.4*x-t)+.105*cos(6.*x-t*1.3)+.47*(bend-.5);
        // The upper plume crests above the wing. A smaller counter-current
        // curls underneath its lower feathers, with holes between the jets.
        float plume=p.y-drift-(.51+.71*front+.14*accent);
        float curlback=p.y+.45-.66*front*front+drift;
        float thickness=.42+.53*growth+.19*accent;
        float arc=min(abs(plume)/thickness,abs(curlback)/(.71*thickness));
        float flameFront=1.-smoothstep(.61+.21*ridge,1.,front);
        float branch=smoothstep(.02,.25,growth)*side*flameFront;
        float jet=branch*smoothstep(-.11,.14,fuel-.27-.36*arc-.10*front);
        float flame=max(core,jet)*smoothstep(-.055,.005,d);
        float halo=exp(-abs(d)*4.3)*.34+.23*branch*exp(-arc*arc*1.8);
        float spray=smoothstep(.71,.87,sparks)*smoothstep(.06,.25,d)*(branch+exp(-3.*d));
        float intensity=flame*(.63+fuel)+.84*limb+halo+spray;
        vec3 red=vec3(1.,.045,.006), gold=vec3(1.,.55,.036);
        vec3 col=mix(red,gold,smoothstep(.16,1.,flame*(.64+.47*ridge)+limb));
        col+=vec3(.29,.41,.76)*smoothstep(.85,1.65,flame+limb+.16*accent);
        float strength=clamp(intensity*(.48+.49*heat+.13*accent),0.,1.);
        strength*=envelope*smoothstep(0.,.26,heat)*(1.-smoothstep(reach-.12,reach+.1,x));
        gl_FragColor=vec4(col,strength);
      }
    `,
  });
}

export class OrbFire {
  readonly crown=new FlameCrown();
  readonly skin=new T.Mesh(new T.PlaneGeometry(2,3.44).translate(0,.36,0),corona());
  readonly motes=new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({color:0xffca71,transparent:true,depthWrite:false,blending:T.AdditiveBlending}),88);
  readonly root=new T.Group();
  private readonly pose=new T.Object3D();

  constructor(){
    this.skin.renderOrder=1;
    this.motes.frustumCulled=false;
    this.motes.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.root.add(this.skin,this.motes,this.crown);
  }

  update(beat:number,sec:number,low:number,streak:number,hit:number,reduced:boolean,progress:number,limit:number) {
    const u=this.skin.material.uniforms;
    const heat=orbHeat(beat,low,streak);
    // Reach follows the song, not combo. Beat accents perturb the surface
    // without collapsing the plume on quiet passages or after a miss.
    const growth=(.18*ramp(beat,16)+.10*ramp(beat,32)+.72*T.MathUtils.clamp(progress,0,1))*ramp(beat,16);
    const reach=heat<=0?0:reduced?1.28:1.17+(Math.max(1.17,limit)-1.17)*growth;
    u.reach.value=reach;
    u.growth.value=reduced?0:growth;
    u.heat.value=reduced?heat*.52:heat;
    this.crown.step(beat,sec,heat,hit,reduced);
    this.skin.visible=heat>0;
    this.motes.visible=!reduced && heat>0;
    this.root.visible=this.skin.visible || this.crown.visible;
    if(!this.skin.visible)return;
    const pulse=Math.pow(.5+.5*Math.cos(beat*Math.PI*2),5);
    u.accent.value=reduced?0:.6*pulse*(.4+.6*low)+.4*hit;
    u.clock.value=reduced?0:sec+.12*beat;
    if(reduced)return;
    const p=this.pose;
    this.motes.count=Math.floor((36+52*growth)*heat);
    for(let i=0;i<this.motes.count;i++){
      const f=(i*.61803399)%1, a=f*4.28-.57;
      const age=(i*.356+sec*(.84+.38*f))%1;
      const r=1+age*(.38+.32*heat);
      const size=(.011+.013*(i%4)/3)*Math.sin(age*Math.PI);
      p.position.set(Math.cos(a)*r+.06*Math.sin(age*8+i),Math.sin(a)*r+.24*age*age,.17*Math.cos(i+age));
      if(i%3!==0){
        const side=i%2?1:-1;
        const spread=age*(reach-.96);
        p.position.set(side*(.96+spread),-.46+1.35*f+.76*age+.14*Math.sin(i+age*8),.28*Math.sin(i));
        p.rotation.set(0,age*12,-side*(.45+.79*growth));
      }else p.rotation.set(0,age*12,a-1.57);
      p.scale.set(size,size*(1.55+2.35*age),size);
      p.updateMatrix();
      this.motes.setMatrixAt(i,p.matrix);
    }
    this.motes.instanceMatrix.needsUpdate=true;
  }
}
