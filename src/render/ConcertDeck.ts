import { StageCast } from './StageCast';
import * as T from 'three';
import { ConcertLasers } from './ConcertLasers';
import type { SekaiRenderState } from './SekaiStageRenderer';
import { beamTexture, bloomTexture, frameCamera, HOME } from './DeckView';
import { STACK_DEPTH, StageWings } from './StageWings';
import { GlassTrack } from './GlassTrack';
import { PerformanceRig, type BeamFrame } from './PerformanceRig';
import { NoteRack } from './NoteRack';
import { isWingEffect, type WingId, type StageDecorId } from '../config/gameConfig.ts';
import { StellarWings } from './StellarWings';
import { wingSpan } from './WingFlight';
import { FrontRow } from './FrontRow';
import { OrbFire } from './OrbFire';
import { opticalHorizon, STRIKE_HALF_WIDTH, STRIKE_Y, type RailTimeline } from './StageRig';

export class ConcertDeck {
  private readonly scene=new T.Scene();
  private readonly camera=new T.PerspectiveCamera(60,1,.2,600);
  private readonly renderer:T.WebGLRenderer;
  private readonly shaft=beamTexture();
  private readonly bloom=bloomTexture();
  private readonly wings=new StageWings(this.scene,this.shaft,this.bloom);
  private readonly track=new GlassTrack(this.scene);
  private rig3D?:PerformanceRig;
  private readonly disc=new T.Group();
  private readonly fire=new OrbFire();
  private feathers?:StellarWings;
  private readonly flights=new Map<WingId,StellarWings>();
  wingStatus(id:WingId){return this.flights.get(id)?.status??'loading'}
  private crowd?:FrontRow;
  private cast?:StageCast;
  private readonly rack=new NoteRack(this.scene,this.bloom);
  private readonly back=new T.DirectionalLight(0xffc792,2.6);
  private shaderFailure=false;
  private lasers?:ConcertLasers;
  private horizon=-1;
  private density=0;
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
    // A device can offer WebGL2 and still reject a material at link time.
    // Keep the normal Canvas fallback and never offer a broken premium preview.
    this.renderer.debug.onShaderError=(ctx,program,vertex,fragment)=>{
      this.shaderFailure=true;
      console.error('Stage shader error',ctx.getProgramInfoLog(program),
        ctx.getShaderInfoLog(vertex),ctx.getShaderInfoLog(fragment));
    };
    this.scene.add(new T.HemisphereLight(0xd1e3ff,0x9380aa,1.36));
    const main=new T.DirectionalLight(0xfff1dd,2.18);
    main.position.set(4,6,5);
    this.back.position.set(-4,4,-3);
    this.scene.add(main,this.back,this.disc);
    this.disc.add(this.fire.root);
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

  get available() { return !this.shaderFailure && !this.renderer.getContext().isContextLost(); }

  draw(ctx:CanvasRenderingContext2D,w:number,h:number,dpr:number,origin:number,
      backdrop:HTMLCanvasElement,st:SekaiRenderState,rig:RailTimeline,flash:number,lanes:readonly number[],
      bands:Float32Array,set:StageDecorId|undefined,reduced:boolean,show:BeamFrame,radius:number,discCenter:number):boolean {
    if(!this.available)return false;
    if(this.width!==w || this.height!==h || this.horizon!==origin || this.density!==dpr){
      this.density=dpr;
      this.width=w; this.height=h; this.horizon=origin;
      this.renderer.setPixelRatio(Math.min(2,Math.max(.25,dpr)));
      this.renderer.setSize(w,h,false);
      frameCamera(this.camera,w,h,origin);
    }
    const lens=opticalHorizon(h,origin);
    const warm=set==='golden_organ'||set==='sunset_sails'||(!set&&st.stageNo<=20);
    const red=st.stageNo>20;
    this.back.color.setHex(warm?0xffc688:red?0xff4934:0x68adff);
    this.back.intensity=2.4+(reduced?0:flash*2);
    const decor=st.equippedDecors;
    this.wings.update(st.beat,st.spectrum??bands,flash,warm,red,decor.includes('woofer_speaker'),
        decor.includes('laser_grid'),decor.includes('club_spotlights'),reduced);
    if(decor.includes('laser_grid') && !st.isLobby){
      this.lasers ??= new ConcertLasers(this.scene);
      this.lasers.mesh.visible=true;
      this.lasers.update(this.camera,w,h,origin,discCenter,radius,st.beat,(st.spectrum??bands)[0],reduced,(st.bpm??120)*st.playbackRate);
    }else if(this.lasers) this.lasers.mesh.visible=false;
    const heights=this.track.update(backdrop,set??(red?'eclipse':'sunset'),this.camera,origin/h,rig,bands,
      st.railEq??'eq_neon',st.beat,lanes,reduced,st.feverActive,!!st.performancePack);
    if(st.performancePack) {
      this.rig3D??=new PerformanceRig(this.scene,this.track.map,this.bloom);
      this.rig3D.update(st.performancePack,st.beat,heights,rig.launch,st.heldLanes,show,this.camera.position.y,reduced);
    } else if(this.rig3D) this.rig3D.root.visible=false;
    // The camera looks at the steps. The orb, fire and wings stay at the
    // separate screen-space centre of the circular display above the stairs.
    this.disc.visible=!st.isLobby && radius>0 && st.notes.length>0;
    if(this.disc.visible) {
      const depth=13, unitsPerPixel=depth/(w*STRIKE_HALF_WIDTH/1.5*HOME);
      const unit=radius*unitsPerPixel;
      this.disc.position.set(0,this.camera.position.y+(lens-discCenter)*unitsPerPixel,-depth);
      this.disc.scale.setScalar(unit);
      const low=st.spectrum??bands;
      const bass=.72*low[0]+.28*low[1];
      const strength=Math.max(flash,show.energy(0),show.energy(1),show.energy(2));
      const level=show.tier/5;
      this.fire.update(st.beat,st.songTimeSec,bass,level,strength,reduced,st.songProgress??0,w*.5/radius);
      if(isWingEffect(st.hitEffect)){
        if(this.feathers?.id!==st.hitEffect){
          if(this.feathers)this.feathers.root.visible=false;
          this.feathers=this.flights.get(st.hitEffect);
          if(!this.feathers){
            this.feathers=new StellarWings(this.track.map,st.hitEffect);
            this.flights.set(st.hitEffect,this.feathers);
            this.disc.add(this.feathers.root);
          }
        }
        this.feathers.root.visible=true;
        const span=wingSpan(w,radius);
        this.feathers.update(st.beat,level,strength,span,st.performancePack==='polar_crown',reduced);
      }else if(this.feathers)this.feathers.root.visible=false;
    }
    if(decor.includes('crowd_glowsticks') && !st.isLobby){
      if(!this.crowd){
        this.crowd=new FrontRow();
        this.scene.add(this.crowd.root);
      }
      this.crowd.root.visible=true;
      this.crowd.update(w,h,lens,this.camera.position.y,st.beat,(st.spectrum??bands)[0],reduced);
    }else if(this.crowd)this.crowd.root.visible=false;
    this.rack.update(st,rig,lanes,reduced);
    this.renderer.render(this.scene,this.camera);
    if(this.shaderFailure)return false;
    if(decor.includes('woofer_speaker'))this.ground(ctx,w,h,lens);
    if(st.cast&&!st.isLobby)(this.cast??=new StageCast()).draw(this.renderer,st,w,h,origin,reduced);
    ctx.drawImage(this.renderer.domElement,0,0,w,h);
    return true;
  }
}
