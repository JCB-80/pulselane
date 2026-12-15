export const MOVES = ['idle','hello','ready','step','perfect','great','hold','flick','combo','fever',
  'shieldBreak','shieldRestore','miss','lastChance','plead','cry','revive','sleep','victory','heart'] as const;
export const FIXTURE_MOVES = ['standby','pulse','sweep','finale'] as const;
export type Move = typeof MOVES[number];
export type Clip = Move | typeof FIXTURE_MOVES[number];
export interface CastFrame { move: Move; phase: number; }
export function castFinish(clear:boolean,full:boolean,allPerfect:boolean):Move {
  return !clear?'sleep':allPerfect?'heart':full?'victory':'hello';
}
const weight:Partial<Record<Move,number>>={
  revive:8,shieldBreak:7,shieldRestore:7,miss:6,fever:5,combo:4,flick:3,perfect:2,great:1,
};
const priority=(m:Move)=>weight[m]??0;

// Use the song grid, never the graphics frame count. Multiple simultaneous
// judgements may arrive before a single paint. Give survival cues priority.
export class CastCues {
  private pending?:Move;
  private live?:Move;
  private start=0;
  private beats=0;
  private previous=0;
  private combo=0;
  private fever=false;

  reset(){
    this.pending=this.live=undefined;
    this.previous=this.combo=this.beats=0;
    this.fever=false;
  }
  signal(move:Move){
    if(!this.pending||priority(move)>=priority(this.pending))this.pending=move;
  }
  sample(beat:number,bpm:number,combo:number,fever:boolean,holding:boolean):CastFrame {
    const phrase=bpm>=170?8:4;
    if(beat<this.previous-.05){this.live=undefined;this.combo=0;this.fever=false;}
    this.previous=beat;
    if(Math.floor(combo/10)>Math.floor(this.combo/10))this.signal('combo');
    if(fever&&!this.fever)this.signal('fever');
    this.fever=fever;this.combo=combo;
    const move=this.pending;
    this.pending=undefined;
    if(beat-this.start>=this.beats)this.live=undefined;
    if(move&&(!this.live || priority(move)>priority(this.live) || priority(move)>=6)){
      this.live=move;this.start=beat;
      this.beats=phrase*(priority(move)>=4 ? .5 : .25);
    }
    if(this.live){
      // The same dance can also be the default after a milestone ends.
      // Keep its feet on the song grid on both sides of that transition.
      const dancing=this.live==='combo'||this.live==='fever';
      return {move:this.live,phase:dancing?beat/phrase:(beat-this.start)/this.beats};
    }
    return {move:beat<0?'ready':holding?'hold':fever?'fever':combo>=10?'combo':'step',phase:beat/phrase};
  }
}
