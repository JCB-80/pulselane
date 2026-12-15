import * as T from 'three';
import { opticalHorizon } from './StageRig';

const COUNT = 7;
type Ray = (x:number,y:number,tx:number,ty:number,k:number,side:number,power:number) => void;

// Two opposed scanners. The first five rays form a fan and the last two skim
// the balcony behind the disc. All rays stay above the last step.
function laserFan(w:number,h:number,stairs:number,beat:number,energy:number,still:boolean,bpm:number,ray:Ray) {
  // Use song time so seeking, pausing and tempo changes also move the scanners.
  // Fast songs accent alternate beats. The surrounding stage never flashes.
  const stride=bpm>138?2:1;
  const clock=still?0:beat/stride;
  const phase=clock*Math.PI*.62;
  const age=(clock-Math.floor(clock))*60*stride/Math.max(1,bpm);
  const attack=still?0:Math.exp(-Math.max(0,age-.042)*12);
  const power=still?.68:.57+.12*energy+attack*(1.14+.16*energy);
  for(const side of [-1,1]){
    const x=w*(.5+side*.414), y=stairs-.032*h;
    // Change the aim near the stage as well as at the far, partially hidden end.
    const scan=phase+side*.48;
    const sweep=Math.sin(scan);
    const spread=.175+.092*Math.cos(phase*1.5-side*.65);
    const aim=.281+.203*sweep;
    const ceiling=h*.075;
    const balcony=stairs-.052*h;
    for(let i=0;i<5;i++){
      const p=i/4;
      const target=aim+(1.-2*p)*spread+.032*Math.sin(scan*2-.84*i);
      const ty=h*(.069+.075*p+.039*Math.sin(scan-.85*p));
      ray(x,y,w*(.5+side*target),Math.min(balcony,ty),i,side,power);
    }
    for(let i=5;i<COUNT;i++){
      const tilt=.5+.5*Math.sin(scan+1.44*(i-5)+1.15);
      ray(x,y,w*(.5-side*.48),ceiling+(balcony-ceiling)*tilt,i,side,power*.83);
    }
  }
}

