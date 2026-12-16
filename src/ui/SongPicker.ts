// Gesture state belongs to one rendered poster. Replacing it cancels any active drag.
export function bindSongPicker(poster: HTMLElement, change: (step: -1 | 1) => void): void {
  let start: { id: number; x: number; y: number } | null = null;
  const stop = () => {
    start = null;
    poster.removeAttribute('data-dragging');
    poster.style.removeProperty('--swipe');
  };
  const begin = (id: number, x: number, y: number) => {
    if (start) return stop();
    start = {id, x, y};
  };
  const move = (id: number, x: number, y: number) => {
    if (!start || start.id !== id) return;
    const dx = x - start.x, dy = y - start.y;
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) return stop();
    if (Math.abs(dx) < 5) return;
    poster.dataset.dragging = 'true';
    poster.style.setProperty('--swipe', Math.max(-34, Math.min(34, dx * .38)) + 'px');
  };
  const finish = (id: number, x: number, y: number) => {
    if (!start || id !== start.id) return;
    const dx = x - start.x, dy = y - start.y;
    stop();
    if (!poster.isConnected || poster.closest('[inert],.nb-hidden')) return;
    if (Math.abs(dx) >= 38 && Math.abs(dx) > Math.abs(dy) * 1.5) change(dx < 0 ? 1 : -1);
  };

  if (window.PointerEvent) {
    poster.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary) return stop();
      begin(e.pointerId, e.clientX, e.clientY);
      if (poster.hasPointerCapture?.(e.pointerId) === false) poster.setPointerCapture(e.pointerId);
    });
    poster.addEventListener('pointermove', e => move(e.pointerId, e.clientX, e.clientY));
    poster.addEventListener('pointerup', e => finish(e.pointerId, e.clientX, e.clientY));
    poster.addEventListener('pointercancel', stop);
    poster.addEventListener('lostpointercapture', stop);
  } else {
    // Earlier iOS WebViews send only touch events.
    poster.addEventListener('touchstart', e => {
      const t = e.touches[0];
      if (e.touches.length !== 1) return stop();
      begin(t.identifier, t.clientX, t.clientY);
    }, {passive:true});
    poster.addEventListener('touchmove', e => {
      const t = e.touches[0];
      if (t) move(t.identifier, t.clientX, t.clientY);
    }, {passive:true});
    poster.addEventListener('touchend', e => {
      const t = e.changedTouches[0];
      if (t) finish(t.identifier, t.clientX, t.clientY);
    });
    poster.addEventListener('touchcancel', stop);
  }
}
