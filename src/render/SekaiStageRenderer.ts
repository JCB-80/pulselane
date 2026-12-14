import { TouringStack } from './TouringStack';
import { PerformancePreview, type PackPreview } from './PerformancePreview';
import { ConcertDeck } from './ConcertDeck';
import { stageDecorFor, type PerformancePackId, type RailEqId } from '../config/gameConfig';
import { steadyGrid, type BeatGrid } from '../gameplay/SekaiChart';
import { drawRailEq, drawEqImpact, projectRail, RailTimeline, RELEASE_DEPTH } from './StageRig';
import { BeamShow, drawPillar, drawSideLights } from './LightPillars';
import { ConcertStage } from './ConcertStage';
import type { BeamShapeId, HitEffectId, NoteSkinId, StageDecorId } from '../config/gameConfig';
import type { SekaiJudgeGrade, SekaiNote } from '../gameplay/SekaiChart';
import { StageCelebration, drawCelebration, drawWingHit } from './StageCelebration';

interface HitBurst {
  lane: 0 | 1 | 2;
  color: string;
  life: number;
  maxLife: number;
  isCritical: boolean;
  isFlick: boolean;
  points: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface SekaiRenderState {
  songTimeSec: number;
  songProgress?: number;
  beat: number;
  musicLevel: number;
  grid?: BeatGrid;
  bpm?: number;
  spectrum?: Float32Array;
  railEq?: RailEqId;
  performancePack?: PerformancePackId | null;
  playbackRate: number;
  notes: readonly SekaiNote[];
  heldLanes: readonly [boolean, boolean, boolean];
  noteSpeed: number; // 6.0 ~ 12.0 (default 9.5)
  feverActive: boolean;
  combo: number;
  isAP: boolean;
  isFC: boolean;
  themeColorHex: number;
  noteSkin: NoteSkinId;
  hitEffect: HitEffectId;
  beamShape: BeamShapeId;
  lifeRatio: number; // 0..1 (for low-life crimson tension vignette)
  stageNo: number; // 1–20 tour, 21–25 hardcore
  accentHex: number;
  secondaryHex: number;
  equippedDecors: readonly StageDecorId[];
  isLobby: boolean;
}

function hexToCss(hex: number): string {
  return '#' + hex.toString(16).padStart(6, '0');
}

/**
 * High-FPS 3D-Perspective Project SEKAI Homage Stage Renderer (Strict 9:16 Portrait, 3-Finger Lanes)
 */
export class SekaiStageRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private width = 390;
  private height = 844;
  private dpr = 1;
  private readonly bursts: HitBurst[] = [];
  private readonly sparks: SparkParticle[] = [];
  private readonly speakers = new TouringStack();
  private readonly deck = ConcertDeck.open();
  private preview?: PerformancePreview;
  readonly previewPerformance: PackPreview = (canvas, id, track, combo) => {
    if (!this.deck?.available) return false;
    this.preview ??= new PerformancePreview(this.deck);
    this.preview.select(canvas,id,track,combo);
    return true;
  };
  private readonly laneFlash = [0, 0, 0];
  private beatPulse = 0;
  private meter = 0;
  private stageFlash = 0;
  private stageFlashColor = '#fde047';
  private lastComboMilestone = 0;
  private prevFeverActive = false;
  private cachedBgNormal: CanvasGradient | null = null;
  private cachedBgFever: CanvasGradient | null = null;
  private cachedLaneGrads: [CanvasGradient | null, CanvasGradient | null, CanvasGradient | null] = [null, null, null];
  private readonly stage = new ConcertStage();
  private railNotes?: readonly SekaiNote[];
  private rails?: RailTimeline;
  private railRate = 0;
  private railSpeed = 0;
  private readonly spectrum = new Float32Array(8);
  private readonly beamShow = new BeamShow();
  private readonly celebration = new StageCelebration();
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly canvas:HTMLCanvasElement;
  constructor(canvas: HTMLCanvasElement) {
    this.canvas=canvas;
    // Present the complete stage with its HUD. An independent front buffer
    // can be absent when the browser composites a WebGL-backed canvas.
    const c = canvas.getContext('2d', { alpha: false });
    if (!c) throw new Error('2D Canvas not supported');
    this.ctx = c;
    this.resize();
  }

  resize(): void {
    const parent = this.canvas.parentElement;
    this.width = parent ? parent.clientWidth : window.innerWidth;
    this.height = parent ? parent.clientHeight : window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, document.documentElement.dataset.light ? 1 : 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Pre-cache background gradients so zero gradient allocations happen per frame
    const gNorm = this.ctx.createLinearGradient(0, 0, 0, this.height);
    gNorm.addColorStop(0, '#050712');
    gNorm.addColorStop(0.5, '#090c1e');
    gNorm.addColorStop(1, '#03040a');
    this.cachedBgNormal = gNorm;

    const gFev = this.ctx.createLinearGradient(0, 0, 0, this.height);
    gFev.addColorStop(0, '#050712');
    gFev.addColorStop(0.5, '#140c29');
    gFev.addColorStop(1, '#03040a');
    this.cachedBgFever = gFev;

    // Pre-cache glossy 3-lane floor reflection gradients (Cyan / Magenta / Warm Gold)
    const yStart = this.height * .27;
    const laneGlowStops: [string, string, string][] = [
      ['rgba(34, 211, 238, 0.02)', 'rgba(34, 211, 238, 0.11)', 'rgba(34, 211, 238, 0.25)'],
      ['rgba(236, 72, 153, 0.04)', 'rgba(219, 39, 119, 0.16)', 'rgba(236, 72, 153, 0.30)'],
      ['rgba(251, 191, 36, 0.02)', 'rgba(245, 158, 11, 0.11)', 'rgba(251, 191, 36, 0.25)'],
    ];
    for (let i = 0; i < 3; i++) {
      const lg = this.ctx.createLinearGradient(0, yStart, 0, this.height);
      lg.addColorStop(0, laneGlowStops[i][0]);
      lg.addColorStop(0.55, laneGlowStops[i][1]);
      lg.addColorStop(1, laneGlowStops[i][2]);
      this.cachedLaneGrads[i] = lg;
    }

    this.stage.resize(this.width, this.height, this.dpr);
  }

