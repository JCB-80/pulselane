/** Preserve the time-to-contact projection through a resize. Only the
 * presentation changes. Pointer coordinates are relative to this same rect. */
export function mobileFrame(availableWidth:number,availableHeight:number) {
  const w=Math.max(1,availableWidth),h=Math.max(1,availableHeight);
  const scale=Math.min(1,w/320,h/568);
  const height=Math.floor(h/scale+.00001);
  const width=Math.min(Math.floor(w/scale+.00001),Math.floor(height*.66));
  return {width,height,scale,wide:(w-width*scale)>=250};
}
