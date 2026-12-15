import * as T from 'three';

const TONGUES=64, SEGMENTS=9;
export const STRIDE=(SEGMENTS+1)*2;

// Individual twisted sheets leave the hot rim in rising, curling waves.
// Flames below the equator curl along the rim, away from the stair landing.
function makeCrown(){
  const geo=new T.BufferGeometry();
  const coords=new T.BufferAttribute(new Float32Array(TONGUES*STRIDE*3),3);
  geo.setAttribute('position',coords.setUsage(T.DynamicDrawUsage));
  const uv=[],faces=[];
  for(let n=0;n<TONGUES;n++){
    for(let j=0;j<=SEGMENTS;j++){
      const k=n*STRIDE+2*j;
      uv.push(-1,j/SEGMENTS,1,j/SEGMENTS);
      if(j<SEGMENTS)faces.push(k,k+1,k+2,k+1,k+3,k+2);
    }
  }
  geo.setIndex(faces);
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  return geo;
}

function firelight(){
  return new T.ShaderMaterial({
    side:T.DoubleSide,transparent:true,forceSinglePass:true,depthWrite:false,
    blending:T.AdditiveBlending,toneMapped:false,
    uniforms:{strength:{value:.5},time:{value:0}},
    vertexShader:`
      varying vec2 flame;
      varying float phase;
      void main(){
        flame=uv;
        phase=position.x*16.+position.z*9.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 flame;
      varying float phase;
      uniform float strength,time;
      void main(){
        float t=flame.y;
        float x=abs(flame.x+.17*sin(phase+13.*t-time*9.));
        float plume=(1.-smoothstep(.12,1.,x))*(1.-smoothstep(.25,1.,t));
        float embers=.81+.19*sin(phase+19.*t-time*15.);
        vec3 red=vec3(1.,.047,.005);
        vec3 gold=vec3(1.,.56,.061);
        vec3 hot=mix(red,gold,smoothstep(.22,.88,plume*embers));
        hot+=vec3(.2,.37,.65)*smoothstep(.74,1.,plume*embers);
        gl_FragColor=vec4(hot,strength*plume*embers);
      }`
  });
}

export class FlameCrown extends T.Mesh<T.BufferGeometry,T.ShaderMaterial> {
  constructor(){
    super(makeCrown(),firelight());
    this.frustumCulled=false;
    this.renderOrder=2;
  }

  step(beat:number,sec:number,heat:number,hit:number,reduced:boolean){
    this.visible=!reduced && beat>=0;
    if(!this.visible)return;
    const t=sec+.06*beat;
    const strike=.5+.5*Math.cos(Math.PI*2*beat);
    this.material.uniforms.time.value=t;
    this.material.uniforms.strength.value=.72+.21*heat+.13*strike+.10*hit;
    const p=this.geometry.getAttribute('position');
    for(let n=0;n<TONGUES;n++){
      const seed=n*2.39996323;
      const a=(n+.5)*2*Math.PI/TONGUES+.29*t+.035*Math.sin(seed+2.7*t);
      const x=Math.cos(a),y=Math.sin(a);
      const phase=seed+t*(5.5+1.3*Math.cos(2*seed));
      const reach=(.51+.26*heat+.074*hit+.089*strike)*
        (.74+.26*Math.cos(seed))*(.85+.30*Math.sin(phase)+.14*Math.cos(phase*1.65));
      const wind=.31*x+.19*Math.sin(3.3*t+2.*x);
      const rise=T.MathUtils.smoothstep(y,-.88,.46);
      const sweep=.18+.16*Math.sin(3.8*t+seed);
      for(let j=0;j<=SEGMENTS;j++){
        const u=j/SEGMENTS;
        const h=reach*u;
        const twist=Math.sin(phase-7*u);
        const w=(.097+.028*Math.cos(seed*3))*(1.-u*u)*(.87+.14*twist);
        const radius=.982+h*(.092+.44*rise);
        const swirl=sweep*h;
        const px=x*radius+h*rise*(wind+.21*twist)-y*swirl;
        const py=y*radius+rise*h*.49+x*swirl;
        const z=.051+.065*Math.cos(phase-4*u)+.11*h;
        const k=n*STRIDE+2*j;
        p.setXYZ(k,px-y*w,py+x*w,z-w*twist);
        p.setXYZ(k+1,px+y*w,py-x*w,z+w*twist);
      }
    }
    p.needsUpdate=true;
  }
}
