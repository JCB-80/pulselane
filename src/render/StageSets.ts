import type { StageDecorId } from '../config/gameConfig';

type Pen = CanvasRenderingContext2D;
const frames: Partial<Record<StageDecorId,number>> = {
  sunset_sails: 0, neon_skyline: 1, prism_bloom: 2, golden_organ: 3, eclipse_corona: 4,
};

let sheet: HTMLImageElement | undefined;

/** A single texture serves the dressing room and all five stages. The floor, light
 * sources and architecture are photographed from the same viewpoint in each row. */
export function venueArt(): HTMLImageElement {
  if (!sheet) {
    sheet = new Image();
    sheet.onload = () => { /* the following frame picks up the decoded sheet */ };
    sheet.src = './art/concert-sets.png';
  }
  return sheet;
}

/** One still plate per stage change / resize. Pin the camera to the deck and use
 * only the reflected part of the texture below it. Never stretch the central orb. */
export function paintVenue(c: Pen, id: StageDecorId, w: number, h: number, preview = false): number {
  const image = venueArt();
  const row = frames[id];
  if (!image.naturalWidth || row === undefined) return 0;
  const sw = image.naturalWidth;
  const stripe = image.naturalHeight / 5;
  // Guard against sampling the next scene along the shared texture boundary.
  const sy = Math.ceil(stripe * row) + 2;
  const sh = Math.floor(stripe * (row + 1)) - 2 - sy;
  if (preview) {
    c.drawImage(image, 0, sy, sw, sh, 0, 0, w, h);
    return .4*h;
  }
  const width = Math.max(w, h * .52);
  const height = width * sh / sw;
  const x = (w - width)/2;
  const top = h*.264 - height*(row === 4 ? .43 : .395);
  // Keep the performers, crowd and lights in their original perspective. Blend only
  // the lower reflections with the full-height floor instead of scaling a sliver of seats.
  const band = document.createElement('canvas');
  band.width=sw;
  band.height=sh;
  const b=band.getContext('2d')!;
  b.drawImage(image,0,sy,sw,sh,0,0,sw,sh);
  const fade=b.createLinearGradient(0,0,0,sh);
  fade.addColorStop(0,'#0000');
  fade.addColorStop(.17,'#000');
  fade.addColorStop(.78,'#000');
  fade.addColorStop(1,'#0000');
  b.globalCompositeOperation='destination-in';
  b.fillStyle=fade;
  b.fillRect(0,0,sw,sh);
  c.save();
  c.fillStyle='#05091b';
  c.fillRect(0,0,w,top+height*.27);
  c.globalCompositeOperation='color';
  c.fillStyle=['#ffad5f','#946eda','#78b4ee','#f3ab4c','#e33350'][row];
  c.globalAlpha=.55;
  c.fillRect(0,top+height*.44,w,h);
  c.globalAlpha=1;
  c.globalCompositeOperation='source-over';
  c.drawImage(band,x,top,width,height);
  c.restore();
  return top + height*(row === 4 ? .43 : .395);
}
