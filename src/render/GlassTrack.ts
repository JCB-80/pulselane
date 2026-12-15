import * as T from 'three';
import { addMesh, HOME, HORIZON } from './DeckView';
import { STAIR_SCALE, railScale, railReach, RELEASE_DEPTH, type RailTimeline } from './StageRig';
import type { RailEqId } from '../config/gameConfig';

const vertexShader=`
varying vec3 deck;
void main() {
  deck=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

// Local deck coordinates are in key widths. Reflections and the clock markings
// stay on the ground, while the four rails meet at a single optical horizon.
const fragmentShader=`
varying vec3 deck;
uniform sampler2D venue;
uniform vec3 heights,releasePower,keyGlow;
uniform float startScale,home,disc,time,phase,preset,fever,solid;
float band(float d,float w) {
  float aa=max(.0006,fwidth(d)*.6);
  return 1.-smoothstep(w-aa,w+aa,abs(d));
}
float rand(vec2 p) {
  return fract(sin(dot(p,vec2(41.83,63.945)))*19423.22);
}
void main() {
  float x=deck.x, z=-deck.z;
  float u=home/z;
  float lane=clamp(floor(x+1.5),0.,2.);
  float sx=x-lane+1.;
  float d=abs(sx),edge=.5-d;
  float left=step(lane,.1), right=step(1.9,lane);
  vec3 which=vec3(left,1.-left-right,right);
  vec3 ink=vec3(.048,.804,1.)*left+vec3(1.,.226,.583)*which.y+vec3(1.,.67,.14)*right;
  float lit=dot(which,keyGlow);
  float shot=dot(which,releasePower);
  float tip=dot(which,heights);
  float metal=rand(floor(vec2(x*765.,z*8.)));
  float ripple=.002*sin(z*18.+x*.6)+.004*(metal-.5);
  vec2 ref=vec2(.5+.31*x*sqrt(u),1.-disc+u*.19+ripple);
  vec3 env=texture2D(venue,ref).rgb;
  // A smoky mirror with longitudinal brushed grain and ambient occlusion.
  vec3 col=vec3(.020,.032,.078)+ink*(.038+.049*u);
  col+=env*env*(.31-.19*u)*(.75+.25*metal);
  col+=vec3(.025,.025,.04)*smoothstep(.24,.37,d);
  col+=ink*(.19+.12*fever)*exp(-max(edge,0.)*10.);
  col+=ink*(.38+.27*lit)*lit*pow(u,4.);
  col+=vec3(.016,.018,.02)*smoothstep(.33,.5,u)*metal;
  // Keep the last stretch legible under the hit flash. Leave the lit rails intact.
  float keyBed=smoothstep(.68,.96,u)*(1.-smoothstep(.32,.48,d));
  col=mix(col,vec3(.035,.051,.094),.82*keyBed);
  float tick=fract((z-home)/2.14+phase);
  float seam=band(tick-.5,.006)*smoothstep(.34,.62,u);
  col*=1.-.44*seam;
  col+=vec3(.072,.078,.095)*band(tick-.51,.004)*smoothstep(.34,.62,u);
  // One continuous equalizer extrusion for each lane, ending precisely at release.
  if(solid<.5 && u<=tip && d<.39) {
    float along=(u-startScale)/max(tip-startScale,.001);
    vec3 tint=ink;
    if(preset>3.5)tint=.58+.42*cos(vec3(.0,2.094,4.188)+lane*2.+along*3.+time*.88);
    else if(preset>2.5)tint=mix(ink,vec3(1.,.56,.19),.44);
    float gloss=.27+.51*along+.20*smoothstep(.29,.39,d);
    if(preset>.5&&preset<1.5)gloss+=.34*step(sx,along*.63-.47);
    if(preset>1.5&&preset<2.5)gloss+=.23*pow(.5+.5*sin(along*5.-time*3.),3.);
    if(preset>2.5&&preset<3.5)gloss+=.24*pow(along,4.);
    col=mix(vec3(.015,.037,.09),tint,gloss)+(.09+.13*shot)*pow(along,3.);
    col+=vec3(.66)*band(z-home/tip,.12);
  }
  float delta=max(0.,u-tip);
  col+=ink*shot*.47*exp(-delta*48.)*(1.-smoothstep(.16,.45,d));
  // Machined shoulders and inlaid luminous strips.
  float outside=step(1.4,abs(x));
  vec3 stripe=mix(vec3(.92,.51,.76),x<0.?vec3(.19,.84,1.):vec3(1.,.76,.32),outside);
  stripe=mix(stripe,vec3(1.,.79,.34),fever*outside*.64);
  float radius=mix(.018,.042,outside);
  col=mix(col,vec3(.036,.049,.079)+env*.29+metal*.06,band(edge,radius));
  col+=vec3(.35,.36,.40)*band(edge-radius*.79,.0038);
  col+=stripe*(.36+.27*fever+.20*lit)*exp(-abs(edge)*46.);
  col+=stripe*band(edge,.005+.005*outside)*.7;
  col+=vec3(.7)*band(edge,.003)*.74;
  float marker=band(tick-.5,.087)*band(edge-.067,.009);
  col+=stripe*marker*outside*smoothstep(.18,.45,u);
  col=mix(vec3(1.,.82,.56),col,smoothstep(.006,.075,u));
  gl_FragColor=vec4(col,1.);
}`;

export class GlassTrack {
  readonly map=new T.Texture();
  private readonly uniforms={
    venue:{value:this.map},heights:{value:new T.Vector3()},releasePower:{value:new T.Vector3()},
    keyGlow:{value:new T.Vector3()},home:{value:HOME},startScale:{value:STAIR_SCALE},disc:{value:.32},time:{value:0},
    solid:{value:0},phase:{value:0},preset:{value:0},fever:{value:0},
  };
  private readonly bed:T.Mesh;
  private plateKey='';
  private plateWidth=0;
  private plateHeight=0;
  constructor(scene:T.Scene) {
    const surface=new T.PlaneGeometry(3,HORIZON-HOME).rotateX(-Math.PI/2).translate(0,0,-(HOME+HORIZON)/2);
    this.bed=addMesh(scene,surface,new T.ShaderMaterial({uniforms:this.uniforms,vertexShader,fragmentShader}));
    this.map.minFilter=T.LinearFilter;
    this.map.generateMipmaps=false;
  }

  update(backdrop:HTMLCanvasElement,plate:string,camera:T.Camera,horizon:number,rig:RailTimeline,
         bands:Float32Array,style:RailEqId,beat:number,lanes:readonly number[],reduced:boolean,fever:boolean,solid=false) {
    const plateKey=plate+':'+backdrop.width+':'+backdrop.height;
    if((this.plateKey!==plateKey || this.map.image!==backdrop) && backdrop.width>0 && backdrop.height>0) {
      // WebGL2 allocates immutable storage. The small audition and the game
      // share materials, but not the pixel dimensions of the backdrop.
      if(this.plateWidth && (backdrop.width!==this.plateWidth || backdrop.height!==this.plateHeight)) {
        this.map.dispose();
      }
      this.plateWidth=backdrop.width;
      this.plateHeight=backdrop.height;
      this.map.image=backdrop;
      this.map.needsUpdate=true;
      this.plateKey=plateKey;
    }
    // Lower the deck just below the glass notes, preserving its projected corners.
    const factor=1+.115/camera.position.y;
    this.bed.scale.set(factor,1,factor);
    this.bed.position.y=-.115;
    const u=this.uniforms;
    u.solid.value=solid?1:0;
    u.disc.value=horizon;
    u.phase.value=reduced?0:beat-Math.floor(beat);
    u.time.value=reduced?0:beat;
    u.preset.value=['eq_neon','eq_crystal','eq_pulse','eq_comet','eq_solar'].indexOf(style);
    u.fever.value=fever?1:0;
    u.keyGlow.value.fromArray(lanes);
    const exit=railScale(RELEASE_DEPTH);
    for(let i=0;i<3;i++) {
      const power=(bands[3*i]+bands[3*i+1])*.5;
      u.heights.value.setComponent(i,STAIR_SCALE+(exit-STAIR_SCALE)*railReach(rig.stroke[i],power,reduced));
      u.releasePower.value.setComponent(i,reduced?0:rig.launch[i]);
    }
    return u.heights.value;
  }
}
