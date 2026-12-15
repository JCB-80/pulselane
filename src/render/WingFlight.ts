import * as T from 'three';
import {WingSparks} from './WingSparks';
import {WING_MODELS,type WingId} from '../config/gameConfig.ts';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Reserve the outer bevel for the tips, even on the smaller eclipse disc.
export function wingSpan(width:number,radius:number) {
  return Math.min(3.22,width*.483/radius-.94);
}

// WKWebView loads its local game with file: URLs. The iOS bundler supplies
// the same GLB inline so it never needs a fetch across that security boundary.
declare const __MADHAND_FLIGHTS__:Record<WingId,string>|undefined;
const files=new Map<WingId,Promise<ArrayBuffer>>();
export function flightData(id:WingId):Promise<ArrayBuffer>{
  const cached=files.get(id);
  if(cached)return cached;
  const pending=(async()=>{
    if(typeof __MADHAND_FLIGHTS__!=='undefined'){
      const bytes=atob(__MADHAND_FLIGHTS__[id]);
      const data=new Uint8Array(bytes.length);
      for(let i=0;i<data.length;i++)data[i]=bytes.charCodeAt(i);
      return data.buffer;
    }
    const response=await fetch('./art/'+WING_MODELS[id].file);
    if(!response.ok)throw Error('Wing model unavailable');
    return response.arrayBuffer();
  })().catch(err=>{files.delete(id);throw err});
  files.set(id,pending);
  return pending;
}

// One skinned surface per side. Barbs, shaft and specular glints follow the
// skinned normals even when the wing folds away from the camera.
function plumage(map:T.Texture,id:WingId){
  return new T.ShaderMaterial({
    uniforms:{style:{value:WING_MODELS[id].style},venue:{value:map},clock:{value:0},strike:{value:0},prism:{value:0}},
    vertexColors:true,side:T.DoubleSide,toneMapped:false,
    transparent:true,depthWrite:true,forceSinglePass:true,
    vertexShader:`
      #include <skinning_pars_vertex>
      attribute vec2 _plume;
      varying vec2 vane,detail;
      varying vec3 N,V,albedo;
      varying float offset;
      void main(){
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        N=normalize(normalMatrix*objectNormal);
        V=-(modelViewMatrix*vec4(transformed,1.)).xyz;
        albedo=color.rgb;
        detail=_plume;
        offset=abs(position.x);
        vane=vec2(uv.x,uv.y*2.-1.);
        gl_Position=projectionMatrix*vec4(-V,1.);
      }`,
    fragmentShader:`
      uniform sampler2D venue;
      uniform float clock,strike,prism,style;
      varying vec2 vane,detail;
      varying vec3 N,V,albedo;
      varying float offset;
      void main(){
        vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.);
        vec3 v=normalize(V);
        vec3 r=reflect(-v,n);
        float s=vane.x;
        float d=abs(vane.y);
        float role=detail.x;
        float seed=detail.y;
        float rim=pow(max(0.,1.-abs(dot(n,v))),2.5);
        float bevel=smoothstep(.72,.99,d);
        float shaft=1.-smoothstep(.005,.095+min(.08,fwidth(vane.y)*.24),d);
        float stroke=s-.128*d+.04*sin(4.*s+2.*seed);
        float grain=.5+.5*sin(136.*stroke+seed*17.);
        float gold=pow(max(0.,dot(n,normalize(vec3(.27,.78,.56)))),3.);
        float strip=pow(max(0.,1.-abs(r.y-.31+.62*abs(r.x))),13.);
        float flash=pow(max(0.,1.-abs(r.y+.4-.22*abs(r.x))),22.);
        float light=clamp(.47+.43*n.y+.32*n.z+.16*gold,.12,1.12);
        float glint=1.-smoothstep(.0,.32,abs(fract(clock*.5)*3.93-.42-offset));
        float breath=.5+.5*cos(6.283185*(s-clock*.5+seed*.27));
        vec3 env=texture2D(venue,vec2(.5+.4*r.x,.63+.31*r.y)).rgb;
        vec3 pearl=mix(vec3(1.,.94,.77),vec3(.74,.89,1.),prism);
        vec3 metal=mix(vec3(1.,.56,.123),vec3(.76,.28,.87),prism);
        vec3 sun=vec3(1.,.65,.149);
        vec3 base=albedo;
        float opacity=1.;
        float polish=(.22*strip+.15*flash+.28*glint+.086*strike)*(.58+.42*s);
        if(role<.5){
          // Individually barbed vanes, dark underlaps and ivory tips.
          if(d>.79 && grain<.16 && s>.33 && s<.87 && d+grain*.41>.94)discard;
          base*=.56+.48*light+.09*grain;
          base*=1.-.46*bevel;
          base+=metal*(.29*shaft+.17*rim+.044*grain);
          base+=pearl*(polish+.17*smoothstep(.77,1.,s)+.08*gold);
        }else if(role<1.5||abs(role-6.)<.5){
          // Curved metal quills. Narrow reflected softboxes retain a dark side.
          base*=.27+.63*light+.17*grain;
          base+=env*(.21+.37*rim)+vec3(1.,.86,.67)*(.54*strip+.37*flash+.49*glint);
          base+=mix(sun,vec3(1.,.15,.22),step(2.5,style))*(.39*bevel+.13*strike+.093*shaft);
        }else if(role<2.5){
          base=mix(albedo,vec3(1.),.17+.27*glint)*(.89+.26*breath+.26*strike);
        }else if(role<3.5){
          float flow=.5+.5*cos(32.*stroke-12.56637*clock+12.*seed+1.2*sin(7.*vane.y));
          if(d>.88 && flow<.19 && s>.34)discard;
          base*=.62+.32*light+.12*flow;
          base+=vec3(1.,.19,.024)*(.28*shaft+.38*rim+.56*bevel+.17*flow);
          base+=sun*(.56*glint+.32*strike+.45*pow(s,3.)+.28*strip+.24*flow*breath);
        }else if(role<4.5||role>6.5){
          // Cut glass. Flat triangle normals give each facet its own reflection.
          vec3 facet=normalize(cross(dFdx(V),dFdy(V)));
          float plane=abs(dot(facet,normalize(vec3(.18,.89,.43))));
          float dispersion=.5+.5*sin(7.2*facet.x+seed*6.3+1.5707963*clock);
          vec3 edge=style>1.5 && style<2.5 ? mix(vec3(.07,.81,1.),vec3(.94,.46,1.),dispersion) : mix(albedo,vec3(1.),.24);
          base=albedo*(.28+.64*plane+.32*step(0.,vane.y))+.22*env;
          base+=edge*(.78*bevel+.37*shaft+.19*dispersion+.26*rim);
          base+=vec3(.84,.92,1.)*(.51*glint+.45*strip+.28*strike+.25*pow(plane,6.));
          if(abs(role-4.)<.5)opacity=.86+.14*bevel;
        }else{
          // Tension lines radiate between the blackened ribs.
          float vein=.5+.5*sin(d*37.+3.4*sin(4.*s+seed*20.)+4.*breath);
          base*=.53+.35*light+.14*vein;
          base+=vec3(.81,.014,.097)*(.22*rim+.36*bevel+.22*glint+.12*strike+.11*s*vein);
          base+=vec3(.13,.055,.31)*(.63*strip+.25*breath);
          opacity=.82+.16*bevel;
        }
        gl_FragColor=vec4(base,opacity);
      }`,
  });
}

