import * as T from 'three';
import { STAIR_SCALE, opticalHorizon, STRIKE_HALF_WIDTH, STRIKE_Y } from './StageRig';

export const HOME = 5.6;
// End the physical deck on the visible landing, before the virtual horizon.
export const HORIZON = HOME / STAIR_SCALE;

export function frameCamera(camera:T.PerspectiveCamera, w:number,h:number,stairs:number) {
  const horizon=opticalHorizon(h,stairs);
  const pixels=w*STRIKE_HALF_WIDTH/1.5;
  camera.far = Math.max(camera.far,HORIZON + 100);
  camera.fov=T.MathUtils.radToDeg(2*Math.atan(h/(2*pixels*HOME)));
  camera.position.set(0,(STRIKE_Y*h-horizon)/pixels,0);
  camera.setViewOffset(w,h,0,h*.5-horizon,w,h);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export function addMesh<G extends T.BufferGeometry,M extends T.Material>(
  parent:T.Object3D, geo:G, mat:M, x=0,y=0,z=0) {
  const mesh=new T.Mesh(geo,mat);
  mesh.position.set(x,y,z);
  parent.add(mesh);
  return mesh;
}

export function brushed(color:number, shininess=35, specular=0x585366) {
  return new T.MeshPhongMaterial({color,specular,shininess});
}

export function luminous(color:number|string) {
  return new T.MeshBasicMaterial({color,toneMapped:false});
}

/** A feathered light shaft, brighter near its real fixture than its far end. */
export function beamTexture() {
  const canvas=document.createElement('canvas');
  canvas.width=128; canvas.height=256;
  const c=canvas.getContext('2d')!;
  const g=c.createLinearGradient(0,0,128,0);
  g.addColorStop(0,'#fff0');g.addColorStop(.30,'#fff4');g.addColorStop(.47,'#fffd');
  g.addColorStop(.5,'#fff');g.addColorStop(.53,'#fffd');g.addColorStop(.7,'#fff4');g.addColorStop(1,'#fff0');
  c.fillStyle=g;c.fillRect(0,0,128,256);
  c.globalCompositeOperation='destination-in';
  const a=c.createLinearGradient(0,0,0,256);
  a.addColorStop(0,'#fff0');a.addColorStop(.5,'#fff6');a.addColorStop(.86,'#fffd');a.addColorStop(1,'#fff');
  c.fillStyle=a;c.fillRect(0,0,128,256);
  return new T.CanvasTexture(canvas);
}

export function bloomTexture() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const c=canvas.getContext('2d')!;
  const bloom=c.createRadialGradient(64,64,0,64,64,64);
  bloom.addColorStop(0,'#fff');bloom.addColorStop(.09,'#fffc');bloom.addColorStop(.25,'#fff5');
  bloom.addColorStop(.6,'#fff1');bloom.addColorStop(1,'#fff0');
  c.fillStyle=bloom;c.fillRect(0,0,128,128);
  return new T.CanvasTexture(canvas);
}

export function wash(root:T.Object3D, texture:T.Texture, color:number, width:number, height:number,segments=1) {
  const m=new T.MeshBasicMaterial({map:texture,color,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending, side:T.DoubleSide,forceSinglePass:true});
  const mesh=addMesh(root,new T.PlaneGeometry(width,height,1,segments),m);
  mesh.renderOrder=2;
  return mesh;
}