// One draw call for the twelve moving faces of the two fans plus two cross beams.
export class ConcertLasers {
  readonly mesh:T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
  private readonly positions=new T.BufferAttribute(new Float32Array(COUNT*2*4*3),3).setUsage(T.DynamicDrawUsage);
  constructor(scene:T.Scene){
    const geometry=new T.BufferGeometry();
    const uv:number[]=[],indices:number[]=[],tints:number[]=[];
    for(let i=0;i<COUNT*2;i++){
      const a=i*4;
      indices.push(a,a+1,a+2,a+1,a+3,a+2);
      uv.push(-1,0,1,0,-1,1,1,1);
      const hue=i<COUNT?[.025,.68,1]:[1,.084,.39];
      if(i%COUNT===3||i%COUNT===6)hue.splice(0,3,.52,.23,1);
      for(let j=0;j<4;j++)tints.push(...hue);
    }
    geometry.setIndex(indices);
    geometry.setAttribute('position',this.positions);
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geometry.setAttribute('tint',new T.Float32BufferAttribute(tints,3));
    this.mesh=new T.Mesh(geometry,new T.ShaderMaterial({
      uniforms:{travel:{value:0},orb:{value:new T.Vector3()},gain:{value:1},viewport:{value:new T.Vector2()}},
      transparent:true,premultipliedAlpha:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,
      forceSinglePass:true,toneMapped:false,
      vertexShader:`
        attribute vec3 tint; varying vec3 hue; varying vec2 beam; varying vec3 screen;
        void main(){
          hue=tint; beam=uv;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          screen=gl_Position.xyw;
        }`,
      fragmentShader:`
        varying vec3 hue; varying vec2 beam; varying vec3 screen;
        uniform vec3 orb; uniform vec2 viewport; uniform float gain,travel;
        void main(){
          vec2 xy=(screen.xy/screen.z*vec2(.5,-.5)+.5)*viewport;
          float mask=smoothstep(orb.z,orb.z+9.,distance(xy,orb.xy))*smoothstep(.072,.18,xy.y/viewport.y);
          float d=abs(beam.x);
          float width=max(.042,fwidth(beam.x)*.52);
          float filament=1.-smoothstep(.0,width*1.9,d);
          float fog=exp(-d*4.8)*.33+exp(-d*13.)*.48;
          float aperture=exp(-beam.y*43.-d*2.9);
          vec3 color=hue*(fog+filament)+vec3(.78,.86,1.)*(filament*.49+aperture*1.6);
          // The concert plate lives behind the transparent WebGL surface.
          // Every sample, including its alpha, must fade at the edge of the beam.
          float ribbon=1.-smoothstep(.0,.126,abs(beam.y-travel));
          vec3 light=(color+hue*max(0.,gain-.72)*.29*exp(-3.5*d))*mask*gain*(1.-smoothstep(.37,1.,beam.y));
          light+=mask*ribbon*(.57*hue+.14)*(fog+.56*filament);
          gl_FragColor=vec4(light,max(light.r,max(light.g,light.b)));
        }`
    }));
    this.mesh.frustumCulled=false;
    this.mesh.renderOrder=-5;
    scene.add(this.mesh);
  }
  update(camera:T.PerspectiveCamera,w:number,h:number,stairs:number,cy:number,r:number,beat:number,energy:number,still:boolean,bpm=120){
    const u=this.mesh.material.uniforms;
    u.travel.value=still?-1:T.MathUtils.euclideanModulo(beat/(bpm>138?2:1),1)*1.3-.15;
    u.viewport.value.set(w,h); u.orb.value.set(w*.5,cy,r);
    const lens=opticalHorizon(h,stairs);
    const focal=h*camera.projectionMatrix.elements[5]*.5;
    let j=0;
    const point=(x:number,y:number,z:number)=>this.positions.setXYZ(j++,(x-w*.5)*z/focal,
      camera.position.y+(lens-y)*z/focal,-z);
    laserFan(w,h,stairs,beat,energy,still,bpm,(x,y,tx,ty,k,side,power)=>{
      if(!j)u.gain.value=power;
      const scale=Math.max(7,w*.024)/Math.hypot(tx-x,ty-y);
      const nx=(y-ty)*scale,ny=(tx-x)*scale;
      const endZ=38+k*2+(still?0:3*Math.sin(beat*.4+side));
      point(x-nx*.74,y-ny*.74,17);point(x+nx*.74,y+ny*.74,17);
      point(tx-nx*1.45,ty-ny*1.45,endZ);point(tx+nx*1.45,ty+ny*1.45,endZ);
    });
    this.positions.needsUpdate=true;
  }
}

export function drawLaserFan(c:CanvasRenderingContext2D,w:number,h:number,stairs:number,cy:number,r:number,beat:number,energy:number,still:boolean,bpm=120){
  c.save();
  c.globalCompositeOperation='screen';
  c.beginPath();c.rect(0,0,w,stairs);c.moveTo(w/2+r,cy);c.arc(w/2,cy,r,0,Math.PI*2);c.clip('evenodd');
  laserFan(w,h,stairs,beat,energy,still,bpm,(x,y,tx,ty,k,side,power)=>{
    const tint=k===3||k===6?'#a87aff':side<0?'#28dbff':'#ff448e';
    const g=c.createLinearGradient(x,y,tx,ty);
    g.addColorStop(0,'#ffffff');g.addColorStop(.13,tint);g.addColorStop(.6,tint+'bd');g.addColorStop(1,tint+'00');
    c.strokeStyle=g;
    c.beginPath();c.moveTo(x,y);c.lineTo(tx,ty);
    c.globalAlpha=power*.12;c.lineWidth=8;c.stroke();
    c.globalAlpha=power*.28;c.lineWidth=3;c.stroke();
    c.globalAlpha=Math.min(1,power);c.lineWidth=.78+.34*power;c.stroke();
    if(!k){
      const lens=c.createRadialGradient(x,y,0,x,y,14+10*power);
      lens.addColorStop(0,'white');lens.addColorStop(.15,tint);lens.addColorStop(1,tint+'00');
      c.fillStyle=lens;c.fillRect(x-34,y-34,68,68);
    }
  });
  c.restore();
}
