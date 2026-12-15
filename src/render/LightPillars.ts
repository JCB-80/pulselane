import type { BeamShapeId } from '../config/gameConfig';
import type { SekaiJudgeGrade } from '../gameplay/SekaiChart';

type Pen = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
export const BEAM_STEPS = [1, 5, 10, 20, 50, 100] as const;
export function beamTier(combo: number): number {
  let tier = 0;
  while (tier + 1 < BEAM_STEPS.length && combo >= BEAM_STEPS[tier + 1]) tier++;
  return tier;
}

/** Fixed state for three keys and one pair of light towers. No callbacks into scoring. */
export class BeamShow {
  private power = [0, 0, 0];
  private mark = 0;
  tier = 0;
  rig = 0;

  reset(): void {
    this.power.fill(0);
    this.mark = this.tier = this.rig = 0;
  }

  hit(lane: number, grade: SekaiJudgeGrade, points: number): void {
    if (points > 0 && grade === 'PERFECT') this.power[lane] = 1;
    else if (points > 0 && grade === 'GREAT' && this.tier > 0) this.power[lane] = .69;
    else this.power[lane] = 0;
  }

  step(combo: number, dt: number): void {
    if (combo === 0) {
      this.reset();
      return;
    }
    const level = beamTier(combo);
    const next = Math.floor(combo / 10);
    if (level < this.tier) this.rig = 0;
    if (level >= 3 && next > this.mark) this.rig = 1;
    this.mark = next;
    this.tier = level;
    this.rig = Math.max(0, this.rig - dt / .84);
    for (let i = 0; i < 3; i++) this.power[i] = Math.max(0, this.power[i] - dt / .35);
  }

  energy(lane: number): number { return this.power[lane]; }
}

function sparkle(c: Pen, x: number, y: number, r: number): void {
  c.beginPath();
  c.moveTo(x, y - 1.6*r);
  c.lineTo(x + r*.18, y - r*.16);
  c.lineTo(x + r, y);
  c.lineTo(x + r*.18, y + r*.16);
  c.lineTo(x, y + 1.6*r);
  c.lineTo(x - r*.18, y + r*.16);
  c.lineTo(x - r, y);
  c.lineTo(x - r*.18, y - r*.16);
  c.closePath();
  c.fill();
}

/** Pairs of motorized spotlights outside the track. Always paint behind the note highway. */
export function drawSideLights(c: Pen, w: number, h: number, tier: number, energy: number, accent: string, beat: number): void {
  if (tier < 3 || energy <= 0) return;
  const age = 1 - energy;
  const amount = Math.min(1, age * 12 + .35) * Math.min(1, energy * 3);
  const n = tier === 3 ? 2 : tier === 4 ? 4 : 6;
  const phase = Math.sin(beat * Math.PI / 4);
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (const side of [1, -1]) {
    c.save();
    c.translate(side > 0 ? 0 : w, 0);
    c.scale(side, 1);
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const x = w * (.035 + (1-f)*.061);
      const y = h * (.545 + (1-f)*.058);
      const endX = w * (-.035 + f * (.32 + .038*phase) * (1 - .16*energy ** 4));
      const endY = h * (.28 - f * .11);
      const spread = w * (.026 + .019 * f);
      const color = tier === 5 ? ['#00faff','#339bff','#983aff','#ff2882','#ff9723','#fff2a0'][i] :
        (i % 2 ? '#ffc156' : accent);
      const g = c.createLinearGradient(x, y, endX, endY);
      g.addColorStop(0, '#fffad7');
      g.addColorStop(.11,color);
      g.addColorStop(.72, color+'93');
      g.addColorStop(1,color+'00');
      c.fillStyle = g;
      c.globalAlpha = amount * (tier === 5 ? .64 : .49);
      c.beginPath();
      c.moveTo(x-1,y); c.lineTo(endX-spread,endY); c.lineTo(endX+spread,endY); c.lineTo(x+1,y);
      c.fill();
      c.strokeStyle = g;
      c.lineWidth = 1.2;
      c.globalAlpha = .73 * amount;
      c.beginPath(); c.moveTo(x,y); c.lineTo(endX,endY); c.stroke();
      c.fillStyle = '#fffacd';
      sparkle(c,x,y, w*.012);
    }
    if (tier === 5) {
      // Prismatic light curtain in the two outer wings of the audience.
      for (let j=0;j<12;j++) {
        const x = w*(.013+.012*j);
        const y = h*(.64-.12*j/12);
        const top = h*(.33+.04*Math.sin(j*.48 + beat*1.7));
        const g = c.createLinearGradient(0,top,0,y);
        g.addColorStop(0,'#65eaff00');
        g.addColorStop(.36,j < 6 ? '#18f5fc' : '#986aff');
        g.addColorStop(.72,'#ff429b');
        g.addColorStop(1,'#ffc96200');
        c.fillStyle=g;
        c.globalAlpha=amount*(.15+.12*Math.cos(.8*j+beat*2));
        c.fillRect(x,top,w*.0125,y-top);
      }
    }
    if (tier >= 4) {
      // Fixed paths keep the sparks continuous across frames and out of the center.
      for (let i=0;i<(tier === 5 ? 22 : 12);i++) {
        const t = (age + i * .073) % 1;
        const x = w*(.015+.138*((i*7)%19)/19+.016*Math.sin(6*t+i));
        const y = h*(.56-t*(.16+.15*(i%5)/4));
        c.globalAlpha = Math.sin(t * Math.PI) * amount;
        c.fillStyle = i % 3 ? '#fff6b7' : '#c9f9ff';
        sparkle(c,x,y,(i % 4 + 1)*.84*w/360);
      }
    }
    c.restore();
  }
  c.restore();
}