export class WingFlight {
  readonly scene:T.Group;
  private readonly mixer:T.AnimationMixer;
  private readonly material:T.ShaderMaterial;
  private readonly sides:T.Object3D[];
  private readonly sparks:WingSparks;
  static async decode(data:ArrayBuffer,map:T.Texture,id:WingId='stellar_wings'){
    const gltf=await new GLTFLoader().parseAsync(data,'');
    const clip=gltf.animations.find(c=>c.name===WING_MODELS[id].clip);
    if(!clip || clip.duration!==4 || clip.tracks.length!==18 ||
      clip.tracks.some(track=>!gltf.scene.getObjectByName(track.name.split('.')[0])?.isObject3D))throw Error('Invalid wing animation');
    return new WingFlight(gltf.scene,clip,map,id);
  }
  private constructor(scene:T.Group,clip:T.AnimationClip,map:T.Texture,id:WingId){
    this.scene=scene;
    this.scene.name=clip.name;
    this.material=plumage(map,id);
    this.sides=['LeftWing','RightWing'].map(name=>scene.getObjectByName(name)!);
    if(!this.sides.every(Boolean))throw Error('Incomplete wing pair');
    const meshes:T.SkinnedMesh[]=[];
    scene.traverse(object=>{
      const mesh=object as T.SkinnedMesh;
      if(!mesh.isSkinnedMesh)return;
      if(!mesh.geometry.hasAttribute('_plume')||mesh.skeleton.bones.length!==9)throw Error('Incomplete vane geometry');
      meshes.push(mesh);
      mesh.frustumCulled=false;
      mesh.material=this.material;
      mesh.renderOrder=-2;
    });
    if(meshes.length!==2)throw Error('Expected two wing meshes');
    this.sparks=new WingSparks(meshes,id);
    scene.add(this.sparks.points);
    this.mixer=new T.AnimationMixer(scene);
    this.mixer.clipAction(clip).setLoop(T.LoopRepeat,Infinity).play();
  }
  update(beat:number,tier:number,hit:number,span:number,prism:boolean,reduced:boolean){
    const t=reduced?.86:((beat%4)+4)%4;
    const accent=reduced?0:Math.max(0,Math.min(1,hit));
    const open=reduced?.95:.93+.046*tier+.024*accent;
    this.mixer.setTime(t);
    for(const side of this.sides){
      side.scale.set(span*open/3.29,Math.min(.785,.265*span)*(.965+.035*accent),.88);
      side.position.y=.012+.043*accent;
    }
    this.scene.updateMatrixWorld(true);
    this.sparks.update(t,accent,reduced);
    const u=this.material.uniforms;
    u.clock.value=reduced?0:t;u.strike.value=accent;u.prism.value=prism?1:0;
  }
}
