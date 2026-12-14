import * as T from 'three';
import type { SekaiRenderState } from './SekaiStageRenderer';
import { beamTexture, bloomTexture, frameCamera } from './DeckView';
import { STACK_DEPTH, StageWings } from './StageWings';
import { GlassTrack } from './GlassTrack';
import { NoteRack } from './NoteRack';
import type { StageDecorId } from '../config/gameConfig';
import { STRIKE_Y, type RailTimeline } from './StageRig';

export class ConcertDeck {
  private readonly scene=new T.Scene();
  private readonly camera=new T.PerspectiveCamera(60,1,.2,600);
  private readonly renderer:T.WebGLRenderer;
  private readonly shaft=beamTexture();
  private readonly bloom=bloomTexture();
  private readonly wings=new StageWings(this.scene,this.shaft,this.bloom);
  private readonly track=new GlassTrack(this.scene);
  private readonly rack=new NoteRack(this.scene,this.bloom);
  private readonly back=new T.DirectionalLight(0xffc792,2.6);
  private horizon=-1;
  private width=0;
  private height=0;
  private readonly reflection=document.createElement('canvas');

  static open() {
    const surface=document.createElement('canvas');
    const gl=surface.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true,powerPreference:'high-performance'});
    return gl ? new ConcertDeck(surface,gl) : null;
  }

  private constructor(canvas:HTMLCanvasElement,gl:WebGL2RenderingContext) {
    this.renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
    this.renderer.setClearColor(0,0);
    this.scene.add(new T.HemisphereLight(0xd1e3ff,0x9380aa,1.36));
    const main=new T.DirectionalLight(0xfff1dd,2.18);
    main.position.set(4,6,5);
    this.back.position.set(-4,4,-3);
    this.scene.add(main,this.back);
  }

  // Mirror only the wings of this frame. A low-resolution sample and a fade
  // simulate the roughness of the floor and retain the moving cones and lights.
  private ground(ctx:CanvasRenderingContext2D,w:number,h:number,origin:number){
    const y=origin+(h*STRIKE_Y-origin)*STACK_DEPTH;
    const frame=this.renderer.domElement, crop=w*.197, height=w*.345;
    const mirror=this.reflection;
    const iw=Math.ceil(crop*.67),ih=Math.ceil(height*.4);
    if(mirror.width!==iw*2||mirror.height!==ih){mirror.width=iw*2;mirror.height=ih;}
    const c=mirror.getContext('2d')!;
    c.clearRect(0,0,mirror.width,ih);
    const bottom=frame.height*y/h, src=height*frame.height/h;
    const span=frame.width*crop/w;
    c.save();
    c.translate(0,ih);c.scale(1,-1);
    for(const side of [0,1]){
      c.drawImage(frame,side*(frame.width-span),bottom-src,span,src,side*iw,0,iw,ih);
    }
    c.restore();
    const fade=c.createLinearGradient(0,0,0,ih);
    fade.addColorStop(0,'#000b');fade.addColorStop(.55,'#0004');fade.addColorStop(1,'#0000');
    c.save();c.globalCompositeOperation='destination-in';
    c.fillStyle=fade;c.fillRect(0,0,mirror.width,ih);c.restore();
    for(const side of [0,1]){
      const start=side*(w-crop);
      ctx.drawImage(mirror,side*iw,0,iw,ih,start,y-height*.025,crop,height*.66);
      ctx.save();
      ctx.translate(start+crop*.5,y-2);ctx.scale(1,.22);
      const shadow=ctx.createRadialGradient(0,0,0,0,0,crop*.83);
      shadow.addColorStop(0,'#00000b');shadow.addColorStop(.53,'#02030cce');shadow.addColorStop(1,'#0000');
      ctx.fillStyle=shadow;ctx.fillRect(-crop,-crop,crop*2,crop*2);
      ctx.restore();
    }
  }

  draw(ctx:CanvasRenderingContext2D,w:number,h:number,dpr:number,origin:number,
      backdrop:HTMLCanvasElement,st:SekaiRenderState,rig:RailTimeline,flash:number,lanes:readonly number[],
      bands:Float32Array,set:StageDecorId|undefined,reduced:boolean):boolean {
    if(this.renderer.getContext().isContextLost())return false;
    if(this.width!==w || this.height!==h || this.horizon!==origin){
      this.width=w; this.height=h; this.horizon=origin;
      this.renderer.setPixelRatio(Math.min(1.5,Math.max(1,dpr)));
      this.renderer.setSize(w,h,false);
      frameCamera(this.camera,w,h,origin);
    }
    const warm=set==='golden_organ'||set==='sunset_sails'||(!set&&st.stageNo<=20);
    const red=st.stageNo>20;
    this.back.color.setHex(warm?0xffc688:red?0xff4934:0x68adff);
    this.back.intensity=2.4+(reduced?0:flash*2);
    const decor=st.equippedDecors;
    this.wings.update(st.beat,st.spectrum??bands,flash,warm,red,decor.includes('woofer_speaker'),
        decor.includes('laser_grid'),decor.includes('club_spotlights'),reduced);
    this.track.update(backdrop,set??(red?'eclipse':'sunset'),this.camera,origin/h,rig,bands,
      st.railEq??'eq_neon',st.beat,lanes,reduced,st.feverActive);
    this.rack.update(st,rig,lanes,reduced);
    this.renderer.render(this.scene,this.camera);
    if(decor.includes('woofer_speaker'))this.ground(ctx,w,h,origin);
    ctx.drawImage(this.renderer.domElement,0,0,w,h);
    return true;
  }
}
