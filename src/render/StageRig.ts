import type { RailEqId } from '../config/gameConfig';
import type { BeatGrid, SekaiNote } from '../gameplay/SekaiChart';

type Pen = CanvasRenderingContext2D;
const frequencies = [70,140,280,560,1120,2240,4480,8960] as const;
const laneColors = ['#36e7ff','#ff69be','#ffc33d'];
const spectrumColors = ['#46ffcb','#40edff','#4ba3ff','#9a7bff','#f26bff','#ff698c','#ffad5e','#fff8b1'];

/** Eight octave bands of the decoded music at the audible playhead. No microphone
 * or second audio graph. Biquad centers follow the recording's actual playback rate. */
export function readSpectrum(buffer: AudioBuffer, time: number, rate: number, out: Float32Array): Float32Array {
  const samples = buffer.getChannelData(0);
  const hz = buffer.sampleRate;
  const end = Math.min(samples.length, Math.floor(time * hz));
  const start = Math.max(0, end - Math.ceil(.032 * rate * hz));
  if (end <= start) return out.fill(0);
  for (let i=0; i<frequencies.length; i++) {
    const w = Math.min(.94, 2 * frequencies[i] / (hz * rate)) * Math.PI;
    const a = Math.sin(w) / 2.4;
    const b = a / (1+a), c = 2*Math.cos(w)/(1+a), d = (a-1)/(1+a);
    let prev=0, prev2=0, sum=0;
    for(let k=start;k<end;k++) {
      const y=b*(samples[k]-(k<start+2 ? 0 : samples[k-2])) + c*prev + d*prev2;
      prev2=prev;
      prev=y;
      sum+=y*y;
    }
    const rms = Math.sqrt(sum/(end-start));
    out[i]=Math.min(1, Math.sqrt(rms * (4+i*.7)));
  }
  return out;
}

export function noteFlight(stage: number, speed: number, rate: number): number {
  const base = stage === 1 ? 1.42 : stage > 20
    ? .76 - (stage - 20) * .016 : Math.max(.76, 1.17 - (stage - 2) * .025);
  return Math.max(.58, Math.min(1.65, base * 9.5 / speed)) * rate;
}

/** Fractional eighth-note cursor on the measured recording. The grid contains
 * real offbeats as well as downbeats, including local changes of tempo. */
function tickAt(grid: BeatGrid, seconds: number): number {
  const ms = seconds*1000;
  let a=0, b=grid.length-1;
  while (b-a>1) {
    const m=(b+a)>>1;
    if(grid[m][0]<=ms) a=m;
    else b=m;
  }
  return a+(ms-grid[a][0])/Math.max(1,grid[b][0]-grid[a][0]);
}

function timeAt(grid: BeatGrid, tick: number): number {
  const a=Math.max(0,Math.min(grid.length-2,Math.floor(tick)));
  return (grid[a][0]+(tick-a)*(grid[a+1][0]-grid[a][0]))/1000;
}

type RailNote = Pick<SekaiNote,'lane'|'timeSec'|'endTimeSec'|'hit'|'missed'>;

/** Bind each head to exactly one of three generators. Spawn time and note depth
 * come from this one schedule. No cosmetic can change either end of the flight. */
export const RELEASE_DEPTH = .59;
export const STRIKE_Y = .805;
export const STRIKE_HALF_WIDTH = .465;

// The approved 447px frame had a 54px rail entrance. Narrow only that
// end by 30%, keeping three distinct lanes and the original strike targets.
export const STAIR_SCALE = (54 * .70 / 447) / (2 * STRIKE_HALF_WIDTH);
export const opticalHorizon = (h:number,stairs:number) =>
  (stairs - STRIKE_Y * h * STAIR_SCALE) / (1 - STAIR_SCALE);

export function railScale(depth:number) {
  const z=Math.min(1,Math.max(0,depth));
  return STAIR_SCALE + (1-STAIR_SCALE)*(1-z)/(1+1.9*z);
}

/** The three EQ strokes, notes and keys share the stair landing as their upper edge. */
export function projectRail(w:number,h:number,stairY:number,depth:number) {
  if (depth<=0) return { y:STRIKE_Y*h,halfW:STRIKE_HALF_WIDTH*w,scale:1 };
  const u=railScale(depth);
  return {y:stairY+(STRIKE_Y*h-stairY)*((u-STAIR_SCALE)/(1-STAIR_SCALE)),halfW:STRIKE_HALF_WIDTH*w*u,scale:u};
}

