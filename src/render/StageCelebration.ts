import type { HitEffectId } from '../config/gameConfig';
import type { SekaiJudgeGrade } from '../gameplay/SekaiChart';

type Pen = CanvasRenderingContext2D;
type Level = 0 | 1 | 2 | 3;
const TAU = Math.PI * 2;

/** Visual state only. A chord can cross a milestone between two frames. */
export class StageCelebration {
  private mark = 0;
  private level: Level = 0;
  private age = Infinity;

  reset(): void {
    this.mark = 0;
    this.age = Infinity;
    this.level = 0;
  }

  hit(grade: SekaiJudgeGrade, points: number): void {
    if (grade !== 'PERFECT' || points <= 0) return;
    // Keep one bounded show in the sky even during a fast stream or a 3-finger chord.
    if (this.age < (this.level ? 1.35 : .24)) return;
    this.level = 0;
    this.age = 0;
  }

  step(combo: number, dt: number): { level: Level; progress: number } | null {
    const mark = combo < 5 ? 0 : combo < 10 ? 5 : Math.floor(combo / 10) * 10;
    if (mark < this.mark) this.reset();
    if (mark > this.mark) {
      this.mark = mark;
      this.level = mark >= 20 ? 3 : mark >= 10 ? 2 : 1;
      this.age = 0;
    }
    this.age += dt;
    const progress = this.age / (this.level ? 1.35 : .5);
    return progress < 1 ? { level: this.level, progress } : null;
  }
}

const paints: Record<HitEffectId, string> = {
  neon_ring: '#63e8ff', diamond_shard: '#46c8ff', gold_fireworks: '#ffad32',
  holo_shockwave: '#c28aff', stellar_wings: '#ff7da4',
};

function glint(c: Pen, x: number, y: number, size: number, tint: string): void {
  c.fillStyle = tint;
  c.beginPath();
  c.moveTo(x - size, y);
  c.lineTo(x - size * .14, y - size * .14);
  c.lineTo(x, y - size * 1.32);
  c.lineTo(x + size * .14, y - size * .14);
  c.lineTo(x + size, y);
  c.lineTo(x + size * .14, y + size * .14);
  c.lineTo(x, y + size * 1.32);
  c.lineTo(x - size * .14, y + size * .14);
  c.fill();
}

/** Each plume opens from its root. The finer coverts follow the long outer feathers. */
function wing(c: Pen, p: number, level: Level): void {
  const spread = 1 - (1 - Math.min(1, p * 2.65)) ** 3;
  const paint = c.createLinearGradient(35, 10, 156, -20);
  paint.addColorStop(0, '#ffa23f');
  paint.addColorStop(.27, '#fff8b3');
  paint.addColorStop(.57, '#ff9a76');
  paint.addColorStop(.82, '#ff517f');
  paint.addColorStop(1, '#ffb4ef');
  c.save();
  c.translate(35, 7);
  c.scale((.42 + .58 * spread) * (.72 + level * .093), .66 + spread * .34);
  c.rotate((1 - spread) * .48 - .055 * Math.sin(p * TAU));
  for (let row = 0; row < 2; row++) {
    const n = row ? 6 : 9;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const x = (131 - 70 * f ** 1.9) * (row ? .62 : 1);
      const y = (-66 + f * 108) * (row ? .7 : 1) + 2 * Math.sin(p * 7 - f * 4);
      const bend = -24 + f * 31;
      c.fillStyle = row ? '#fff5c9' : paint;
      c.strokeStyle = row ? '#ff9f77' : '#fff9dc';
      c.lineWidth = row ? .66 : 1.08;
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(x * .39, bend - 25, x * .69, y + 13, x, y);
      c.bezierCurveTo(x * .74, y + 20, x * .34, bend + 6, 0, 0);
      c.fill();
      c.stroke();
      c.strokeStyle = row ? '#ffbc75' : '#fff5cd';
      c.beginPath();
      c.moveTo(5, 1);
      c.quadraticCurveTo(x * .53, bend, x * .94, y + 4);
      c.stroke();
    }
  }
  c.restore();
  glint(c, 40, 6, 12, '#fff');
}

function fireworks(c: Pen, p: number, level: Level, side: number): void {
  for (let burst = 0; burst < 1 + Math.min(2, level); burst++) {
    const t = (p - burst * .115 - (side === 1 ? .034 : 0)) * 1.42;
    if (t < 0 || t >= 1.25) continue;
    const x = [110, 54, 149][burst], y = [-20, 16, 30][burst];
    const rays = burst ? 18 : 32;
    const extent = (burst ? 26 : 43) * (.78 + level * .12);
    c.save();
    c.translate(x, y);
    c.globalAlpha *= Math.min(1, (1.25 - t) * 1.8);
    // Drag shortens the streaks as the embers fall.
    const distance = (s: number) => extent * (1 - Math.exp(-s * 4.2));
    const prev = Math.max(0, t - .19);
    for (let i = 0; i < rays; i++) {
      const a = i * TAU / rays + .17 * side;
      const strength = .7 + .3 * Math.cos(i * 17) ** 2;
      const vx = Math.cos(a) * strength, vy = Math.sin(a) * strength;
      const dx = vx * distance(t), dy = vy * distance(t) + 24 * t * t;
      c.strokeStyle = i % 2 ? '#ff9e29' : '#fff3a0';
      c.lineWidth = 1.8 - .96 * t;
      c.beginPath();
      c.moveTo(vx * distance(prev), vy * distance(prev) + 24 * prev * prev);
      c.quadraticCurveTo(dx, dy - 5 * t, dx, dy);
      c.stroke();
      glint(c, dx, dy, (i % 5 ? 1.8 : 4.6) * (1.25 - t), '#fffadb');
    }
    glint(c, 0, 0, Math.max(0, 16 - 23 * t), '#fff');
    c.restore();
  }
}

