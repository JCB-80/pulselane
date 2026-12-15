import * as T from 'three';
import type { WingId } from '../config/gameConfig';

// A single point draw follows actual deformed feather tips. The soft outer
// halo and small diffraction stars share their anchors with the moving mesh.
const palette:Record<WingId,number>={
  stellar_wings:0xffc158, phoenix_wings:0xff5d14, prism_wings:0x67e4ff, eclipse_wings:0xff2447
};

type Anchor={mesh:T.SkinnedMesh;vertex:number};

export class WingSparks {
  readonly points:T.Points<T.BufferGeometry,T.ShaderMaterial>;
  private readonly anchors:Anchor[]=[];
  private readonly point=new T.Vector3();
  private readonly coords:T.BufferAttribute;
  constructor(meshes:T.SkinnedMesh[],id:WingId){
    const data:number[]=[];
    for(const mesh of meshes){
      const uv=mesh.geometry.getAttribute('uv');
      const detail=mesh.geometry.getAttribute('_plume');
      for(let j=1;j<uv.count;j++){
        if(uv.getX(j)!==1 || uv.getX(j-1)===1)continue;
        const seed=detail.getY(j),role=detail.getX(j);
        if(role===5 || role===6)continue;
        const index=this.anchors.length;
        this.anchors.push({mesh,vertex:j});
        data.push(seed,(index*.381966)%1,role===2 || role===7 ? 1 : 0);
      }
    }
    const g=new T.BufferGeometry();
    this.coords=new T.BufferAttribute(new Float32Array(data.length),3).setUsage(T.DynamicDrawUsage);
    g.setAttribute('position',this.coords);
    g.setAttribute('spark',new T.Float32BufferAttribute(data,3));
    const mat=new T.ShaderMaterial({
      uniforms:{tone:{value:new T.Color(palette[id])},phase:{value:0},hit:{value:0},pixels:{value:1}},
      depthTest:false,depthWrite:false,transparent:true,premultipliedAlpha:true,blending:T.AdditiveBlending,toneMapped:false,
      vertexShader:`
        attribute vec3 spark;
        uniform float hit,phase,pixels;
        varying vec3 grain;
        void main(){
          float age=fract(phase*.5+spark.y);
          float dust=step(.57,spark.x)*(1.-spark.z);
          vec3 p=position;
          p.xy+=dust*vec2(sign(p.x)*age*.31,age*.68-.22*age*age);
          float shine=pow(max(0.,cos(phase*3.14159265+spark.x*43.)),36.);
          float burst=(.47+.5*spark.z)*shine;
          vec4 projected=projectionMatrix*modelViewMatrix*vec4(p,1.);
          float scale=abs(projectionMatrix[1][1]*length(modelMatrix[1].xyz)/projected.w);
          float diameter=mix(.31+.36*burst,.09+.085*spark.y,dust);
          gl_PointSize=clamp(pixels*scale*.5*diameter,1.,84.);
          grain=vec3(burst,dust,(1.-dust*abs(2.*age-1.))*(.72+.28*hit));
          gl_Position=projected;
        }`,
      fragmentShader:`
        uniform vec3 tone;
        varying vec3 grain;
        void main(){
          vec2 d=abs(gl_PointCoord*2.-1.);
          float r=length(d);
          float crossLight=(exp(-23.*d.x)+exp(-25.*d.y))*(1.-smoothstep(.02,1.,r));
          float core=exp(-22.*r*r);
          float aura=exp(-4.2*r*r);
          float sparkle=crossLight*grain.x+.29*core*grain.y;
          vec3 glow=tone*(.19+.22*grain.x)*aura+mix(tone,vec3(1.),.73)*(sparkle+.55*core*grain.x);
          // Composited over the concert plate. Keep opacity proportional to
          // emitted radiance, including the dim pixels at a soft sprite edge.
          vec3 light=glow*grain.z*(1.-smoothstep(.77,1.,r));
          gl_FragColor=vec4(light,max(light.r,max(light.g,light.b)));
        }`
    });
    const size=new T.Vector2();
    this.points=new T.Points(g,mat);
    this.points.renderOrder=4;
    this.points.frustumCulled=false;
    this.points.onBeforeRender=renderer=>{mat.uniforms.pixels.value=renderer.getDrawingBufferSize(size).y};
  }
  update(time:number,hit:number,still:boolean){
    this.points.visible=!still;
    if(still)return;
    const {uniforms}=this.points.material;
    uniforms.phase.value=time;uniforms.hit.value=hit;
    for(let i=0;i<this.anchors.length;i++){
      const {mesh,vertex}=this.anchors[i];
      mesh.getVertexPosition(vertex,this.point).applyMatrix4(mesh.matrix).applyMatrix4(mesh.parent!.matrix);
      this.coords.setXYZ(i,this.point.x,this.point.y,this.point.z);
    }
    this.coords.needsUpdate=true;
  }
}
