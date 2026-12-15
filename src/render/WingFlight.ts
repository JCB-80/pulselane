import * as T from 'three';
import {WING_MODELS,type WingId} from '../config/gameConfig.ts';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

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

// One opaque draw per side. Barbs, shaft and specular glints follow the
// skinned normals even when the wing folds away from the camera.
function plumage(map:T.Texture,id:WingId){
  return new T.ShaderMaterial({
    uniforms:{style:{value:WING_MODELS[id].style},venue:{value:map},clock:{value:0},strike:{value:0},prism:{value:0}},
    vertexColors:true,side:T.DoubleSide,toneMapped:false,
    vertexShader:`
      #include <skinning_pars_vertex>
      varying vec2 vane;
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
        offset=abs(position.x);
        vane=vec2(uv.x,uv.y*2.-1.);
        gl_Position=projectionMatrix*vec4(-V,1.);
      }`,
    fragmentShader:`
      uniform sampler2D venue;
      uniform float clock,strike,prism,style;
      varying vec2 vane;
      varying vec3 N,V,albedo;
      varying float offset;
      void main(){
        vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.);
        vec3 v=normalize(V);
        vec3 r=reflect(-v,n);
        float s=vane.x;
        float d=abs(vane.y);
        float rim=pow(max(0.,1.-abs(dot(n,v))),2.);
        float cut=smoothstep(.68,.99,d);
        float shaft=1.-smoothstep(.0,.105,d);
        float grooves=.5+.5*sin(137.*(s-.124*d)+.3*sin(49.*s));
        float softbox=pow(max(0.,1.-abs(r.y-.36+.42*abs(r.x))),9.);
        float light=clamp(.38+.46*n.y+.37*n.z,.04,1.);
        float glint=1.-smoothstep(.0,.21,abs(fract(clock*.5)*2.65-.22-offset));
        vec3 env=texture2D(venue,vec2(.5+.4*r.x,.63+.31*r.y)).rgb;
        vec3 amber=mix(vec3(1.,.53,.11),vec3(.93,.31,.63),prism);
        vec3 ivory=mix(vec3(1.,.963,.82),vec3(.80,.91,1.),prism);
        vec3 shade=mix(vec3(.34,.076,.025),vec3(.32,.055,.325),prism);
        vec3 warm=mix(albedo,albedo.rbg,prism*.64);
        vec3 base=mix(shade,warm,.16+.78*light);
        base=mix(base,ivory,.08+.40*smoothstep(.23,.96,s)*light);
        base*=.85+.11*grooves-.29*cut;
        base+=env*.21+amber*(.32*shaft+.14*rim+.23*smoothstep(.87,.995,d));
        base+=ivory*(.28*softbox+.44*glint+.11*strike+.15*smoothstep(.69,1.,s));
        if(style>.5 && style<1.5){
          float flame=.5+.5*sin(18.*s-8.*clock+.86*sin(5.*d));
          base=albedo*(.56+.36*light+.15*grooves);
          base+=vec3(1.,.29,.016)*(.3*shaft+.35*rim+.34*cut+.14*flame);
          base+=vec3(1.,.68,.29)*(.39*glint+.24*strike+.52*pow(s,4.)+.23*softbox);
        }else if(style>1.5 && style<2.5){
          float facet=step(.54,d)*.33+.31*step(.0,vane.y);
          base=albedo*(.42+facet+.30*light)+.25*env;
          base+=vec3(.26,.91,1.)*(.81*cut+.36*shaft+.4*rim);
          base+=vec3(.83,.87,1.)*(.52*glint+.55*softbox+.21*strike);
        }else if(style>2.5){
          float spine=smoothstep(.56,.71,albedo.r);
          base=albedo*(.39+.54*light+.14*grooves);
          base+=vec3(.9,.04,.15)*(.27*rim+.38*cut+.17*glint+.13*strike);
          base+=vec3(.91,.5,.42)*spine*(.29*shaft+.29*softbox+.92*glint+.43*s*s);
          base+=vec3(.13,.08,.27)*softbox;
        }
        gl_FragColor=vec4(base,1.);
      }`,
  });
}

export class WingFlight {
  readonly scene:T.Group;
  private readonly mixer:T.AnimationMixer;
  private readonly material:T.ShaderMaterial;
  private readonly sides:T.Object3D[];
  static async decode(data:ArrayBuffer,map:T.Texture,id:WingId='stellar_wings'){
    const gltf=await new GLTFLoader().parseAsync(data,'');
    const clip=gltf.animations.find(c=>c.name===WING_MODELS[id].clip);
    if(!clip || clip.duration!==4 || clip.tracks.length!==10)throw Error('Invalid wing animation');
    return new WingFlight(gltf.scene,clip,map,id);
  }
  private constructor(scene:T.Group,clip:T.AnimationClip,map:T.Texture,id:WingId){
    this.scene=scene;
    this.scene.name=clip.name;
    this.material=plumage(map,id);
    this.sides=['LeftWing','RightWing'].map(name=>scene.getObjectByName(name)!);
    if(!this.sides.every(Boolean))throw Error('Incomplete wing pair');
    let meshes=0;
    scene.traverse(object=>{
      const mesh=object as T.SkinnedMesh;
      if(!mesh.isSkinnedMesh)return;
      meshes++;
      mesh.frustumCulled=false;
      mesh.material=this.material;
    });
    if(meshes!==2)throw Error('Expected two wing meshes');
    this.mixer=new T.AnimationMixer(scene);
    this.mixer.clipAction(clip).setLoop(T.LoopRepeat,Infinity).play();
  }
  update(beat:number,tier:number,hit:number,span:number,prism:boolean,reduced:boolean){
    const t=reduced?.86:((beat%4)+4)%4;
    const accent=reduced?0:Math.max(0,Math.min(1,hit));
    const open=reduced?.9:.875+.082*tier+.033*accent;
    this.mixer.setTime(t);
    for(const side of this.sides){
      side.scale.set(span*open/2,.90+.05*accent,.85);
      side.position.y=.012+.043*accent;
    }
    const u=this.material.uniforms;
    u.clock.value=reduced?0:t;u.strike.value=accent;u.prism.value=prism?1:0;
  }
}