  triggerHit(lane: 0 | 1 | 2, grade: SekaiJudgeGrade, isCritical: boolean, isFlick: boolean, scoreDelta = 0): void {
    const color =
      grade === 'MISS' || grade === 'BAD'
        ? '#fb7185'
        : isCritical
          ? '#fde047'
          : isFlick
            ? '#f472b6'
            : grade === 'PERFECT'
              ? '#38bdf8'
              : grade === 'GREAT'
                ? '#c084fc'
                : '#34d399';
    const success = grade !== 'BAD' && grade !== 'MISS';
    this.beamShow.hit(lane, grade, scoreDelta);
    this.celebration.hit(grade, scoreDelta);
    this.laneFlash[lane] = success ? (grade === 'PERFECT' ? 1 : .64) : 0;
    if (success) this.beatPulse = Math.min(1, this.beatPulse + (grade === 'PERFECT' ? .94 : .48));
    // Audio can advance several notes between frames. Coalesce their
    // visual feedback only; the judged events and score remain untouched.
    const prev=this.bursts.findIndex(b=>b.lane===lane);
    const last=prev<0?undefined:this.bursts[prev];
    const points=scoreDelta>0?scoreDelta+(last && last.life===last.maxLife ? last.points : 0):0;
    if(prev>=0)this.bursts.splice(prev,1);
    this.bursts.push({
      lane,
      color,
      life: 0.34,
      maxLife: 0.34,
      isCritical,
      isFlick,
      points,
    });

    // Spawn side pyro sparks (only rendered if spark_fountains decor is equipped)
    if (success && (grade === 'PERFECT' || isCritical)) {
      const yBase = this.height * 0.81;
      for (const sx of [this.width * 0.08, this.width * 0.92]) {
        for (let k = 0; k < (isCritical ? 5 : 2); k++) {
          this.sparks.push({
            x: sx + (Math.random() - 0.5) * 12,
            y: yBase,
            vx: (sx < this.width * 0.5 ? 1 : -1) * (15 + Math.random() * 35),
            vy: -(160 + Math.random() * 140),
            life: 0.55 + Math.random() * 0.25,
            maxLife: 0.8,
            color: isCritical ? '#fde047' : '#f472b6',
          });
        }
      }
      if (this.sparks.length > 60) this.sparks.splice(0, this.sparks.length - 60);

    }
  }

  private projectDepth(depth:number) {
    return projectRail(this.width,this.height,this.stage.discCenter,this.stage.discRadius,depth);
  }

  private laneSpanAt(depth: number, lane: 0 | 1 | 2): { x0: number; x1: number; cx: number; y: number; scale: number } {
    const p = this.projectDepth(depth);
    const cxAll = this.width * 0.5;
    const laneW = (p.halfW * 2) / 3;
    const x0 = cxAll - p.halfW + lane * laneW;
    const x1 = x0 + laneW;
    return { x0, x1, cx: (x0 + x1) * 0.5, y: p.y, scale: p.scale };
  }

