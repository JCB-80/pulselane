/* Run with Node 22.18+ from the repository root. No git history or network access needed. */
const assert = require('node:assert/strict');
const { BUILTIN_TRACKS } = require('../src/config/gameConfig.ts');
const { evaluateSekaiTiming, generateSekaiChartFromAudio, consumeHoldTicks } = require('../src/gameplay/SekaiChart.ts');

for (const [ms, grade] of [[53,'PERFECT'],[54,'GREAT'],[88,'GREAT'],[89,'GOOD'],[118,'GOOD'],[119,'BAD'],[150,'BAD'],[151,'MISS']]) {
  assert.equal(evaluateSekaiTiming(ms).grade, grade);
}

function check(notes, label) {
  const busy = [0, 0, 0];
  let last = -1;
  for (const n of notes) {
    assert(n.timeSec >= last, label + ' unordered');
    assert(n.timeSec > busy[n.lane], label + ' repeated lane or blocked by a hold');
    busy[n.lane] = n.endTimeSec;
    last = n.timeSec;
    assert.equal(n.chordCount, notes.filter(o => o.timeSec === n.timeSec).length);
  }
}

// Variable-tempo excerpt with accented offbeats. A uniform 120 BPM grid would miss the attacks.
const grid = Array.from({ length: 128 }, (_, i) => [
  80 + i * 250 + Math.round(i * i * 0.19), i % 8 === 5 ? 98 : i % 2 ? 30 : 77, 60 + i % 10
]);
const samples = new Float32Array(8000 * 35);
const audio = { sampleRate: 8000, duration: 35, numberOfChannels: 1, getChannelData: () => samples };
const opening = generateSekaiChartFromAudio(audio, 'EASY', 101, 1);
assert.deepEqual(opening.slice(0, 6).map(n => n.lane), [0, 1, 2, 1, 0, 1]);
assert(opening.every(n => n.chordCount === 1 && n.kind === 'TAP'));
// The clock can bridge a quiet break, but no press or release should be due on an implied beat.
const breakGrid = grid.map(([ms, power, midi], i) => [ms, i >= 20 && i <= 26 ? 0 : power, midi]);
const rest = generateSekaiChartFromAudio(audio, 'NORMAL', 103, 8, breakGrid);
for (const n of rest) {
  for (const at of [n.timeSec, n.endTimeSec]) {
    assert(at * 1000 < grid[20][0] || at * 1000 > grid[26][0], 'input during silent break');
  }
}
for (const t of BUILTIN_TRACKS.slice(1)) {
  const chart = generateSekaiChartFromAudio(audio, t.difficulty, t.seed, t.stageNo, grid);
  assert(chart.length > 10);
  check(chart, t.title);
  for (const n of chart) {
    const row = grid.find(r => r[0] === Math.round(n.timeSec * 1000));
    assert(row, 'notes must land on the recorded attack, including tempo changes');
    assert.equal(n.midi, row[2]);
    assert(grid.some(r => r[0] === Math.round(n.endTimeSec * 1000)), 'hold tail must land on a beat');
    if (n.kind === 'HOLD') {
      const inside = grid.filter(([ms]) => ms / 1000 > n.timeSec && ms / 1000 < n.endTimeSec);
      assert(inside.length > 0);
      const lagged = { ...n };
      // A dropped frame over the whole ribbon must give the same ticks as checking every onset.
      for (const [ms] of inside) {
        assert.equal(consumeHoldTicks(n, ms / 1000 - .001), 0);
        assert.equal(consumeHoldTicks(n, ms / 1000), 1);
        assert.equal(consumeHoldTicks(n, ms / 1000), 0);
      }
      assert.equal(consumeHoldTicks(n, n.endTimeSec), 0, 'end has its own judgment');
      assert.equal(consumeHoldTicks(lagged, n.endTimeSec), inside.length);
    }
  }
  if (t.stageNo === 2) assert(chart.every(n => n.chordCount === 1));
  if (t.stageNo === 8) assert(chart.some(n => grid.some((r, i) => i % 8 === 5 && r[0] === n.timeSec * 1000)));
}
console.log('Chart contract passed for 25 stages, tempo changes, chord and hold lanes, timing windows');
