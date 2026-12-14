type Pen = CanvasRenderingContext2D;

/** Signed piston travel. A measured downbeat drives the cone forward, followed
 * by a damped return. Use raw bass, not the meter's slow display envelope. */
export function coneTravel(bass:number,beat:number,reduced:boolean):number {
  if (reduced || bass<=.006) return 0;
  const t=beat-Math.floor(beat);
  const drive=Math.min(1,Math.pow(bass,.64));
  return drive*(Math.cos(9.8*t)*Math.exp(-3.15*t)+.13*Math.sin(t*23)*Math.exp(-4*t));
}

/** A mirrored pair faces the central runway. Bake the base and its floor reflection
 * once at screen resolution, then light the driver surfaces from the current bass. */
export class TouringStack {
  private readonly image = new Image();
  private readonly cabinet = document.createElement('canvas');
  private readonly floor = document.createElement('canvas');
  private cachedWidth = 0;
  private bass = 0;

  private prepare(px:number) {
    if (!this.image.src) this.image.src='./art/touring-stack.png';
    // The PNG header can arrive a frame before the image is drawable.
    if (!this.image.complete || !this.image.naturalWidth) return false;
    if (this.cachedWidth===px) return true;
    this.cachedWidth=px;
    const ph=Math.round(px*1536/792);
    const cab=this.cabinet;
    cab.width=px;
    cab.height=ph;
    const c=cab.getContext('2d')!;
    c.imageSmoothingQuality='high';
    c.drawImage(this.image,108,0,792,1536,0,0,px,ph);
    const reflection=this.floor;
    reflection.width=px;
    reflection.height=Math.round(ph*.64);
    const f=reflection.getContext('2d')!;
    f.save();
    f.translate(0,reflection.height);
    f.scale(1,-.64);
    f.drawImage(cab,0,0);
    f.restore();
    f.globalCompositeOperation='destination-in';
    const fade=f.createLinearGradient(0,0,0,reflection.height);
    fade.addColorStop(0,'#000b');
    fade.addColorStop(.48,'#0002');
    fade.addColorStop(1,'#0000');
    f.fillStyle=fade;
    f.fillRect(0,0,px,reflection.height);
    return true;
  }

  draw(c:Pen,w:number,h:number,dpr:number,spectrum:Float32Array,beat:number,
       dt:number,warm:boolean,reduced:boolean) {
    const width=w*.174, height=width*1536/792;
    if(!this.prepare(Math.ceil(width*Math.max(2,dpr))))return;
    const floorY=.581*h;
    const energy=Math.min(1, .55*spectrum[0]+.45*spectrum[1]);
    this.bass=Math.max(energy,this.bass-dt*4.8);
    const travel=coneTravel(energy,beat,reduced);
    const pulse=reduced ? 0 : Math.pow(this.bass,2)*(.30+.70*Math.exp(-5*(beat-Math.floor(beat))));
    for(const side of [1,-1]) {
      c.save();
      c.translate(side===1 ? 0 : w, floorY);
      c.scale(side,1);
      c.translate(.012*w,0);
      c.save();
      c.scale(1,.16);
      const shade=c.createRadialGradient(width*.5,0,0,width*.5,0,width*.86);
      shade.addColorStop(0,'#02020aff');shade.addColorStop(.55,'#030412ca');shade.addColorStop(1,'#0000');
      c.fillStyle=shade;c.fillRect(-width*.5,-width,width*2,width*2);
      c.restore();
      c.globalAlpha=.49;
      c.drawImage(this.floor,0,-.012*height,width,height*.64);
      c.globalAlpha=1;
      c.drawImage(this.cabinet,0,-height,width,height);
      c.globalCompositeOperation='screen';
      const light=warm ? '#ffb350' : side===1 ? '#55dcff' : '#ff7a6a';
      const rim=c.createLinearGradient(width*.57,0,width,0);
      rim.addColorStop(0,light+'00');rim.addColorStop(1,light);
      c.globalAlpha=.065+.17*pulse;
      c.fillStyle=rim;c.fillRect(.57*width,-height*.943,.40*width,height*.88);
      for(const y of [.416,.76]) {
        const r=width*.285;
        const centre=width*.567, x=centre+r*.2*travel, cy=(y-1)*height;
        if(!reduced) {
          c.save();
          c.globalCompositeOperation='source-over';c.globalAlpha=1;
          c.beginPath();c.ellipse(centre,cy,r*.82,r*.895,0,0,Math.PI*2);c.clip();
          const cone=c.createRadialGradient(x,cy,r*.245,centre,cy,r*.9);
          cone.addColorStop(0,'#01030a');cone.addColorStop(.39,'#171922');
          cone.addColorStop(.87,'#393743');cone.addColorStop(1,'#0b0c11');
          c.fillStyle=cone;c.fillRect(centre-r,cy-r,r*2,r*2);
          const cap=r*(.366+.047*travel);
          const dome=c.createRadialGradient(x+cap*.4,cy-cap*.38,0,x,cy,cap);
          dome.addColorStop(0,'#fffbe8');dome.addColorStop(.22,light);
          dome.addColorStop(.53,'#333037');dome.addColorStop(1,'#06060a');
          c.fillStyle=dome;c.beginPath();c.arc(x,cy,cap,0,Math.PI*2);c.fill();c.restore();
        }
        const g=c.createRadialGradient(x,cy,.02*r,x,cy,r);
        g.addColorStop(0,'#fff5db');g.addColorStop(.35,light+'22');
        g.addColorStop(.55+.24*pulse,light+'55');g.addColorStop(1,light+'00');
        c.globalAlpha=.07+.48*pulse;
        c.fillStyle=g;c.fillRect(x-r,cy-r,2*r,2*r);
      }
      c.restore();
    }
  }
}
