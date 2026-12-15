import { isWingEffect, type WingId, stageDecorFor, type PerformancePackId, type TrackSpec } from '../config/gameConfig';
import { steadyGrid, type SekaiNote } from '../gameplay/SekaiChart';
import type { ConcertDeck } from './ConcertDeck';
import { ConcertStage } from './ConcertStage';
import { beamTier } from './LightPillars';
import type { SekaiRenderState } from './SekaiStageRenderer';
import { RailTimeline } from './StageRig';

type PreviewId=PerformancePackId|WingId;
export type PackPreview=(canvas:HTMLCanvasElement,id:PreviewId,track:TrackSpec,combo:number)=>boolean;

function demo(track:TrackSpec) {
  const notes:SekaiNote[]=[];
  const pattern=([1,0,2,1,2,0,1,2] as const);
  const subdivision=track.bpm<145?2:1;
  for(let tick=0;tick<22*subdivision;tick++) {
    const timeSec=tick*60/(track.bpm*subdivision);
    const chord=tick%(8*subdivision)===0;
    for(const lane of (chord?[0,2] as const:[pattern[tick%8]])) {
      notes.push({id:notes.length,lane,timeSec,endTimeSec:timeSec,kind:'TAP',chordCount:chord?2:1,
        holding:false,hit:false,missed:false,holdCompleted:false,lastTickSec:timeSec});
    }
  }
  const rig=new RailTimeline(steadyGrid(track.bpm,notes[notes.length-1]!.timeSec+4),notes,track.stageNo,9.5,1,track.bpm);
  return {notes,rig};
}

/** A short, silent test pattern at the selected song's BPM. Reuse the actual
 * deck while it is idle in the lobby, with no second WebGL context or RAF. */
export class PerformancePreview {
  private readonly stage=new ConcertStage();
  private readonly bands=new Float32Array(8);
  private readonly hits=[0,0,0];
  private readonly show={tier:0,energy:(i:number)=>this.hits[i]};
  private target?:{canvas:HTMLCanvasElement,id:PreviewId,track:TrackSpec,
    score:ReturnType<typeof demo>,start:number,last:number};
  private readonly deck:ConcertDeck;
  constructor(deck:ConcertDeck) {
    this.deck=deck;
    this.stage.resize(360,444,1.5);
  }

  select(canvas:HTMLCanvasElement,id:PreviewId,track:TrackSpec,combo:number) {
    const score=this.target?.track===track?this.target.score:demo(track);
    this.show.tier=beamTier(combo);
    this.target={canvas,id,track,score,start:performance.now(),last:-Infinity};
  }

  paint(st:SekaiRenderState,reduced:boolean) {
    const item=this.target;
    if(!item)return;
    const {canvas,track,id,score}=item;
    if(!canvas.isConnected||canvas.closest('.nb-hidden')) {
      this.target=undefined;
      return;
    }
    const now=performance.now();
    if(now-item.last<1000/30)return;
    const c=canvas.getContext('2d');
    if(!c)return;
    const ready=this.deck.available;
    if(reduced && ready && canvas.dataset.ready==='true' && now-item.start>1000 && now-item.last<1000)return;
    item.last=now;
    // Begin just after a two-key strike. The eight-beat cycle is seamless.
    const time=reduced ? .082 : (now-item.start)*.001+.055;
    const beat=8+(time*track.bpm/60)%8;
    const sec=beat*60/track.bpm;
    this.hits.fill(0);
    for(const n of score.notes) {
      n.hit=n.timeSec<=sec;
      if(n.hit)this.hits[n.lane]=Math.max(this.hits[n.lane],1-(sec-n.timeSec)/.35);
    }
    score.rig.setTime(sec);
    const pulse=reduced?0:Math.exp(-6*(beat%1));
    for(let i=0;i<8;i++)this.bands[i]=.17+.62*pulse+.13*Math.cos(i+beat);
    const decor=stageDecorFor(track.stageNo);
    const set=decor&&st.equippedDecors.includes(decor.id)?decor.id:undefined;
    const wings=isWingEffect(id);
    const frame:SekaiRenderState={...st,isLobby:false,notes:score.notes,beat,songTimeSec:sec,stageNo:track.stageNo,
      hitEffect:wings?id:'neon_ring',performancePack:wings?null:id,spectrum:this.bands};
    // Crop around the actual sphere for hit effects, or the keys for packs.
    const scale=canvas.width/360;
    c.setTransform(scale,0,0,scale,0,wings?canvas.height*.55-this.stage.discCenter*scale:-100*scale);
    c.fillStyle='#060b1a';
    c.fillRect(0,0,360,444);
    this.stage.draw(c,pulse,.42,pulse,false,'#3ecbff','#b688ff',track.stageNo>20,set);
    // Reduced-motion shoppers see one still of the full design. The stage
    // itself suppresses the spin and flying pieces for this preference.
    const drew=this.deck.draw(c,360,444,1.5,this.stage.railOrigin,this.stage.backdrop,
      frame,score.rig,pulse,this.hits,this.bands,set,false,this.show,this.stage.discRadius,this.stage.discCenter);
    const status=wings?this.deck.wingStatus(id):'ready';
    if(drew && status==='loading')return;
    const readyFrame=drew && status==='ready';
    if(canvas.dataset.ready!==String(readyFrame)) {
      canvas.dataset.ready=String(readyFrame);
      canvas.dispatchEvent(new Event('packframe'));
    }
  }
}
