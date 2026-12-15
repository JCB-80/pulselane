// Injected at document start only by the simulator smoke fixture or a local test page.
// Observe the actual Web Audio recording, never supply samples or alter timing.
(() => {
  const sink = window.webkit?.messageHandlers?.madhandPlayback;
  if (!sink || !window.AudioBufferSourceNode) return;
  const session = Date.now() + '-' + Math.random().toString(36).slice(2);
  let music, baseline, previous, loads = 0, regressions = 0, interrupted = false;
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const result = start.apply(this, args);
    // Ignore short feedback samples and the silent audio unlock buffer.
    if (this.buffer?.duration > 30) {
      music = this;
      loads++;
      baseline = performance.now();
      this.context.addEventListener('statechange', () => {
        if (previous && this.context.state !== 'running') interrupted = true;
      });
    }
    return result;
  };
  const byId = id => document.getElementById(id);
  const number = id => Number(byId(id)?.textContent.replace(/[^0-9]/g, ''));
  document.addEventListener('visibilitychange', () => {
    if (previous && document.hidden) interrupted = true;
  });
  setInterval(() => {
    if (!music) return;
    if (document.documentElement.dataset.playing !== 'true') {
      if (previous) interrupted = true;
      return;
    }
    const combo = number('nb-combo');
    if (!previous && combo < 2) return;
    const score = number('nb-score');
    const progress = parseFloat(byId('nb-prog-fill').style.width);
    const audio = music.context.currentTime;
    const elapsed = (performance.now() - baseline) / 1000;
    if (music.context.state !== 'running' || byId('mh-resume') || document.hidden) interrupted = true;
    if (previous && (previous.combo > combo || previous.score > score ||
        previous.progress > progress || previous.audio > audio)) regressions++;
    const stage = byId('stage-frame');
    const rect = stage.getBoundingClientRect();
    const shell = byId('app-shell');
    const w = shell.clientWidth, h = shell.clientHeight;
    const lanes = rect.width > 0 && rect.height > 0 && rect.left >= -1 && rect.right <= innerWidth + 1 &&
      rect.top >= -1 && rect.bottom <= innerHeight + 1 && [0,1,2].every(i => {
        const hit = document.elementFromPoint(rect.left + rect.width * (i + .5) / 3, rect.top + rect.height * .84);
        return hit && stage.contains(hit) && !hit.closest('button, input, select');
      });
    previous = {session, stage: number('mh-stage'), bpm: number('nb-speed-pill'),
      loads, interrupted, regressions, elapsed, audio, score, combo, progress, w, h, lanes};
    sink.postMessage(previous);
  }, 160);
})();