  renderFrame(dtSec: number, st: SekaiRenderState): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    if (st.isLobby) {
      this.spectrum.fill(0);
      this.railNotes = undefined;
      this.rails = undefined;
      this.beamShow.reset();
      this.celebration.reset();
      this.bursts.length = this.sparks.length = 0;
      this.laneFlash.fill(0);
      this.meter = this.beatPulse = this.stageFlash = this.lastComboMilestone = 0;
      this.prevFeverActive = false;
      this.preview?.paint(st,this.reduced.matches);
      ctx.fillStyle = this.cachedBgNormal || '#040814';
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const nowSec = this.reduced.matches ? 0 : st.songTimeSec;
    const barPhase = this.reduced.matches ? 0 : st.beat * Math.PI / 2;
    const scrollPhase = st.beat - Math.floor(st.beat);
    const pulse = this.reduced.matches ? 0 : Math.exp(-scrollPhase * 6);
    this.meter = this.reduced.matches ? .35 : Math.max(st.musicLevel, this.meter - dtSec * 3.4);
    // Keep time to read the note independent of the recording's playback rate.
    if (!this.rails || this.railNotes !== st.notes || this.railRate !== st.playbackRate || this.railSpeed !== st.noteSpeed) {
      this.railNotes = st.notes;
      this.railRate = st.playbackRate;
      this.railSpeed = st.noteSpeed;
      const bpm = st.bpm ?? 120;
      const ticks = st.grid && st.grid.length>1 ? st.grid : steadyGrid(bpm, (st.notes[st.notes.length-1]?.endTimeSec ?? 1)+5);
      this.rails = new RailTimeline(ticks,st.notes,st.stageNo,st.noteSpeed,st.playbackRate,bpm);
    }
    const timeline = this.rails;
    timeline.setTime(st.songTimeSec);
    const railEq = st.railEq ?? 'eq_neon';
    for (let i=0;i<8;i++) {
      const input = st.spectrum?.[i] ?? this.meter;
      this.spectrum[i] = Math.max(input, this.spectrum[i]-dtSec*3.6);
    }
    const nextLanes: [boolean, boolean, boolean] = [false, false, false];
    let nextTime = -1;
    for (const note of st.notes) {
      if (note.hit || note.missed || note.timeSec < st.songTimeSec - 0.155 * st.playbackRate) continue;
      if (nextTime < 0) nextTime = note.timeSec;
      if (Math.abs(note.timeSec - nextTime) >= 0.002) break;
      nextLanes[note.lane] = true;
    }

    this.beatPulse = Math.max(0, this.beatPulse - dtSec * 3.8);
    this.stageFlash = Math.max(0, this.stageFlash - dtSec * 1.45);
    for (let i = 0; i < 3; i++) {
      this.laneFlash[i] = Math.max(0, this.laneFlash[i] - dtSec * 5.2);
    }

    // Track OVERDRIVE 2X activation & Combo Milestones (50 / 100 / 200 / 300+) for dramatic stage flash!
    if (st.combo === 0) {
      this.lastComboMilestone = 0;
      this.prevFeverActive = false;
    } else {
      if (st.feverActive && !this.prevFeverActive) {
        this.stageFlash = 1.0;
        this.stageFlashColor = '#fde047';
      }
      this.prevFeverActive = st.feverActive;

      const milestone = Math.floor(st.combo / 50) * 50;
      if (milestone >= 50 && milestone > this.lastComboMilestone) {
        this.lastComboMilestone = milestone;
        this.stageFlash = 0.92;
        this.stageFlashColor = st.isAP ? '#fde047' : '#f472b6';
      }
    }

    // The physical stage and the optional player-owned decors share one audio timeline.
    const accentCss = hexToCss(st.themeColorHex || st.accentHex);
    const secCss = hexToCss(st.secondaryHex);
    ctx.fillStyle = (st.feverActive ? this.cachedBgFever : this.cachedBgNormal) || '#040814';
    ctx.fillRect(0, 0, w, h);

    const scenery = stageDecorFor(st.stageNo);
    const set = scenery && st.equippedDecors.includes(scenery.id) ? scenery.id : undefined;
    this.stage.draw(ctx, pulse, this.meter, this.beatPulse, st.feverActive, hexToCss(st.accentHex), secCss, st.stageNo > 20, set);

    // Optional Monetizable Stage Decors (only rendered if purchased & placed by the player!)
    const hasDecor = (id: StageDecorId) => st.equippedDecors.includes(id);

    // [Decor 1] 💡 Pro Truss-Mounted Club Moving-Head Spotlights
    if (hasDecor('club_spotlights')) {
      ctx.save();
      const angleL = -0.34 + Math.sin(barPhase * .5) * 0.34;
      const angleR = 0.34 - Math.sin(barPhase * .5 + 1.15) * 0.34;
      const drawMovingHead = (ox: number, ang: number, col: string) => {
        ctx.save();
        ctx.translate(ox, h*.17);
        // Fixture mounting yoke
        ctx.fillStyle = '#334155';
        ctx.fillRect(-7, -2, 14, 6);

        ctx.rotate(ang);
        // Volumetric dual-layer additive light cone (soft wide haze + hot crisp inner core)
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const beamH = h * .39;
        const outerGrad = ctx.createLinearGradient(0, 8, 0, beamH);
        outerGrad.addColorStop(0, col);
        outerGrad.addColorStop(0.55, col);
        outerGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = .072 + this.beatPulse * .075;
        ctx.fillStyle = outerGrad;
        ctx.beginPath();
        ctx.moveTo(-7, 8);
        ctx.lineTo(7, 8);
        ctx.lineTo(108, beamH);
        ctx.lineTo(-108, beamH);
        ctx.closePath();
        ctx.fill();

        const coreGrad = ctx.createLinearGradient(0, 8, 0, beamH * 0.78);
        coreGrad.addColorStop(0, '#ffffff');
        coreGrad.addColorStop(0.28, col);
        coreGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = .12 + this.beatPulse * .12;
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.moveTo(-3.5, 8);
        ctx.lineTo(3.5, 8);
        ctx.lineTo(34, beamH * 0.78);
        ctx.lineTo(-34, beamH * 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Moving-head cylindrical lamp housing + glowing glass lens
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(-6.5, 0, 13, 11, 3);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(0, 11, 5.2, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawMovingHead(w * 0.044, angleL, st.feverActive ? '#fde047' : accentCss);
      drawMovingHead(w * 0.956, angleR, secCss);
      ctx.restore();
    }

    if (hasDecor('laser_grid')) {
      ctx.save();
      ctx.globalCompositeOperation='screen';
      const warm=set==='golden_organ'||set==='sunset_sails';
      for(const side of [-1,1]) {
        const x=w*(.5+side*.395), y=this.stage.discCenter+h*.12;
        const tint=warm?'#ffcf88':side<0?'#72caff':'#ffa5d0';
        const line=ctx.createLinearGradient(0,y,0,h*.118);
        line.addColorStop(0,'#fffeec');line.addColorStop(.18,tint);
        line.addColorStop(1,tint+'00');
        ctx.strokeStyle=line;ctx.lineWidth=Math.max(.75,w/480);
        for(let i=0;i<5;i++) {
          const reach=.35-.08*i+.056*Math.cos(barPhase*.26+side);
          ctx.globalAlpha=.37+.36*pulse;
          ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(w*(.5+side*reach),h*.118);ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Recessed lamps follow the perspective of the audience balconies.
    if (hasDecor('side_equalizer')) {
      ctx.save(); ctx.globalCompositeOperation='screen';
      for(const side of [-1,1]){
        const color=set==='golden_organ' ? '#ffbf60' : side<0?'#44caff':'#ff8fba';
        const level=this.spectrum[side<0 ? 1 : 4];
        for(let i=0;i<22;i++){
          const d=i/21, x=w*(.5+side*(.165+.32*d));
          const y=this.stage.discCenter+h*(.068+.055*d);
          const power=Math.pow(Math.max(0,level+.21*pulse-.12*d),2);
          const rise=w*(.01+.08*d)*power*(.58+.42*Math.sin(i*1.15+barPhase*.46));
          const lamp=ctx.createLinearGradient(x,y,x,y-rise-1);
          lamp.addColorStop(0,'#fff');lamp.addColorStop(.25,color);
          lamp.addColorStop(1,color+'00');ctx.fillStyle=lamp;
          ctx.globalAlpha=.52+.34*d;ctx.fillRect(x,y-rise-1,1+d*2,rise+2);
        }
      }
      ctx.restore();
    }

    // [Decor 5] 🎆 Concert Pyro Spark Fountains
    if (hasDecor('spark_fountains')) {
      ctx.save();
      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const spk = this.sparks[i];
        spk.life -= dtSec;
        if (spk.life <= 0) {
          this.sparks.splice(i, 1);
          continue;
        }
        spk.vy += 320 * dtSec;
        spk.x += spk.vx * dtSec;
        spk.y += spk.vy * dtSec;
        ctx.globalAlpha = Math.max(0, spk.life / spk.maxLife);
        ctx.fillStyle = spk.color;
        ctx.beginPath();
        ctx.arc(spk.x, spk.y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (this.sparks.length > 0) {
      this.sparks.length = 0;
    }

    // [Decor 6] ✨ Hyperspace Warp Starfield
    if (hasDecor('star_warp')) {
      ctx.save();
      const ox = w * 0.5;
      const oy = this.stage.discCenter;
      ctx.strokeStyle = st.feverActive ? '#fde047' : '#bae6fd';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2 + 0.13;
        const prog = (nowSec * (0.9 + (i % 4) * 0.25) + i * 0.37) % 1;
        const r0 = 18 + prog * prog * w * 0.85;
        const r1 = r0 + 12 + prog * 28 + this.beatPulse * 14;
        ctx.globalAlpha = Math.sin(prog * Math.PI) * 0.55;
        ctx.beginPath();
        ctx.moveTo(ox + Math.cos(ang) * r0, oy + Math.sin(ang) * r0);
        ctx.lineTo(ox + Math.cos(ang) * r1, oy + Math.sin(ang) * r1);
        ctx.stroke();
      }
      ctx.restore();
    }

    // [Decor 7] 🪐 3D Holographic Orbit Rings behind Horizon
    if (hasDecor('floating_rings')) {
      ctx.save();
      ctx.translate(w * 0.5, this.stage.discCenter);
      for (let rIdx = 0; rIdx < 2; rIdx++) {
        ctx.save();
        ctx.rotate((rIdx===0?1:-1)*(.19+.12*Math.cos(nowSec*.7)));
        const rad=this.stage.discRadius*(rIdx===0?1.29:1.55)*(1+this.beatPulse*.05);
        ctx.strokeStyle = rIdx === 0 ? accentCss : secCss;
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, rad, rad * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // [Decor 8] 👥 Realistic Concert Crowd Silhouettes + Glowing Penlight Wave (실제 콘서트 관중 + 응원봉!)
    if (!this.deck?.available && hasDecor('crowd_glowsticks')) {
      ctx.save();
      const stickCols = ['#22d3ee', '#f472b6', '#fde047', '#34d399', '#a855f7'];
      for (let side = 0; side < 2; side++) {
        const rimCol = side === 0 ? 'rgba(56, 189, 248, 0.45)' : 'rgba(251, 191, 36, 0.45)';
        // 2 depth rows of cheering crowd fans behind the left & right guardrails
        for (let k = 0; k < 6; k++) {
          const t = k / 5;
          const bx = side === 0 ? 8 + t * (w * 0.13) : w - 8 - t * (w * 0.13);
          const baseY = h * (.998 - (k % 2) * .025 - t * .012);
          const phase = k * 0.95 + side * 1.7;
          const bounce = Math.abs(Math.sin(barPhase * 2 + phase * .25)) * (3.5 + this.beatPulse * 5.5);
          const py = baseY - bounce;
          const headR = 5.3 - (k % 2) * 1.1;

          // 1. Crowd fan silhouette (shoulders + head)
          ctx.fillStyle = k % 2 === 0 ? '#060916' : '#0b1024';
          ctx.beginPath();
          ctx.ellipse(bx, py + headR * 2.2, headR * 1.85, headR * 1.65, 0, Math.PI, Math.PI * 2);
          ctx.lineTo(bx + headR * 1.85, py + headR * 4.5);
          ctx.lineTo(bx - headR * 1.85, py + headR * 4.5);
          ctx.closePath();
          ctx.fill();

          // Stage-light shoulder rim highlight
          ctx.strokeStyle = rimCol;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.ellipse(bx, py + headR * 2.2, headR * 1.82, headR * 1.62, 0, Math.PI * 1.1, Math.PI * 1.9);
          ctx.stroke();

          // Head silhouette + rim glow arc
          ctx.fillStyle = k % 2 === 0 ? '#070b1a' : '#0d1329';
          ctx.beginPath();
          ctx.arc(bx, py, headR, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = rimCol;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(bx, py, headR, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();

          // 2. Raised cheering arm + glowing neon concert penlight
          const sway = Math.sin(barPhase + phase) * 0.44;
          const col = stickCols[(k + side * 2) % stickCols.length];
          const len = 14 + this.beatPulse * 7;
          const armX = bx + (side === 0 ? headR * 0.9 : -headR * 0.9);
          const armY = py + headR * 0.6;

          ctx.save();
          ctx.translate(armX, armY);
          ctx.rotate(sway);

          // Silhouette forearm
          ctx.strokeStyle = '#090e20';
          ctx.lineWidth = 3.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(0, 6);
          ctx.lineTo(0, -4);
          ctx.stroke();

          // Penlight handle grip
          ctx.fillStyle = '#334155';
          ctx.fillRect(-1.7, -7, 3.4, 6);

          // Additive penlight outer neon halo
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = col;
          ctx.lineWidth = 9.5;
          ctx.globalAlpha = 0.30 + this.beatPulse * 0.28;
          ctx.beginPath();
          ctx.moveTo(0, -7);
          ctx.lineTo(0, -7 - len);
          ctx.stroke();

          // Crisp colored glow tube
          ctx.lineWidth = 3.8;
          ctx.globalAlpha = 0.88;
          ctx.beginPath();
          ctx.moveTo(0, -7);
          ctx.lineTo(0, -7 - len);
          ctx.stroke();

          // White-hot inner filament core
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.globalAlpha = 0.94;
          ctx.beginPath();
          ctx.moveTo(0, -8);
          ctx.lineTo(0, -6 - len);
          ctx.stroke();

          ctx.restore();
        }
      }
      ctx.restore();
    }

    // Keep the milestone glow behind the notes. The central counter already shows the combo.
    if (!st.isLobby && !this.reduced.matches && this.stageFlash > .02) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fg = ctx.createRadialGradient(w * .5, h * .36, 12, w * .5, h * .36, w * .85);
      fg.addColorStop(0, this.stageFlashColor);
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = this.stageFlash * .13;
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    this.beamShow.step(st.combo, dtSec);
    if (!this.reduced.matches && !st.isLobby) {
      drawSideLights(ctx, w, h, this.beamShow.tier, this.beamShow.rig, hexToCss(st.accentHex), st.beat);
    }
    const drawn3D=this.deck?.draw(ctx,w,h,this.dpr,this.stage.discCenter+this.stage.discRadius,
      this.stage.backdrop,st,timeline,this.beatPulse,this.laneFlash,this.spectrum,set,this.reduced.matches,this.beamShow,this.stage.discRadius);
    const activePack=drawn3D && st.performancePack || '';
    if(this.canvas.dataset.performancePack!==activePack)this.canvas.dataset.performancePack=activePack;
    const backend=drawn3D?'webgl2':'canvas2d';
    if(this.canvas.dataset.stageRenderer!==backend)this.canvas.dataset.stageRenderer=backend;
    if(!drawn3D && hasDecor('woofer_speaker')) {
      this.speakers.draw(ctx,w,h,this.dpr,st.spectrum??this.spectrum,st.beat,dtSec,
        set==='golden_organ'||set==='sunset_sails',this.reduced.matches);
    }
    // Confine celebrations to the stage above the highway, behind the count and the grade.
    const show = this.celebration.step(st.combo, dtSec);
    if (show && !(drawn3D && st.hitEffect === 'stellar_wings')) {
      ctx.save();
      ctx.translate(w / 2, this.stage.discCenter-this.stage.discRadius*.29);
      ctx.scale(w / 360, Math.min(w / 325, h / 735));
      drawCelebration(ctx, st.hitEffect, show.level, show.progress, this.reduced.matches);
      ctx.restore();
    }

    // 2. 3D Perspective Glossy Reflective 3-Color Runway (Cyan / Magenta / Warm Gold)
    const pTop = this.projectDepth(1.0);
    const pJudge = this.projectDepth(0.0);
    const pBot = pJudge;
    const cx = w * 0.5;

    if (!drawn3D) {
      // Glossy dark wet-floor highway base
      ctx.beginPath();
      ctx.moveTo(cx - pTop.halfW, pTop.y);
      ctx.lineTo(cx + pTop.halfW, pTop.y);
      ctx.lineTo(cx + pBot.halfW, pBot.y);
      ctx.lineTo(cx - pBot.halfW, pBot.y);
      ctx.closePath();
      const glass=ctx.createLinearGradient(0,pTop.y,0,pJudge.y);
      glass.addColorStop(0,'#050714a8');
      glass.addColorStop(.095,'#0a0d21c2');
      glass.addColorStop(.29,'#04091cba');
      glass.addColorStop(.82,'#060c1bd6');
      glass.addColorStop(1,'#050916ea');
      ctx.fillStyle=glass;
      ctx.fill();
    }

    // Per-lane glossy neon floor reflection washes (Cyan | Magenta | Gold)
    const laneRgba: [string, string, string] = ['34, 211, 238', '236, 72, 153', '251, 191, 36'];
    const laneHex: [string, string, string] = ['#22d3ee', '#f472b6', '#fbbf24'];
    for (let lane = 0 as 0 | 1 | 2; lane < 3; lane = (lane + 1) as 0 | 1 | 2) {
      if (!drawn3D) {
        const topSpan = this.laneSpanAt(1.0, lane);
        const botSpan = this.laneSpanAt(0, lane);
        ctx.beginPath();
        ctx.moveTo(topSpan.x0, topSpan.y);
        ctx.lineTo(topSpan.x1, topSpan.y);
        ctx.lineTo(botSpan.x1, botSpan.y);
        ctx.lineTo(botSpan.x0, botSpan.y);
        ctx.closePath();
        if (this.cachedLaneGrads[lane]) {
          ctx.fillStyle = this.cachedLaneGrads[lane]!;
          ctx.fill();
        }
      }
      // Touch-reactive lane press glow + Iconic Skyward Neon Light Pillar (광고 스타일 눌렀을 때 빛기둥 효과!)
      const held = !st.isLobby && st.heldLanes[lane];
      const flash = this.laneFlash[lane];
      const energy = this.beamShow.energy(lane);
      const strength = Math.max(held ? .34 : 0, flash * .55, energy * .58);
      if (!activePack && strength > 0.01) {
        const rgb = laneRgba[lane];
        if (!drawn3D) {
          const pressGrad = ctx.createLinearGradient(0, pTop.y, 0, pBot.y);
          pressGrad.addColorStop(0, `rgba(${rgb}, 0)`);
          pressGrad.addColorStop(0.55, `rgba(${rgb}, ${(strength * 0.65).toFixed(3)})`);
          pressGrad.addColorStop(1, `rgba(${rgb}, ${strength.toFixed(3)})`);
          ctx.fillStyle = pressGrad;
          ctx.fill();
        }
        const jSpan = this.laneSpanAt(0, lane);
        drawPillar(ctx, st.beamShape, lane, jSpan, jSpan.x1 - jSpan.x0, h, rgb, strength,
          energy, this.beamShow.tier, nowSec, this.reduced.matches);
      }
    }

    // The press at the end of each stroke and the released box share a projection.
    const length = pJudge.y-pTop.y;
    const mouth = this.projectDepth(RELEASE_DEPTH);
    if (!drawn3D) drawRailEq(ctx,railEq,cx,pTop.y,pTop.halfW*2,mouth.y-pTop.y,this.spectrum,timeline.stroke,
      st.beat,this.reduced.matches,mouth.halfW*2,timeline.launch);
    if (!this.reduced.matches) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let lane=0;lane<3;lane++) {
        const energy=this.beamShow.energy(lane);
        if(energy<.02) continue;
        const tail=Math.min(1,energy+.21);
        const xAt=(d:number)=>pTop.halfW+(pJudge.halfW-pTop.halfW)*d;
        const glow=ctx.createLinearGradient(0,pTop.y+length*energy,0,pTop.y+length*tail+.01);
        glow.addColorStop(0,'#ffffff');
        glow.addColorStop(.23,laneHex[lane]);glow.addColorStop(1,laneHex[lane]+'00');
        ctx.lineWidth=Math.max(1, w*.006);ctx.strokeStyle=glow;
        ctx.globalAlpha=Math.min(.84,energy*2.7);
        for(const edge of [.06,.94]){
          const pos=(lane+edge)*2/3-1;
          ctx.beginPath();ctx.moveTo(cx+pos*xAt(energy),pTop.y+energy*length);
          ctx.lineTo(cx+pos*xAt(tail),pTop.y+tail*length);ctx.stroke();
        }
      }
      ctx.restore();
    }

    if (!drawn3D) {
      // 4 Glowing Neon Perspective Lane Rails (Cyan | Magenta | Magenta | Gold)
      const railColors = st.feverActive
        ? ['#fde047', '#f472b6', '#f472b6', '#fde047']
        : ['#22d3ee', '#f472b6', '#f472b6', '#fbbf24'];
      ctx.save();
      for (let i = 0; i <= 3; i++) {
        const ratio = i / 3;
        const xTop = cx - pTop.halfW + pTop.halfW * 2 * ratio;
        const xBot = cx - pBot.halfW + pBot.halfW * 2 * ratio;
        const col = railColors[i];

        // Outer additive neon bloom
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.17 + this.beatPulse * 0.14;
        ctx.lineWidth = i === 1 || i === 2 ? 3.8 : 6;
        ctx.beginPath();
        ctx.moveTo(xTop, pTop.y);
        ctx.lineTo(xBot, pBot.y);
        ctx.stroke();
        ctx.restore();

        // Crisp inner colored rail + white-hot core
        ctx.strokeStyle = col;
        ctx.lineWidth = i === 1 || i === 2 ? 1.35 : 2.25;
        ctx.beginPath();
        ctx.moveTo(xTop, pTop.y);
        ctx.lineTo(xBot, pBot.y);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(xTop, pTop.y);
        ctx.lineTo(xBot, pBot.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // One edge tick crosses the strike line on each measured pulse.
    for (let k = 1; k <= 6; k++) {
      const pg = this.projectDepth((k - scrollPhase) / 6);
      const behind = this.projectDepth((k - scrollPhase+.18) / 6);
      ctx.save();
      ctx.globalCompositeOperation='screen';ctx.globalAlpha=.19+.28*pg.scale;
      for(const side of [-1,1]) {
        ctx.beginPath();
        ctx.moveTo(cx+side*behind.halfW*1.035,behind.y);
        ctx.lineTo(cx+side*pg.halfW*1.035,pg.y);
        ctx.lineWidth=1+pg.scale*2;ctx.strokeStyle=side<0?'#74e7ff':'#ffca74';ctx.stroke();
      }
      ctx.restore();
      for (const side of [-1, 1]) {
        const x = cx + pg.halfW * side;
        ctx.strokeStyle = 'rgba(211,232,255,.48)';
        ctx.lineWidth = 2 * pg.scale;
        ctx.beginPath();
        ctx.moveTo(x + side * 4, pg.y);
        ctx.lineTo(x + side * (4 + 11 * pg.scale), pg.y);
        ctx.stroke();
      }
    }

    // 3. Color-Matched Glowing Judgment Line (Cyan / Magenta / Gold segments + crisp white core)
    ctx.save();
    for (let lane = 0 as 0 | 1 | 2; lane < 3; lane = (lane + 1) as 0 | 1 | 2) {
      const sp = this.laneSpanAt(0, lane);
      const cue = nextLanes[lane] && timeline.depth(nextTime) <= 1;
      const arrival = cue ? 1 - Math.max(0, timeline.depth(nextTime)) : 0;
      if(!drawn3D)this.stage.drawPad(ctx, sp.cx, sp.y, sp.x1 - sp.x0, laneRgba[lane], arrival,
        this.laneFlash[lane], st.heldLanes[lane]);
      if (!activePack && !this.reduced.matches) {
        drawEqImpact(ctx,railEq,sp.cx,sp.y,sp.x1-sp.x0,this.beamShow.energy(lane),lane);
      }
      if(drawn3D)continue;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(${laneRgba[lane]}, ${cue || st.heldLanes[lane] ? .38 + pulse * .14 : .16})`;
      ctx.fillRect(sp.x0, sp.y - 4, sp.x1 - sp.x0, 8);
      ctx.restore();
      ctx.fillStyle = laneHex[lane];
      ctx.fillRect(sp.x0, sp.y - 2.2, sp.x1 - sp.x0, 4.4);
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(cx - pJudge.halfW, pJudge.y - 1.1, pJudge.halfW * 2, 2.2);
    ctx.restore();

    // Keep the count and judgment on the stage screen, clear of the note path.
    const counting = st.songTimeSec < (st.notes[0]?.timeSec ?? 0) && st.beat >= 0;
    if (st.combo >= 2 || counting) {
      ctx.save();
      ctx.translate(cx, this.stage.discCenter-this.stage.discRadius*.14);
      const scale = Math.min(w / 420, h / 755, this.stage.discRadius/46, 1.25) * (1 + (this.reduced.matches ? 0 : this.beatPulse * .08));
      ctx.scale(scale, scale);
      ctx.textAlign = 'center';
      ctx.shadowColor = '#130519';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = st.isAP ? '#fff1a9' : st.isFC ? '#ffe0ed' : '#f4f8ff';
      ctx.font = '900 38px system-ui, sans-serif';
      ctx.fillText(String(counting ? 1 + Math.floor(st.beat) % 4 : st.combo), 0, 0, 61);
      ctx.fillStyle = '#fff';
      ctx.font = '800 10px system-ui, sans-serif';
      ctx.fillText(counting ? 'COUNT IN' : st.isAP ? 'AP COMBO' : st.isFC ? 'FC COMBO' : 'COMBO', 0, 15);
      ctx.restore();
    }

    // 5. Render Notes (Approach window based on Note Speed: 6.0 ~ 12.0)
    if (!drawn3D && !st.isLobby && st.notes.length > 0) {
      // Late heads stay on the key until the input window closes.
      const depthAt = (sec: number) => {
        const depth = timeline.depth(sec);
        return depth > 1 || depth < 0 ? depth : depth * RELEASE_DEPTH;
      };

      // Pass A: Emerald Translucent HOLD Ribbons
      for (const n of st.notes) {
        if (n.kind !== 'HOLD' || n.missed || n.holdCompleted) continue;
        const tStart = n.holding ? Math.max(n.timeSec, st.songTimeSec) : n.timeSec;
        const tEnd = n.endTimeSec;
        const dStart = depthAt(tStart);
        const dEnd = depthAt(tEnd);
        if (dEnd < -0.1 || dStart > 1.0) continue;

        const cStart = Math.max(-0.15, Math.min(1.0, dStart));
        const cEnd = Math.max(-0.08, Math.min(RELEASE_DEPTH, dEnd));
        const sA = this.laneSpanAt(cStart, n.lane);
        const sB = this.laneSpanAt(cEnd, n.lane);
        const padA = (sA.x1 - sA.x0) * 0.14;
        const padB = (sB.x1 - sB.x0) * 0.14;

        ctx.beginPath();
        ctx.moveTo(sB.x0 + padB, sB.y);
        ctx.lineTo(sB.x1 - padB, sB.y);
        ctx.lineTo(sA.x1 - padA, sA.y);
        ctx.lineTo(sA.x0 + padA, sA.y);
        ctx.closePath();
        ctx.fillStyle = n.holding ? 'rgba(52, 211, 153, 0.72)' : 'rgba(16, 185, 129, 0.45)';
        ctx.fill();
        ctx.strokeStyle = n.holding ? '#a7f3d0' : '#34d399';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Draw Hold end cap
        if (dEnd <= 1.0 && dEnd >= -0.06) {
          SekaiStageRenderer.drawNoteBar(ctx, sB.x0, sB.x1, sB.y, sB.scale, '#34d399', '#d1fae5', false, st.noteSkin, nowSec);
        }
      }

      // Pass B: Zero-allocation Simultaneous 2-3 Finger Chord White Connector Bars
      // (notes are sorted by timeSec, so chord notes are adjacent!)
      for (let i = 0; i < st.notes.length - 1; i++) {
        const a = st.notes[i];
        if (a.hit || a.missed || a.chordCount < 2) continue;
        const d = depthAt(a.timeSec);
        if (d < -0.15) continue;
        if (d > 1.0) break;

        let minLane = a.lane;
        let maxLane = a.lane;
        let j = i + 1;
        while (j < st.notes.length && Math.abs(st.notes[j].timeSec - a.timeSec) < 0.002) {
          const b = st.notes[j];
          if (!b.hit && !b.missed) {
            if (b.lane < minLane) minLane = b.lane;
            if (b.lane > maxLane) maxLane = b.lane;
          }
          j++;
        }
        if (maxLane > minLane) {
          const sL = this.laneSpanAt(d, minLane);
          const sR = this.laneSpanAt(d, maxLane);
          ctx.beginPath();
          ctx.moveTo(sL.cx, sL.y);
          ctx.lineTo(sR.cx, sR.y);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
          ctx.lineWidth = Math.max(2, 3.5 * sL.scale);
          ctx.stroke();
        }
        i = j - 1;
      }

      // Give the next pending note or chord a high-contrast outline without changing its timing.
      // Pass C: Individual 3D Frosted-Glass Glowing Acrylic Notes (Lane-Matched Cyan / Magenta / Gold!)
      const laneNoteColors: [string, string][] = [
        ['#22d3ee', '#cffafe'], // Lane 0 (Left): Electric Cyan
        ['#f472b6', '#fce7f3'], // Lane 1 (Center): Hot Pink / Magenta
        ['#fbbf24', '#fef3c7'], // Lane 2 (Right): Warm Amber Gold
      ];
      for (const n of st.notes) {
        if (n.hit || n.missed) continue;
        const d = depthAt(n.timeSec);
        if (d < -0.15) continue;
        if (d > 1.0) break;
        const sp = this.laneSpanAt(d, n.lane);
        const isNext = Math.abs(n.timeSec - nextTime) < 0.002;
        if (n.kind === 'CRITICAL') {
          SekaiStageRenderer.drawNoteBar(ctx, sp.x0, sp.x1, sp.y, sp.scale, '#fde047', '#ffffff', false, st.noteSkin, nowSec, isNext);
        } else if (n.kind === 'FLICK') {
          SekaiStageRenderer.drawNoteBar(ctx, sp.x0, sp.x1, sp.y, sp.scale, '#fb7185', '#ffe4e6', true, st.noteSkin, nowSec, isNext);
        } else if (n.kind === 'HOLD') {
          SekaiStageRenderer.drawNoteBar(ctx, sp.x0, sp.x1, sp.y, sp.scale, '#10b981', '#d1fae5', false, st.noteSkin, nowSec, isNext);
        } else {
          const [mCol, cCol] = laneNoteColors[n.lane];
          SekaiStageRenderer.drawNoteBar(ctx, sp.x0, sp.x1, sp.y, sp.scale, mCol, cCol, false, st.noteSkin, nowSec, isNext);
        }
      }
    }

    // 6. Hit effects at the actual contact point. A shield or miss gets only the simple ring.
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life -= dtSec;
      if (b.life <= 0) {
        this.bursts.splice(i, 1);
        continue;
      }
      const p = 1 - b.life / b.maxLife;
      const alpha = b.life / b.maxLife;
      const sp = this.laneSpanAt(0, b.lane);
      const r = 18 + p * (b.isCritical ? 46 : 34);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.92;

      const effect = b.points && !this.reduced.matches ? st.hitEffect : 'neon_ring';
      if (effect === 'stellar_wings') {
        drawWingHit(ctx, sp.cx, sp.y, sp.x1 - sp.x0, p);
      } else if (effect === 'diamond_shard') {
        // 💎 8-way faceted diamond crystal shard burst
        ctx.strokeStyle = b.color;
        ctx.lineWidth = b.isCritical ? 3.5 : 2.5;
        ctx.beginPath();
        ctx.ellipse(sp.cx, sp.y, r * 0.9, r * 0.4, 0, 0, Math.PI * 2);
        ctx.stroke();
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2 + 0.35;
          const dist = 10 + p * 44;
          const sx = sp.cx + Math.cos(ang) * dist;
          const sy = sp.y + Math.sin(ang) * dist * 0.55 - p * 12;
          const sz = Math.max(2, 6.5 * alpha);
          ctx.fillStyle = k % 2 === 0 ? '#ffffff' : b.color;
          ctx.beginPath();
          ctx.moveTo(sx, sy - sz);
          ctx.lineTo(sx + sz * 0.65, sy);
          ctx.lineTo(sx, sy + sz);
          ctx.lineTo(sx - sz * 0.65, sy);
          ctx.closePath();
          ctx.fill();
        }
      } else if (effect === 'gold_fireworks') {
        // 🔥 Concert gold fireworks sparks + twin golden shockwave
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.ellipse(sp.cx, sp.y, r * 1.1, r * 0.48, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(sp.cx, sp.y, r * 0.72, r * 0.32, 0, 0, Math.PI * 2);
        ctx.stroke();
        for (let k = 0; k < 10; k++) {
          const ang = -Math.PI + (k / 9) * Math.PI;
          const dist = 12 + p * 54;
          const sx = sp.cx + Math.cos(ang) * dist;
          const sy = sp.y + Math.sin(ang) * dist * 0.85 + p * p * 18;
          ctx.fillStyle = k % 2 === 0 ? '#fef08a' : '#fb923c';
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(1.5, 3.6 * alpha), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (effect === 'holo_shockwave') {
        // 🌈 Prismatic hologram double-ring + 4-point star cross lens-flare
        const hue = Math.round((nowSec * 220 + b.lane * 110 + p * 140) % 360);
        const holoCol = `hsl(${hue}, 96%, 66%)`;
        const holoCol2 = `hsl(${(hue + 95) % 360}, 96%, 68%)`;
        ctx.strokeStyle = holoCol;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(sp.cx, sp.y, r * 1.15, r * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = holoCol2;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(sp.cx, sp.y, r * 0.68, r * 0.3, 0, 0, Math.PI * 2);
        ctx.stroke();
        // 4-point star flare
        const flareW = (28 + p * 26) * alpha;
        const flareH = (16 + p * 16) * alpha;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(sp.cx - flareW, sp.y);
        ctx.lineTo(sp.cx, sp.y - 2.6);
        ctx.lineTo(sp.cx + flareW, sp.y);
        ctx.lineTo(sp.cx, sp.y + 2.6);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(sp.cx, sp.y - flareH);
        ctx.lineTo(sp.cx + 2.4, sp.y);
        ctx.lineTo(sp.cx, sp.y + flareH);
        ctx.lineTo(sp.cx - 2.4, sp.y);
        ctx.closePath();
        ctx.fill();
      } else {
        // Default crisp neon ring
        ctx.beginPath();
        ctx.ellipse(sp.cx, sp.y, r, r * 0.45, 0, 0, Math.PI * 2);
        ctx.strokeStyle = b.color;
        ctx.lineWidth = b.isCritical ? 4 : 3;
        ctx.stroke();
      }

      if (b.points) {
        this.stage.drawImpact(ctx, sp.cx, sp.y, (sp.x1 - sp.x0) * .48, p, b.color, b.isCritical);
      }
      // Keep the score on the key, outside the path of incoming notes.
      ctx.globalCompositeOperation = 'source-over';
      if (b.points) {
        ctx.textAlign = 'center';
        ctx.font = `900 ${b.isCritical ? 15 : 13}px -apple-system, BlinkMacSystemFont, sans-serif`;
        const text='+'+b.points;
        const y=sp.y+Math.min(h*.037,w*.076)-p*5;
        ctx.fillStyle = b.isCritical ? '#fff2b3' : '#eaffff';
        ctx.fillText(text,sp.cx,y);
      }
      ctx.restore();
    }

    // 8. Low-Life Crimson Heartbeat Tension Vignette (LIFE <= 35% -> high adrenaline!)
    if (!st.isLobby && st.lifeRatio <= 0.35 && st.lifeRatio > 0) {
      const danger = (0.35 - st.lifeRatio) / 0.35; // 0..1
      const pulse = 0.55 + 0.45 * Math.sin(nowSec * 9.5);
      ctx.save();
      const vg = ctx.createRadialGradient(cx, h * 0.52, w * 0.28, cx, h * 0.52, h * 0.65);
      vg.addColorStop(0, 'rgba(225, 29, 72, 0)');
      vg.addColorStop(0.75, `rgba(225, 29, 72, ${(0.18 * danger * pulse).toFixed(3)})`);
      vg.addColorStop(1, `rgba(244, 63, 94, ${(0.48 * danger * pulse).toFixed(3)})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  static drawNoteBar(
    ctx: CanvasRenderingContext2D,
    x0: number,
    x1: number,
    y: number,
    scale: number,
    mainColor: string,
    coreColor: string,
    isFlick: boolean,
    noteSkin: NoteSkinId,
    nowSec: number,
    isNext = false
  ): void {
    const pad = (x1 - x0) * 0.11;
    const nx = x0 + pad;
    const nw = Math.max(12, x1 - x0 - pad * 2);
    const nh = Math.max(5, 20 * scale);
    const ny = y - nh * 0.5;
    const radius = Math.max(1.5, 6 * scale);
    const slabDepth = Math.max(1.2, 5.5 * scale);

    let fillCol = mainColor;
    if (noteSkin === 'holo_rainbow' && !isFlick && mainColor !== '#fde047') {
      const hue = Math.round((nowSec * 140 + y * 0.4) % 360);
      fillCol = `hsl(${hue}, 92%, 64%)`;
    }

    const cxNote = nx + nw * 0.5;
    if (noteSkin === 'cyber_blade') {
      // ⚔️ Sharp double-edged hexagonal plasma blade with 3D underside
      const tip = Math.min(13 * scale, nw * 0.2);
      const bladePath = (yOff: number) => {
        ctx.beginPath();
        ctx.moveTo(nx + tip, ny + yOff);
        ctx.lineTo(nx + nw - tip, ny + yOff);
        ctx.lineTo(nx + nw, y + yOff);
        ctx.lineTo(nx + nw - tip, ny + nh + yOff);
        ctx.lineTo(nx + tip, ny + nh + yOff);
        ctx.lineTo(nx, y + yOff);
        ctx.closePath();
      };
      ctx.save();
      ctx.fillStyle = fillCol;
      ctx.globalAlpha = 0.9;
      bladePath(slabDepth);
      ctx.fill();
      ctx.globalAlpha = 0.85;
      bladePath(0);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.2, (isNext ? 2.6 : 1.9) * scale);
      ctx.stroke();
      // Razor plasma center energy core
      ctx.fillStyle = coreColor;
      ctx.beginPath();
      ctx.moveTo(nx + tip * 1.15, y);
      ctx.lineTo(cxNote, ny + nh * 0.28);
      ctx.lineTo(nx + nw - tip * 1.15, y);
      ctx.lineTo(cxNote, ny + nh * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (noteSkin === 'crystal_glass') {
      // 💎 Faceted 3D Octagonal Diamond Prism Bar with crystal refraction lines
      const cut = Math.min(9 * scale, nh * 0.44);
      const octPath = (yOff: number) => {
        ctx.beginPath();
        ctx.moveTo(nx + cut, ny + yOff);
        ctx.lineTo(nx + nw - cut, ny + yOff);
        ctx.lineTo(nx + nw, ny + cut + yOff);
        ctx.lineTo(nx + nw, ny + nh - cut + yOff);
        ctx.lineTo(nx + nw - cut, ny + nh + yOff);
        ctx.lineTo(nx + cut, ny + nh + yOff);
        ctx.lineTo(nx, ny + nh - cut + yOff);
        ctx.lineTo(nx, ny + cut + yOff);
        ctx.closePath();
      };
      ctx.save();
      ctx.fillStyle = fillCol;
      ctx.globalAlpha = 0.85;
      octPath(slabDepth);
      ctx.fill();
      ctx.globalAlpha = 0.56;
      octPath(0);
      ctx.fill();
      // Internal diamond facet sheen
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(nx + cut, ny);
      ctx.lineTo(nx + nw * 0.45, ny);
      ctx.lineTo(nx + nw * 0.32, ny + nh);
      ctx.lineTo(nx + cut, ny + nh);
      ctx.closePath();
      ctx.fill();
      // Crystal outline
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.3, (isNext ? 2.6 : 2.0) * scale);
      octPath(0);
      ctx.stroke();
      ctx.restore();
    } else if (noteSkin === 'neon_capsule') {
      // 💊 Ultra-Glossy 3D Neon Glass Tube Capsule (full semicircular ends)
      const capR = nh * 0.5;
      ctx.save();
      ctx.fillStyle = fillCol;
      ctx.globalAlpha = 0.92;
      ctx.beginPath();
      ctx.roundRect(nx, ny + slabDepth, nw, nh, capR);
      ctx.fill();
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.roundRect(nx, ny, nw, nh, capR);
      ctx.fill();
      // Curved glossy white tube filament along top
      ctx.globalAlpha = 0.88;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(nx + capR * 0.7, ny + nh * 0.16, Math.max(4, nw - capR * 1.4), Math.max(2, nh * 0.28), capR * 0.4);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = Math.max(1.4, (isNext ? 2.8 : 2.1) * scale);
      ctx.beginPath();
      ctx.roundRect(nx, ny, nw, nh, capR);
      ctx.stroke();
      ctx.restore();
    } else if (noteSkin === 'chevron_wing') {
      // 🦅 Forward-Swept Supersonic V-Wing Chevron Neon Bar
      const sweep = Math.min(11 * scale, nh * 0.58);
      const wingPath = (yOff: number) => {
        ctx.beginPath();
        ctx.moveTo(nx, ny + yOff);
        ctx.lineTo(cxNote, ny + sweep * 0.55 + yOff);
        ctx.lineTo(nx + nw, ny + yOff);
        ctx.lineTo(nx + nw - sweep * 0.4, ny + nh * 0.72 + yOff);
        ctx.lineTo(cxNote, ny + nh + sweep * 0.45 + yOff);
        ctx.lineTo(nx + sweep * 0.4, ny + nh * 0.72 + yOff);
        ctx.closePath();
      };
      ctx.save();
      ctx.fillStyle = fillCol;
      ctx.globalAlpha = 0.9;
      wingPath(slabDepth);
      ctx.fill();
      ctx.globalAlpha = 0.74;
      wingPath(0);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.3, (isNext ? 2.6 : 2.0) * scale);
      wingPath(0);
      ctx.stroke();
      ctx.restore();
    } else if (noteSkin === 'star_jewel') {
      // ⭐ Royal Notched Crown Bar with Glowing 4-Point Center Star Jewel
      ctx.save();
      ctx.fillStyle = fillCol;
      ctx.globalAlpha = 0.92;
      ctx.beginPath();
      ctx.roundRect(nx, ny + slabDepth, nw, nh, radius);
      ctx.fill();
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.roundRect(nx, ny, nw, nh, radius);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = Math.max(1.4, (isNext ? 2.8 : 2.1) * scale);
      ctx.beginPath();
      ctx.roundRect(nx, ny, nw, nh, radius);
      ctx.stroke();
      // Center 4-point glowing star jewel
      const sr = Math.max(5, nh * 0.58);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(cxNote, y - sr);
      ctx.lineTo(cxNote + sr * 0.34, y - sr * 0.34);
      ctx.lineTo(cxNote + sr, y);
      ctx.lineTo(cxNote + sr * 0.34, y + sr * 0.34);
      ctx.lineTo(cxNote, y + sr);
      ctx.lineTo(cxNote - sr * 0.34, y + sr * 0.34);
      ctx.lineTo(cxNote - sr, y);
      ctx.lineTo(cxNote - sr * 0.34, y - sr * 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      // 🧊 3D Frosted-Glass Acrylic Slab (classic_neon) / 🌈 Hologram Ribbon with Floating Side Wings (holo_rainbow)
      ctx.save();

      // 3D extruded luminous front edge
      ctx.fillStyle = fillCol;
      ctx.globalAlpha = 0.92;
      ctx.beginPath();
      ctx.roundRect(nx, ny + slabDepth, nw, nh, radius);
      ctx.fill();

      // Frosted translucent top glass face
      ctx.globalAlpha = 0.62;
      ctx.fillStyle = fillCol;
      ctx.beginPath();
      ctx.roundRect(nx, ny, nw, nh, radius);
      ctx.fill();

      // Inner bright translucent glass highlight sheen
      ctx.globalAlpha = 0.44;
      ctx.fillStyle = coreColor;
      ctx.beginPath();
      ctx.roundRect(nx + 2.5, ny + 2, nw - 5, Math.max(3, nh * 0.46), Math.max(2, radius * 0.65));
      ctx.fill();

      // Outer glowing neon rim + crisp white-hot edge highlight
      ctx.globalAlpha = 1;
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = Math.max(1.4, (isNext ? 2.8 : 2.1) * scale);
      ctx.beginPath();
      ctx.roundRect(nx, ny, nw, nh, radius);
      ctx.stroke();

      // Luminous front bottom rim line
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = isNext ? 0.95 : 0.72;
      ctx.lineWidth = Math.max(0.9, 1.35 * scale);
      ctx.beginPath();
      ctx.moveTo(nx + radius, ny + nh + slabDepth - 0.8);
      ctx.lineTo(nx + nw - radius, ny + nh + slabDepth - 0.8);
      ctx.stroke();

      // Hologram Rainbow exclusive floating orbital side wing-fins!
      if (noteSkin === 'holo_rainbow') {
        const finW = Math.max(3, 6 * scale);
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.92;
        ctx.fillRect(nx - finW - 2, y - nh * 0.25, finW, nh * 0.5);
        ctx.fillRect(nx + nw + 2, y - nh * 0.25, finW, nh * 0.5);
      }

      ctx.restore();
    }

    // Floating crisp upward Flick Chevron Arrow (Project SEKAI signature!)
    if (isFlick) {
      const cx = (x0 + x1) * 0.5;
      const aw = Math.max(5, 16 * scale);
      const ah = Math.max(4, 13 * scale);
      const ay = ny - 5 * scale;
      ctx.beginPath();
      ctx.moveTo(cx - aw, ay);
      ctx.lineTo(cx, ay - ah);
      ctx.lineTo(cx + aw, ay);
      ctx.lineTo(cx, ay - ah * 0.45);
      ctx.closePath();
      ctx.fillStyle = '#fff1f2';
      ctx.fill();
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
}