function crystals(c: Pen, p: number, level: Level): void {
  const facets = 6 + 2 * level;
  const open = 1 - Math.exp(-8 * p);
  for (let i = 0; i < facets; i++) {
    const a = i * 2.4;
    const x = 48 + (i * 57 % 113) * open;
    const y = 44 * Math.sin(a) * open + p * p * 20 - 10;
    c.save();
    c.translate(x, y);
    c.rotate(.4 * a + 1.6 * p);
    const size = (i % 3 === 0 ? 17 : 9) * (.55 + open * .55);
    c.scale(size * (.4 + .27 * Math.sin(a + p * 6)), size);
    for (const dir of [-1, 1]) {
      c.fillStyle = dir > 0 ? '#c8faff' : i % 2 ? '#52bdff' : '#9582ff';
      c.beginPath();
      c.moveTo(0, -1.4);
      c.lineTo(dir, 0);
      c.lineTo(0, 1);
      c.fill();
    }
    c.restore();
    if (i % 3 === 1) glint(c, x, y - 7, 7, '#fff');
  }
}

function orbits(c: Pen, p: number, level: Level): void {
  const open = .65 + .35 * Math.sin(Math.min(.5, p * 1.7) * Math.PI);
  c.save();
  c.translate(102, 0);
  c.scale(open, open);
  for (let i = 0; i < 2 + level; i++) {
    c.rotate(.67);
    const radius = 57 - i * 2;
    const phase = -p * 5.6 + 1.8 * i;
    c.strokeStyle = `hsl(${Math.round(198 + i * 39 + p * 130)},100%,72%)`;
    c.lineWidth = 1.6;
    c.beginPath();
    c.ellipse(0, 0, radius, 19, 0, phase, phase + 5.6);
    c.stroke();
    glint(c, radius * Math.cos(phase), 19 * Math.sin(phase), 9, '#fff');
  }
  c.restore();
}

/** Shared between the shop and live play. The caller centres a 360 × 146 area on the LED display. */
export function drawCelebration(c: Pen, id: HitEffectId, level: Level, progress: number, reduced: boolean): void {
  const p = reduced ? .36 : progress;
  const alpha = Math.min(1, Math.max(0, 1 - progress) * 3.8) * (level ? 1 : .72);
  c.save();
  c.beginPath();
  c.rect(-180, -73, 360, 146);
  c.clip();
  const color = paints[id] ?? paints.neon_ring;
  const light = c.createRadialGradient(105, 0, 2, 105, 0, 70);
  light.addColorStop(0, color);
  light.addColorStop(1, color + '00');
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = alpha * (reduced ? .16 : .34);
    c.fillStyle = light;
    c.fillRect(30, -72, 150, 144);
    c.globalAlpha = alpha;
    c.lineCap = 'round';
    if (id === 'gold_fireworks') fireworks(c, p, level, side);
    else if (id === 'holo_shockwave') orbits(c, p, level);
    else if (id === 'stellar_wings' || id === 'diamond_shard') {
      c.globalCompositeOperation = 'source-over';
      if (id === 'stellar_wings') wing(c, p, level);
      else crystals(c, p, level);
    } else {
      c.strokeStyle = color;
      c.lineWidth = 1.5;
      for (let i = 0; i <= level; i++) {
        c.beginPath();
        c.arc(0, 0, 46 + 46 * p + i * 8, -.44, .44);
        c.stroke();
      }
    }
    if (level > 0) {
      c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6 + 4 * level; i++) {
        const t = (i * .37 + p) % 1;
        const x = 48 + (i * 59) % 126;
        const y = 62 - 118 * t;
        glint(c, x, y, Math.sin(t * Math.PI) * (i % 3 === 0 ? 5.5 : 2.5), i % 2 ? '#fff' : color);
      }
    }
    c.restore();
  }
  c.restore();
}

/** The centre of the struck key remains stationary while a feather fan lifts away from it. */
export function drawWingHit(c: Pen, x: number, y: number, width: number, p: number): void {
  const radius = width * (.14 + p * .29);
  c.save();
  c.translate(x, y);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    for (let i = 0; i < 4; i++) {
      c.fillStyle = i % 2 ? '#ffeaa0' : '#ff719b';
      c.beginPath();
      c.moveTo(2, 0);
      c.quadraticCurveTo(radius * .5, -radius * .56, radius * (1.45 - .2 * i), -radius * (.94 - .29 * i));
      c.quadraticCurveTo(radius * .5, radius * .1, 2, 1);
      c.fill();
    }
    c.restore();
  }
  glint(c, 0, 0, width * .15, '#fff');
  c.restore();
}
