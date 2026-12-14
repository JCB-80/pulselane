import * as T from 'three';
import { HOME } from './DeckView';
import { STRIKE_HALF_WIDTH } from './StageRig';

const people=16;
const up=new T.Vector3(0,1,0);

/** Two groups in the front pit. Project their feet below the camera crop.
 * Upper arms and forearms hinge separately and each hand carries its light. */
export class FrontRow {
  readonly root=new T.Group();
  private readonly bodies=new T.InstancedMesh(new T.SphereGeometry(1,10,8),new T.ShaderMaterial({
    vertexShader:`
      varying vec3 n,eye;
      void main(){
        mat3 m=mat3(instanceMatrix);
        vec3 d=vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));
        n=normalize(normalMatrix*m*(normal/d));
        eye=-(modelViewMatrix*instanceMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*vec4(-eye,1.);
      }
    `,
    fragmentShader:`
      varying vec3 n,eye;
      void main(){
        vec3 v=normalize(eye), normal=normalize(n);
        float edge=pow(1.-max(0.,dot(normal,v)),2.);
        vec3 tint=eye.x>0.?vec3(.23,.76,1.):vec3(1.,.37,.22);
        float key=max(0.,dot(normal,normalize(vec3(sign(eye.x),1.,-.2))));
        gl_FragColor=vec4(vec3(.025,.032,.082)+tint*(.15*key+.76*edge)*key,1.);
      }
    `,
  }),people*8);
  private readonly sticks=new T.InstancedMesh(new T.CylinderGeometry(1,1,2,8),
    new T.MeshBasicMaterial({toneMapped:false}),people);
  private readonly a=new T.Vector3();
  private readonly b=new T.Vector3();
  private readonly axis=new T.Vector3();
  private readonly joint=new T.Object3D();
  private index=0;
  constructor(){
    this.root.add(this.bodies,this.sticks);
    for(const mesh of [this.bodies,this.sticks]){
      mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    }
    const colors=[0x60eaff,0xff75ae,0xffd36a,0xb7a6ff];
    for(let i=0;i<people;i++)this.sticks.setColorAt(i,new T.Color(colors[i%4]));
  }
  private oval(x:number,y:number,z:number,w:number,h:number,depth:number,tilt:number){
    const p=this.joint;
    p.position.set(x,y,z);
    p.scale.set(w,h,depth);
    p.rotation.set(0,0,tilt);
    p.updateMatrix();
    this.bodies.setMatrixAt(this.index++,p.matrix);
  }
  private limb(dx:number,dy:number,dz:number,r:number,stick=-1){
    const p=this.joint;
    this.axis.set(dx,dy,dz);
    this.b.copy(this.a).add(this.axis);
    p.position.lerpVectors(this.a,this.b,.5);
    p.scale.set(r,this.axis.length()*.5+(stick>=0?0:r*.65),r);
    p.quaternion.setFromUnitVectors(up,this.axis.normalize());
    p.updateMatrix();
    if(stick>=0)this.sticks.setMatrixAt(stick,p.matrix);
    else this.bodies.setMatrixAt(this.index++,p.matrix);
    this.a.copy(this.b);
  }
  update(w:number,h:number,horizon:number,cameraY:number,beat:number,bass:number,reduced:boolean) {
    this.index=0;
    const focal=w*STRIKE_HALF_WIDTH/1.5*HOME;
    const scale=Math.min(w/390,h/814);
    for(let i=0;i<people;i++){
      const side=i<8?-1:1,k=i%8,back=k%2;
      const depth=3.15+.64*back;
      const unit=depth/focal, s=scale*unit*(1-.19*back);
      const phase=(reduced?0:beat)*Math.PI*.5+k*.63+side*1.24;
      const sway=Math.sin(phase),jump=reduced?0:Math.pow(.5+.5*Math.cos(phase*4-k*2.3),2)*(5+4*bass);
      const x=side*w*(.495-.029*k)*unit+s*sway*4;
      const y=cameraY+(horizon-h)*unit+s*(13+back*22+jump);
      const z=-depth,lean=-.24*sway;
      this.oval(x,y-13*s,z,s*10,17*s,s*6,lean);
      this.oval(x,y-3*s,z,s*12,6*s,s*6,lean);
      this.oval(x+s*sway*2,y+6*s,z,s*(6+i%3*.6),s*8.4,s*7,lean);
      for(const dir of [-1,1]){
        const high=dir===side||k%3===1;
        const a=phase+.47*dir;
        this.a.set(x+dir*8*s,y-3*s,z);
        this.limb(s*(dir*5+3*sway),s*(high?10+3*Math.sin(a):-8),s*-4,2.75*s);
        this.limb(s*(6*sway-dir*1.6),s*(high?12+2*Math.cos(a):7),s*-4,2.16*s);
        if(dir===side){
          this.oval(this.a.x,this.a.y,this.a.z,2.6*s,3.1*s,2.2*s,lean);
          this.limb(s*(6*sway+dir*1.8),s*14,s*-3,1.28*s,i);
        }
      }
    }
    this.bodies.instanceMatrix.needsUpdate=this.sticks.instanceMatrix.needsUpdate=true;
  }
}
