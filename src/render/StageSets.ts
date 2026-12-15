import type { StageDecorId } from '../config/gameConfig';

type Pen = CanvasRenderingContext2D;
const frames: Partial<Record<StageDecorId,number>> = {
  sunset_sails: 0, neon_skyline: 1, prism_bloom: 2, golden_organ: 3, eclipse_corona: 4,
};

// Measure the LED circle in the source texture, not against the viewport.
// Both default plates are 941 x 1672, but the eclipse has a slightly smaller rim.
export function arenaPlate(w: number, h: number, eclipse: boolean) {
  const width = Math.max(w, h * .485);
  const scale = width / 941;
  const height = 1672 * scale;
  const top = .365 * h - .414 * height;
  const center = top + (eclipse ? 500 : 502) * scale;
  const radius = (eclipse ? 143 : 144) * scale;
  return { width, height, top, center, radius, stairs: top + 692 * scale };
}

// Last step where the stairs meet the floor, in the 887 x 1774 set atlas.
// Project it with exactly the crop and scale used for drawing that row.
const lastStep = [255, 611, 963, 1319, 1699];
export function venuePlate(id: StageDecorId, w: number, h: number, preview = false) {
  const row = frames[id];
  if (row === undefined) return;
  const stripe = 1774 / 5;
  const sy = Math.ceil(stripe * row) + 2;
  const sh = Math.floor(stripe * (row + 1)) - 2 - sy;
  const width = preview ? w : Math.max(w, h * .52);
  const height = preview ? h : width * sh / 887;
  const disc = row === 4 ? .43 : .395;
  const top = preview ? 0 : h * .264 - height * disc;
  const center = top + height * disc;
  const radius = width * (row === 4 ? .114 : .10);
  const stairs = top + (lastStep[row] - sy) * height / sh;
  return {row, width, height, sy, sh, top, center, radius, stairs};
}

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
export function paintVenue(c: Pen, id: StageDecorId, w: number, h: number, preview = false) {
  const image = venueArt();
  const plate = venuePlate(id, w, h, preview);
  if (!image.naturalWidth || !plate) return;
  const {row,width,height,sy,sh,top} = plate;
  const sw = image.naturalWidth;
  if (preview) {
    c.drawImage(image, 0, sy, sw, sh, 0, 0, w, h);
    return plate;
  }
  const x = (w - width)/2;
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
  return plate;
}
