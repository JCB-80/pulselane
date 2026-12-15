import * as T from 'three';
import type {WingId} from '../config/gameConfig';
import { WingFlight,flightData } from './WingFlight';

// Elliptical sections taper into a swept tip. The crown along the shaft,
// trailing edge and camber are real geometry, including the reverse side.
function flightFeather() {
  const xyz:number[]=[], uv:number[]=[], indices:number[]=[];
  const steps=24, sides=12;
  for(let i=0;i<=steps;i++){
    const t=i/steps;
    const sin=Math.sin(Math.PI*t);
    const chord=Math.pow(sin,.65)*(1.32-.69*t);
    for(let j=0;j<sides;j++){
      const a=j*Math.PI*2/sides, v=Math.cos(a);
      const edge=v*chord*(1-.16*v);
      const sweep=sin*(1.06-2.52*t);
      const camber=.72*sin*(1-.8*Math.abs(v))-.5*t*t;
      xyz.push(t,edge+sweep,camber+Math.sin(a)*chord*.53);
      uv.push(t,v);
      if(i===steps)continue;
      const k=i*sides+j, next=i*sides+(j+1)%sides;
      if(i>0)indices.push(k,next,k+sides);
      if(i+1<steps)indices.push(next,next+sides,k+sides);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function nacre(map:T.Texture) {
  return new T.ShaderMaterial({
    uniforms:{venue:{value:map},prism:{value:0},phase:{value:0},energy:{value:0}},
    vertexShader:`
      varying vec3 N,V;
      varying vec2 vane;
      varying float seed;
      void main(){
        mat3 m=mat3(instanceMatrix);
        vec3 scales=vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));
        N=normalize(normalMatrix*m*(normal/scales));
        V=-(modelViewMatrix*instanceMatrix*vec4(position,1.)).xyz;
        vane=uv;
        seed=float(gl_InstanceID);
        gl_Position=projectionMatrix*vec4(-V,1.);
      }
    `,
    fragmentShader:`
      uniform sampler2D venue;
      uniform float prism,phase,energy;
      varying vec3 N,V;
      varying vec2 vane;
      varying float seed;
      void main(){
        vec3 n=normalize(N), v=normalize(V);
        vec3 r=reflect(-v,n);
        // A pair of mirrored softboxes, and the colours of the actual venue.
        vec3 ref=texture2D(venue,vec2(.5+.43*r.x,.65+.26*r.y)).rgb;
        float x=vane.x, d=abs(vane.y);
        float vein=1.-smoothstep(.018,.136,d);
        float rim=pow(1.-clamp(dot(n,v),0.,1.),2.);
        float filigree=.5+.5*sin(138.*(x-.122*d)+seed*1.13);
        float tip=smoothstep(.46,1.,x);
        float light=clamp(.48+.46*n.y+.31*n.z,0.,1.);
        float glint=pow(max(0.,1.-abs(r.y-.23-.49*abs(r.x))),10.);
        float travel=fract(phase*.25);
        float wave=1.-smoothstep(.0,.115,abs(travel*1.44-.21-x+.014*seed));
        vec3 enamel=mix(vec3(.74,.11,.105),vec3(.50,.12,.50),prism);
        vec3 gold=mix(vec3(1.,.63,.185),vec3(1.,.46,.56),prism);
        vec3 pearl=mix(vec3(1.,.938,.69),vec3(1.,.88,.96),prism);
        vec3 color=mix(enamel,gold,smoothstep(.05,.66,light));
        color=mix(color,pearl,light*(.59+.27*tip));
        color*=.62+.35*light+.08*filigree-.15*d;
        color+=ref*.28+gold*(.46*vein+.55*rim+.19*tip);
        color+=pearl*(.35*glint+.35*wave+.095*energy+.13*tip);
        gl_FragColor=vec4(color,1.);
      }
    `,
  });
}

/** One hinged wing on each side, in units of the LED disc radius.
 * Both sides share a single feather model, shader and set of transforms. */
export class StellarWings {
  readonly root=new T.Group();
  private readonly pair:T.InstancedMesh[];
  private readonly pose=new T.Object3D();
  private readonly material:T.ShaderMaterial;

  private flight?:WingFlight;
  private readonly venue:T.Texture;

  readonly id:WingId;
  private failed=false;
  get status(){return this.flight?'ready':this.failed?'error':'loading'}

  constructor(map:T.Texture,id:WingId='stellar_wings') {
    this.id=id;
    this.venue=map;
    const feather=flightFeather();
    this.material=nacre(map);
    this.pair=[-1,1].map(side=>{
      const mesh=new T.InstancedMesh(feather,this.material,21);
      mesh.frustumCulled=false;
      mesh.scale.x=side;
      mesh.position.set(side*.961,-.048,0);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.root.add(mesh);
      return mesh;
    });
    if(typeof window!=='undefined') {
      void flightData(id).then(data=>this.attachFlight(data)).catch(()=>{
        this.failed=true;
        // The existing articulated feathers remain usable on a missing/corrupt asset.
      });
    }
  }

  async attachFlight(data:ArrayBuffer){
    const flight=await WingFlight.decode(data,this.venue,this.id);
    if(this.flight)return;
    this.flight=flight;
    this.root.add(flight.scene);
    for(const mesh of this.pair)mesh.visible=false;
  }

  update(beat:number,tier:number,hit:number,span:number,prism:boolean,reduced:boolean){
    if(this.flight){
      this.flight.update(beat,tier,hit,span,prism,reduced);
      return;
    }
    const time=reduced?0:beat;
    const lift=reduced?0:hit;
    const level=reduced?.6:tier;
    const u=this.material.uniforms;
    u.phase.value=time;
    u.prism.value=prism?1:0;
    u.energy.value=lift;
    const p=this.pose;
    let k=0;
    for(let row=0;row<3;row++){
      const n=9-2*row;
      const size=1-row*.285;
      for(let i=0;i<n;i++,k++){
        const f=i/(n-1);
        // The downstroke travels out through the long feathers before the
        // smaller shoulder coverts follow. Beat is the recorded song cursor.
        const cycle=time*Math.PI*.5-.72*f-.3*row;
        const flex=Math.sin(cycle), rock=Math.cos(cycle);
        const extent=.82+.105*level+.052*flex+.024*lift;
        const reach=span*extent*size*(1-.55*Math.pow(f,1.55));
        const rise=size*((.98-1.49*f)*(.79+.19*level)+.20*flex+.13*lift+.12*row);
        const splay=Math.atan2(rise,reach);
        p.position.set(.008+size*(.15-.08*f),.16-.28*f+.033*row,.126*row+.017*i);
        p.rotation.set(.21*rock-.41*f,.12+.23*rock-.12*f,splay,'ZYX');
        p.scale.set(Math.hypot(reach,rise),(.16+.045*(1-f))*(1-.108*row),.064);
        p.updateMatrix();
        for(const wing of this.pair)wing.setMatrixAt(k,p.matrix);
      }
    }
    for(const wing of this.pair)wing.instanceMatrix.needsUpdate=true;
  }
}