/** Used by the live highway and the preview in the studio. The ink is bounded by the lane width. */
export function drawPillar(ctx: Pen, shape: BeamShapeId, lane: number,
  jSpan: {cx:number; y:number}, width: number, height: number, rgb: string,
  strength: number, energy: number, tier: number, nowSec: number, reduced: boolean): void {
  if (strength <= .01 && energy <= .01) return;
  const life = reduced ? 0 : energy;
  const pillarH = height * (shape === 'aurora_flame' && !reduced ? .65 : 1) * (reduced ? .055 : Math.max(.13 + strength*.2, (.225 + tier*.033) * (.54 + life*.46)));
  const pillarW = width * (.72 + strength*.2);
  const coreW = pillarW * .32;
  const pTopY = jSpan.y - pillarH;
  const color = 'rgb(' + rgb + ')';
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round';
  if (reduced) {
    const strip = ctx.createLinearGradient(0,jSpan.y,0,pTopY);
    strip.addColorStop(0, color); strip.addColorStop(1,'transparent');
    ctx.fillStyle = strip;
    ctx.globalAlpha = .48;
    ctx.fillRect(jSpan.cx-pillarW*.44,pTopY,pillarW*.88,pillarH);
    ctx.restore();
    return;
  }
  const outerPillar = ctx.createLinearGradient(0, jSpan.y, 0, pTopY);
  outerPillar.addColorStop(0, `rgba(${rgb}, ${(Math.min(0.85, strength * 1.1)).toFixed(3)})`);
  outerPillar.addColorStop(0.38, `rgba(${rgb}, ${(strength * 0.44).toFixed(3)})`);
  outerPillar.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = outerPillar;
  ctx.beginPath();
  ctx.moveTo(jSpan.cx - pillarW * 0.5, jSpan.y + 6);
  ctx.lineTo(jSpan.cx + pillarW * 0.5, jSpan.y + 6);
  ctx.lineTo(jSpan.cx + pillarW * 0.32, pTopY);
  ctx.lineTo(jSpan.cx - pillarW * 0.32, pTopY);
  ctx.closePath();
  ctx.fill();
  if (shape === 'lightning_bolt') {
    const segs = 11;
    const drawBolt = (col: string, lw: number, jitterAmp: number, phaseOff: number) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(jSpan.cx, jSpan.y);
      for (let s = 1; s <= segs; s++) {
        const frac = s / segs;
        const by = jSpan.y - pillarH * frac;
        const zig = Math.sin(nowSec * 38 + s * 2.7 + lane * 4.1 + phaseOff) * pillarW * jitterAmp * (1 - frac * 0.35);
        ctx.lineTo(jSpan.cx + zig, by);
      }
      ctx.stroke();
    };
    drawBolt(`rgba(${rgb}, ${Math.min(1, strength * 1.4).toFixed(3)})`, 7.5, 0.32, 0);
    drawBolt(`rgba(255,255,255,${Math.min(.95,strength*1.6)})`, 2.4, 0.32, 0);
    drawBolt(`rgba(${rgb}, ${(strength * 0.85).toFixed(3)})`, 2.0, 0.46, 2.1);
  } else if (shape === 'plasma_helix') {
    const steps = 18;
    for (const sign of [-1, 1]) {
      ctx.strokeStyle = sign > 0 ? `rgba(255,255,255,${Math.min(.95,strength*1.6)})` : `rgba(${rgb}, ${Math.min(1, strength * 1.4).toFixed(3)})`;
      ctx.lineWidth = sign > 0 ? 2.8 : 4.2;
      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const frac = s / steps;
        const by = jSpan.y - pillarH * frac;
        const amp = pillarW * 0.34 * (1 - frac * 0.45);
        const bx = jSpan.cx + Math.sin(frac * Math.PI * 5 - nowSec * 14 + lane) * amp * sign;
        if (s === 0) ctx.moveTo(bx, by);
        else ctx.lineTo(bx, by);
      }
      ctx.stroke();
    }
  } else if (shape === 'cyber_prism') {
    const ringCount = 6;
    for (let r = 0; r < ringCount; r++) {
      const frac = ((r / ringCount) + (nowSec * 2.4) % 1) % 1;
      const by = jSpan.y - pillarH * frac;
      const rw = pillarW * (0.42 - frac * 0.22);
      const rh = Math.min(11, pillarH * .064) * (1 - frac * 0.4);
      ctx.globalAlpha = (1 - frac) * Math.min(1, strength * 1.5);
      ctx.strokeStyle = r % 2 === 0 ? '#ffffff' : color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(jSpan.cx, by - rh);
      ctx.lineTo(jSpan.cx + rw, by);
      ctx.lineTo(jSpan.cx, by + rh);
      ctx.lineTo(jSpan.cx - rw, by);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (shape === 'aurora_flame') {
    const hue = Math.round((nowSec * 180 + lane * 115) % 360);
    const auroraGrad = ctx.createLinearGradient(0, jSpan.y, 0, pTopY);
    auroraGrad.addColorStop(0, '#ffffff');
    auroraGrad.addColorStop(0.28, `hsl(${hue}, 95%, 64%)`);
    auroraGrad.addColorStop(0.68, `hsl(${(hue + 75) % 360}, 92%, 58%)`);
    auroraGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = auroraGrad;
    ctx.globalAlpha = Math.min(0.95, strength * 1.25);
    ctx.beginPath();
    ctx.moveTo(jSpan.cx - pillarW * 0.42, jSpan.y + 4);
    for (let s = 1; s <= 10; s++) {
      const frac = s / 10;
      const sway = Math.sin(nowSec * 12 + frac * 6 + lane) * pillarW * 0.14;
      ctx.lineTo(jSpan.cx - pillarW * (0.42 * (1 - frac * 0.72)) + sway, jSpan.y - pillarH * frac);
    }
    for (let s = 10; s >= 0; s--) {
      const frac = s / 10;
      const sway = Math.sin(nowSec * 12 + frac * 6 + lane + 0.9) * pillarW * 0.14;
      ctx.lineTo(jSpan.cx + pillarW * (0.42 * (1 - frac * 0.72)) + sway, jSpan.y - pillarH * frac);
    }
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  } else {
    const corePillar = ctx.createLinearGradient(0, jSpan.y, 0, pTopY + pillarH * 0.22);
    corePillar.addColorStop(0, `rgba(110, 235, 255, ${(Math.min(0.42, strength * 0.72)).toFixed(3)})`);
    corePillar.addColorStop(0.3, `rgba(${rgb}, ${(strength * 0.72).toFixed(3)})`);
    corePillar.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = corePillar;
    ctx.beginPath();
    ctx.moveTo(jSpan.cx - coreW * 0.5, jSpan.y + 4);
    ctx.lineTo(jSpan.cx + coreW * 0.5, jSpan.y + 4);
    ctx.lineTo(jSpan.cx + coreW * 0.16, pTopY + pillarH * 0.22);
    ctx.lineTo(jSpan.cx - coreW * 0.16, pTopY + pillarH * 0.22);
    ctx.closePath();
    ctx.fill();
  }
  const baseFlare = ctx.createRadialGradient(jSpan.cx, jSpan.y, 2, jSpan.cx, jSpan.y, pillarW * 0.65);
  baseFlare.addColorStop(0, `rgba(110, 235, 255, ${(Math.min(0.42, strength * 0.7)).toFixed(3)})`);
  baseFlare.addColorStop(0.45, `rgba(${rgb}, ${(strength * 0.47).toFixed(3)})`);
  baseFlare.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = baseFlare;
  ctx.fillRect(jSpan.cx - pillarW * 0.65, jSpan.y - pillarW * 0.4, pillarW * 1.3, pillarW * 0.75);

  if (life > .01) {
    // A short, white attack. At 5 combo, two thinner shafts split off the core.
    const x = jSpan.cx, y = jSpan.y;
    const progress = 1 - life;
    const rays = ctx.createLinearGradient(x,y,x,pTopY);
    rays.addColorStop(0,'#ffffff');
    rays.addColorStop(.4,tier >= 3 ? '#ffdb7f' : color);
    if (tier === 5) rays.addColorStop(.68,'#57eaff');
    rays.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle = rays;
    ctx.globalAlpha = Math.min(.87, life*1.6);
    for (const dir of (tier ? [-1,0,1] : [0])) {
      const start = x + dir*pillarW*.12;
      const end = x + dir*pillarW*(.25+.15*progress);
      const radius = pillarW*(dir ? .024 : .048);
      ctx.beginPath();
      ctx.moveTo(start-radius,y);
      ctx.lineTo(end,pTopY);
      ctx.lineTo(start+radius,y);
      ctx.fill();
    }
    // Ellipses climb along the beam. They never resemble the horizontal note heads.
    if (tier >= 2) {
      const rings = tier >= 4 ? 3 : 2;
      for (let i=0;i<rings;i++) {
        const p = progress*.68 + i * .15;
        const r = pillarW*(.43 - .21*p);
        const cy = y - p * pillarH;
        ctx.globalAlpha = Math.min(.86,1.6*life) * (1 - p*.67);
        ctx.strokeStyle = i ? color : tier >= 3 ? '#ffed8c' : '#f0fdff';
        ctx.lineWidth = i ? 1.3 : 1.85;
        ctx.beginPath(); ctx.ellipse(x,cy,r,r*.29,0,0,TAU); ctx.stroke();
        if (tier >= 3) {
          ctx.fillStyle = '#fff7b6';
          sparkle(ctx,x+Math.cos(i+progress*7)*r,cy+Math.sin(i+progress*7)*r*.29,3.4);
        }
      }
    }
    ctx.fillStyle = '#fffbea';
    ctx.globalAlpha = Math.min(.93,1.8*life);
    for (let i=0;i<3+tier;i++) {
      const d = i%2 ? -1 : 1;
      const f = (Math.sin(i*4.32 + lane*3)+1)*.5;
      const sx = x + d*pillarW*(.08 + f*.24 + progress*.12);
      const sy = y - pillarH*((1-life*life)*(.22 + .54*f));
      sparkle(ctx,sx,sy, (1.2+f*2.1)*(.55+life));
    }
  }
  ctx.restore();
}
