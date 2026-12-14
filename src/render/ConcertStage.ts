import type { StageDecorId } from '../config/gameConfig';
import { paintVenue, venueArt } from './StageSets';

/** Static scenery is cached on resize. Only the light and contact passes change with the music. */
export class ConcertStage {
  private readonly sunset = new Image();
  private readonly eclipse = new Image();
  private image = this.sunset;
  private activeSet?: StageDecorId;
  private readonly plate = document.createElement('canvas');
  private readonly halo = document.createElement('canvas');
  private width = 0;
  private height = 0;
  private dpr = 1;
  private sunY = 0;
  get backdrop() {return this.plate;}
  get discCenter():number {return this.sunY || this.height*.264;}
  get discRadius():number {
    return this.activeSet ? Math.max(this.width,this.height*.52)*(this.activeSet==='eclipse_corona' ? .114 : .10)
      : Math.max(this.width,this.height*.485)*.122;
  }
  private ready = false;
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor() {
    this.sunset.onload = this.eclipse.onload = () => this.resize(this.width, this.height, this.dpr);
    this.sunset.src = './art/sunset-arena.png';
    this.eclipse.src = './art/eclipse-arena.png';
    venueArt();
    this.halo.width = this.halo.height = 128;
    const ctx = this.halo.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, '#fff2ca');
    g.addColorStop(.25, '#ff965686');
    g.addColorStop(1, '#ff715200');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }

  resize(w: number, h: number, dpr: number): void {
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    if (!this.image.naturalWidth || !w || !h) return;
    this.plate.width = Math.round(w * dpr);
    this.plate.height = Math.round(h * dpr);
    const c = this.plate.getContext('2d', { alpha: false })!;
    c.scale(dpr, dpr);
    const iw = Math.max(w, h * .485);
    const ih = iw * this.image.naturalHeight / this.image.naturalWidth;
    // Pin the stage lip to the lane horizon without stretching the circular LED screen.
    const y = .365 * h - .414 * ih;
    this.sunY = y + .30 * ih;
    c.fillStyle = '#071127';
    c.fillRect(0, 0, w, h);
    c.drawImage(this.image, (w - iw) * .5, y, iw, ih);
    if (this.activeSet) this.sunY = paintVenue(c, this.activeSet, w, h);
    const fade = c.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0, '#020819ed');
    fade.addColorStop(.15, '#050823a6');
    fade.addColorStop(.22, '#190d271b');
    fade.addColorStop(.36, '#1d102320');
    fade.addColorStop(.48, '#03071422');
    fade.addColorStop(.75, '#030714d0');
    fade.addColorStop(.86, '#030714');
    c.fillStyle = fade;
    c.fillRect(0, 0, w, h);
    this.ready = true;
  }

  draw(ctx: CanvasRenderingContext2D, pulse: number, meter: number, impact: number, fever: boolean,
       accent: string, secondary: string, hardcore: boolean, decor?: StageDecorId): void {
    const w = this.width, h = this.height;
    const scene = hardcore && this.eclipse.naturalWidth ? this.eclipse : this.sunset;
    const nextSet = decor && venueArt().naturalWidth ? decor : undefined;
    if (scene !== this.image || nextSet !== this.activeSet) {
      this.activeSet = nextSet;
      this.image = scene;
      this.resize(w, h, this.dpr);
    }
    if (this.ready) ctx.drawImage(this.plate, 0, 0, w, h);
    const energy = Math.min(1, .42 * pulse + .32 * meter + impact * .52);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (this.activeSet) {
      // Bloom only where the visible architecture already emits light.
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = energy * .125;
      ctx.drawImage(this.plate,0,0,w,h);
      ctx.globalCompositeOperation = 'lighter';
    }
    ctx.globalAlpha = hardcore ? .02 + energy * .07 : (fever ? .24 : .04) + energy * .21;
    ctx.drawImage(this.halo, 0, this.sunY - w * .5, w, w);
    ctx.globalAlpha = .055 + meter * .06;
    ctx.fillStyle = secondary;
    ctx.fillRect(0, 0, w, h);
    // A bank of recessed edge lights runs down each side of the catwalk. Reflections
    // stretch towards the viewer. Hits propagate from the near edge back to the band.
    for (const side of [-1, 1]) {
      const tint = fever ? '#ffe486' : side < 0 ? accent : secondary;
      for (let i = 0; i < 11; i++) {
        const d = i / 10;
        const depth = (1 - d) / (1 + d * 1.6);
        const start=this.discCenter+this.discRadius;
        const u=.083+.886*depth;
        const x = w * (.5 + side * (.013 + .493*u));
        const y = start+(.805*h-start)*u;
        const width = w * (.019 + .056 * depth);
        const height = width * .28;
        const wave = this.reduced.matches ? 0 : Math.max(0, 1 - Math.abs(d - (1 - impact)) * 4) * impact;
        const level = Math.min(1, .16 + wave + pulse * .35 + meter * .38 + (fever ? .2 : 0));
        ctx.fillStyle = tint;
        ctx.globalAlpha = level * .36;
        ctx.fillRect(x - width * .45, y + height, width * .9, height * .75);
        ctx.globalAlpha = level;
        ctx.fillRect(x - width / 2, y, width, Math.max(1.3, height * .46));
        ctx.fillStyle = '#fff';
        ctx.fillRect(x - width * .33, y, width * .66, 1);
        ctx.globalAlpha = level * .65;
        ctx.drawImage(this.halo, x - width * 1.8, y - width, width * 3.6, width * 2.3);
        ctx.globalAlpha = level * .26;
        ctx.drawImage(this.halo, x - width * .72, y, width * 1.44, width * 5);
      }
    }
    ctx.restore();
  }

  /** A stationary timing reference, a yielding key below it and two closing timing marks. */
  drawPad(ctx: CanvasRenderingContext2D, x: number, y: number, span: number, rgb: string,
          approach: number, impulse: number, held: boolean): void {
    const w = span * .91, h = w * .245;
    const down = held ? 1 : impulse;
    const travel = this.reduced.matches ? 0 : down * h * .17;
    const strength = Math.min(1, .24 + approach * .5 + down * .7);
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#030819';
    ctx.beginPath();
    ctx.roundRect(-w * .51, -h * .54, w * 1.02, h * 1.48, h * .24);
    ctx.fill();
    ctx.strokeStyle = `rgba(${rgb},${strength * .66})`;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.fillStyle = `rgba(${rgb},${strength * .45})`;
    ctx.beginPath();
    ctx.roundRect(-w * .475, -h * .2, w * .95, h * .87, h * .17);
    ctx.fill();
    const surface = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    surface.addColorStop(0, `rgba(${rgb},${strength})`);
    surface.addColorStop(.14, '#203352');
    surface.addColorStop(.6, '#10182c');
    surface.addColorStop(1, `rgba(${rgb},${strength * .87})`);
    ctx.fillStyle = surface;
    ctx.beginPath();
    ctx.roundRect(-w * .48, -h * .49 + travel, w * .96, h, h * .18);
    ctx.fill();
    ctx.strokeStyle = `rgba(${rgb},${strength})`;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (approach > 0) {
      ctx.fillStyle = `rgba(${rgb},.95)`;
      const distance = w * .42 * (1 - approach);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * (distance + w * .075), h * 1.21);
        ctx.lineTo(side * distance, h * .99);
        ctx.lineTo(side * (distance + w * .075), h * .81);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Short ballistic streaks originate at the struck key. No frame-based random positions. */
  drawImpact(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number,
             progress: number, color: string, strong: boolean): void {
    if (this.reduced.matches || progress > .86) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineWidth = strong ? 2.1 : 1.45;
    const count = strong ? 12 : 8;
    const t = progress * .34;
    const trail = Math.max(0, t - .022);
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const angle = .25 + (Math.PI - .5) * i / (count - 1);
      const v = radius * (3 + (i * 7 % 5) * .72) * (strong ? 1.22 : 1);
      const vx = Math.cos(angle) * v;
      const vy = Math.sin(angle) * v;
      const gravity = radius * 7;
      ctx.moveTo(vx * trail, gravity * trail * trail - vy * trail);
      ctx.lineTo(vx * t, gravity * t * t - vy * t);
    }
    ctx.stroke();
    ctx.restore();
  }
}
