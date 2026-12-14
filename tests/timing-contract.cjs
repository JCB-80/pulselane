/* Stable audio-clock checks. Stub only the browser's Web Audio output device. */
const assert = require('node:assert/strict');
const { AudioMasterClock } = require('../src/core/AudioMasterClock.ts');
const param = () => ({ cancelScheduledValues() {}, setValueAtTime() {} });
const node = () => ({ connect() {}, disconnect() {}, start() {}, stop() {},
  gain: param(), frequency: param(), Q: param(), playbackRate: param() });
class TestAudioContext {
  currentTime = 5;
  state = 'running';
  createGain = node;
  createBiquadFilter = node;
  createBufferSource = node;
  getOutputTimestamp() {
    return { contextTime: this.currentTime - .08, performanceTime: performance.now() };
  }
}
global.window = { AudioContext: TestAudioContext };
const close = (a,b,why) => assert(Math.abs(a-b)<.003, why + ': ' + a + ' != ' + b);
for (const rate of [.75, 1, 1.25]) {
  const clock = new AudioMasterClock(0);
  clock.start({ duration: 40 }, 0, rate);
  const ctx = clock.getContext();
  ctx.currentTime += 1.08;
  close(clock.tickFrame(performance.now()), rate, 'render must track audible time');
  ctx.currentTime += .046;
  close(clock.getSongTimeSec(performance.now() - 16), rate * 1.03, 'input between frames uses its own timestamp');
  clock.setSyncOffset(.1);
  close(clock.getSongTimeSec(), rate * 1.026, 'manual calibration replaces output latency in real seconds');
  const offset = clock.pause();
  ctx.currentTime += 4;
  close(clock.getSongTimeSec(), offset, 'pause is stable');
  clock.resume();
  ctx.currentTime += .1;
  close(clock.getSongTimeSec(), offset, 'resume applies latency once');
  ctx.getOutputTimestamp = undefined;
  clock.setSyncOffset(0);
  close(clock.getSongTimeSec(), offset + .1 * rate, 'WebView without output timestamps');
}
console.log('Audio clock passed across slow and fast playback, delayed input, calibration and resume');

/* One physical key press should only produce one attempt, including the Hardcore flick key. */
const { MultiTouchLaneInput } = require('../src/input/MultiTouchLaneInput.ts');
global.window = new EventTarget();
const lanes = new EventTarget();
const flick = [], taps = [], releases = [];
const input = new MultiTouchLaneInput(lanes, {
  onLaneFlick: (lane, stamp) => flick.push([lane, stamp]),
  onLanePress: (lane, stamp) => taps.push([lane, stamp]),
  onLaneRelease: lane => releases.push(lane),
});
const key = (type, code, repeat = false) => {
  const e = Object.assign(new Event(type), { code, repeat });
  window.dispatchEvent(e);
  return e.timeStamp;
};
input.setEnabled(true);
const first = key('keydown', 'KeyW');
key('keydown', 'KeyW', true);
key('keyup', 'KeyW');
assert.deepEqual(flick, [[0, first], [1, first], [2, first]], 'held W must not sweep the following arrows');
const next = key('keydown', 'ArrowUp');
assert.deepEqual(flick.slice(3), [[0, next], [1, next], [2, next]]);
key('keyup', 'ArrowUp');
for (const [lane, code] of ['KeyA', 'KeyS', 'KeyD'].entries()) {
  const down = key('keydown', code);
  key('keydown', code, true);
  assert.deepEqual(taps.at(-1), [lane, down]);
}
assert.deepEqual(input.getHeldLanes(), [true, true, true]);
for (const code of ['KeyA', 'KeyS', 'KeyD']) key('keyup', code);
assert.deepEqual(releases, [0, 1, 2]);
assert.equal(taps.length, 3);
input.setEnabled(false);
key('keydown', 'KeyW');
assert.equal(flick.length, 6);
console.log('Keyboard timestamp, three lanes, release and single flick passed');