/** Keep the launch cue in reduced motion mode. Only the travel and bloom are reduced. */
export function railReach(stroke:number,energy:number,reduced:boolean):number {
  if (stroke>=1) return 1;
  const attack=Math.min(1,Math.max(0,(stroke-.32)/.68));
  const rest=reduced ? .69 : .26+Math.min(1,Math.max(0,energy))*.195;
  return rest+(1-rest)*attack;
}
export class RailTimeline {
  private readonly positions = new Map<number, number>();
  private readonly shots: {at:number; note:RailNote}[] = [];
  private readonly grid: BeatGrid;
  private readonly steps: number;
  private tick = 0;
  private now = 0;
  private readonly rate: number;
  private readonly attack: number;
  private readonly decay: number;
  readonly stroke: [number,number,number] = [.32,.32,.32];
  readonly launch: [number,number,number] = [0,0,0];

  constructor(grid: BeatGrid, notes: readonly RailNote[], stage: number, speed: number, rate: number, bpm: number) {
    this.grid = grid;
    this.rate = rate;
    this.attack = Math.min(.17, 16/bpm)*rate;
    this.decay = Math.min(.122, 14/bpm)*rate;
    const stepCount = noteFlight(stage,speed,rate)*bpm/(30*rate);
    // The introductory track always gives a whole-beat lead at any scroll speed.
    const requested = stage===1 ? Math.round(stepCount/2)*2 : Math.round(stepCount);
    const first = notes.length ? Math.floor(tickAt(grid,notes[0].timeSec)+1e-6) : requested;
    this.steps = Math.max(1,Math.min(first,requested));
    for(const n of notes) {
      const tick=tickAt(grid,n.timeSec);
      this.positions.set(n.timeSec,tick);
      if (n.endTimeSec!==n.timeSec) this.positions.set(n.endTimeSec,tickAt(grid,n.endTimeSec));
      this.shots.push({at:timeAt(grid,tick-this.steps),note:n});
    }
  }

  setTime(now: number): void {
    this.now=now;
    this.tick=tickAt(this.grid,now);
    this.launch.fill(0);
    this.stroke.fill(.32);
    for(const shot of this.shots) {
      const age=now-shot.at;
      if(age < -this.attack)break;
      if(age>this.decay || shot.note.hit || shot.note.missed)continue;
      const lane=shot.note.lane;
      const t = Math.min(1,Math.abs(age)/(age<0 ? this.attack : this.decay));
      // Stroke is driven by the music's scored beat. Only its own tip releases a head.
      const ease = age<0 ? 1-t*t*(3-2*t) : (1-t)**1.35;
      this.stroke[lane]=Math.max(this.stroke[lane],.32+.68*ease);
      if(age>=-1e-9)this.launch[lane]=Math.min(1,1-age/this.decay);
    }
  }

  depth(sec: number): number {
    if (sec<=this.now) return (sec-this.now)/(1.1*this.rate);
    const value=((this.positions.get(sec) ?? tickAt(this.grid,sec))-this.tick)/this.steps;
    return Math.abs(value-1)<1e-9 ? 1 : value;
  }
}

/** A lane is one moving, solid piece of glass. Its leading edge shares the
 * exact projected width, depth and color origin of the released head. */
export function drawRailEq(c:Pen, style:RailEqId, cx:number, y:number, span:number, travel:number,
  bands:ArrayLike<number>, stroke:readonly number[], beat:number, reduced:boolean,
  tipSpan=span, release:readonly number[]=[0,0,0]):void {
  const time = reduced ? 0 : beat;
  c.save();
  c.translate(cx,y);
  for(let lane=0;lane<3;lane++){
    const amp = Math.min(1,(bands[lane*3]+bands[lane*3+1])*.5);
    const press = railReach(stroke[lane],amp,reduced);
    const edge = reduced ? 0 : release[lane];
    const length = travel*press;
    const laneWidth=span/3;
    const endWidth=(span+(tipSpan-span)*press)/3;
    const x0=(lane-1)*laneWidth;
    const x1=(lane-1)*endWidth;
    const a=laneWidth*.39, b=endWidth*.39;
    const radius=Math.min(4,b*.18,length*.21);
    const hue=laneColors[lane];
    const color=style==='eq_comet' ? ['#73efff','#ff7592','#ff9138'][lane] : hue;
    c.save();
    // One uninterrupted silhouette. No internal frequency bars or separate meter housing.
    c.beginPath();
    c.moveTo(x0-a,0);
    c.lineTo(x0+a,0);
    c.lineTo(x1+b,length-radius);
    c.quadraticCurveTo(x1+b,length,x1+b-radius,length);
    c.lineTo(x1-b+radius,length);
    c.quadraticCurveTo(x1-b,length,x1-b,length-radius);
    c.closePath();
    // Tinted backing keeps each moving edge distinct against a sunlit or dark disc.
    c.fillStyle='#071329';
    c.fill();
    c.strokeStyle='#080d21d9';c.lineWidth=2.4;c.stroke();
    const body=c.createLinearGradient(0,0,0,length);
    body.addColorStop(0,color+'45');
    body.addColorStop(.28,color+'71');
    body.addColorStop(.84,color+'dc');
    body.addColorStop(1,color);
    c.fillStyle=body;
    c.globalAlpha=Math.min(1,.82+amp*.10+press*.08);
    c.fill();
    c.strokeStyle=color;
    c.globalAlpha=.5+.32*press;c.lineWidth=1.05;c.stroke();
    c.clip();
    if(style==='eq_solar'){
      const solar=c.createLinearGradient(x1-b,0,x1+b,length);
      const at=(time*38+lane*67)%360;
      solar.addColorStop(0,'hsl('+at+' 100% 72%)');
      solar.addColorStop(.55,'hsl('+(at+68)+' 100% 60%)');
      solar.addColorStop(1,'hsl('+(at+134)+' 100% 75%)');
      c.fillStyle=solar;c.globalAlpha=.7;
      c.fillRect(x1-b-30,0,b*2+60,length);
    }
    const bevel=c.createLinearGradient(x0-a,0,x1+b,length*.11);
    bevel.addColorStop(0,'#ffffff88');bevel.addColorStop(.10,'#ffffff06');
    bevel.addColorStop(.62,'#14224c28');bevel.addColorStop(1,'#ffffff69');
    c.fillStyle=bevel;c.globalAlpha=.75;
    c.fillRect(x1-b-30,0,b*2+60,length);
    if(style==='eq_crystal'){
      c.fillStyle='#e8feff';c.globalAlpha=.45;
      c.beginPath();c.moveTo(x0-a,0);c.lineTo(x0+a,0);
      c.lineTo(x1-b,length*.78);c.fill();
    }
    if(style==='eq_pulse'||style==='eq_comet'){
      const cy=style==='eq_pulse' ? length*(.48+.26*Math.sin(time*3)) : length;
      const sheen=c.createRadialGradient(x1,cy,0,x1,cy,b*1.15);
      sheen.addColorStop(0,style==='eq_comet'?'#fff4ba':'#ffffff');
      sheen.addColorStop(1,'#ffffff00');
      c.globalAlpha=.7;c.fillStyle=sheen;c.fillRect(x1-b-12,0,b*2+24,length);
    }
    c.restore();
    // An illuminated seam becomes the note surface at the exact launch timestamp.
    c.save();
    c.lineCap='round';c.strokeStyle=hue;
    c.lineWidth=2.4+edge*2.3;
    c.beginPath();c.moveTo(x1-b+radius,length-1);c.lineTo(x1+b-radius,length-1);c.stroke();
    c.lineWidth=.7+edge;c.strokeStyle='#efffff';c.stroke();
    if(edge>.01){
      const glow=c.createRadialGradient(x1,length,0,x1,length,b*1.42);
      glow.addColorStop(0,'#ffffff');glow.addColorStop(.4,hue);glow.addColorStop(1,hue+'00');
      c.globalCompositeOperation='lighter';c.globalAlpha=edge*.46;
      c.fillStyle=glow;c.fillRect(x1-1.5*b,length-1.5*b,b*3,3*b);
    }
    c.restore();
  }
  c.restore();
}

/** One bounded response per key. Strong hits light the outside of the pad, never
 * the approaching bar. Rapid presses restart the envelope instead of stacking flashes. */
export function drawEqImpact(c:Pen,style:RailEqId,x:number,y:number,w:number,energy:number,lane:number):void {
  if(style==='eq_neon'||energy<=.01)return;
  const p=1-energy;
  const solar=style==='eq_solar';
  const tint=laneColors[lane];
  c.save();c.translate(x,y);c.globalCompositeOperation='lighter';
  c.globalAlpha=Math.min(.87,energy*1.35);
  if(style==='eq_pulse'||solar) {
    for(let n=0;n<(solar?3:2);n++){
      c.lineWidth=Math.max(.8,w*.012);
      c.strokeStyle=solar?spectrumColors[1+n*2]:n?tint:'#ffffff';
      c.beginPath();c.ellipse(0,w*(.11+p*.15),w*(.25+p*.29+n*.048),w*(.08+p*.17+n*.028),0,0,Math.PI*2);c.stroke();
    }
  }
  if(style!=='eq_pulse')for(const side of [-1,1]){
    for(let k=0;k<(solar?7:4);k++){
      const dx=side*w*(.11+k*.048+p*.12);
      const dy=w*(.14+p*(.46+.19*Math.sin(k*2.9)));
      if(style==='eq_crystal') {
        const r=w*.052*energy;
        c.fillStyle=k%2?tint:'#ffffff';
        c.beginPath();c.moveTo(dx,dy-1.7*r);c.lineTo(dx+r,dy);c.lineTo(dx,dy+1.7*r);c.lineTo(dx-r,dy);c.fill();
      }else{
        c.strokeStyle=solar?spectrumColors[k]:k%2?'#ffba40':'#ffffdd';
        c.lineWidth=w*.019*energy+.5;
        c.beginPath();c.moveTo(dx*.79,dy*.57);c.lineTo(dx,dy);c.stroke();
      }
    }
  }
  c.restore();
}
