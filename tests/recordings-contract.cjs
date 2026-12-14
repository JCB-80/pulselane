/* Full catalog contract, in performed seconds, including the variable-tempo finales. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { BUILTIN_TRACKS } = require('../src/config/gameConfig.ts');
const scores = { ...require('../src/audio/songBeats.json'), ...require('../src/audio/hardcoreBeats.json') };
const { generateSekaiChartFromAudio, beatAt, steadyGrid } = require('../src/gameplay/SekaiChart.ts');

let prevBpm = 0, prevEvents = 0, prevPresses = 0;
const summary = [];
assert.equal(BUILTIN_TRACKS.length, 25);
for (const track of BUILTIN_TRACKS) {
  const recording = scores[track.id];
  assert(!/^\s*\d/.test(track.title) && !track.title.includes('_') && !/\.(mp3|ogg)$/i.test(track.title),track.title);
  {
    assert(recording, track.title);
    const hash = crypto.createHash('sha256').update(fs.readFileSync('public/' + track.audioUrl)).digest('hex');
    assert.equal(recording.sha256, hash, track.title + ' audio changed, rebuild the beat map');
  }
  const grid = recording?.grid ?? steadyGrid(track.bpm, track.durationSec);
  const rate = recording ? track.bpm / recording.tempo : 1;
  const beats = grid.filter((_, i) => i % 2 === 0);
  const measuredBpm = 60000 * (beats.length - 1) * rate / (beats.at(-1)[0] - beats[0][0]);
  assert(Math.abs(measuredBpm - track.bpm) < 1, track.title + ' tempo');
  assert(measuredBpm > prevBpm);
  for (let i = 1; i < grid.length; i++) {
    assert(grid[i][0] > grid[i - 1][0], track.title + ' non-monotone beat map');
    if (i % 2 === 0) assert(Math.abs(beatAt(grid, grid[i][0] / 1000) - i / 2) < .001);
  }
  const notes = generateSekaiChartFromAudio({ duration: track.durationSec },
    track.difficulty, track.seed, track.stageNo, grid, rate);
  const times = Array.from(new Set(notes.map(n => n.timeSec)));
  assert(times[0] / rate >= 1.39, track.title + ' lead-in');
  const minutes = (times.at(-1) - times[0]) / rate / 60;
  const events = (times.length - 1) / minutes;
  const presses = (notes.length - 1) / minutes;
  assert(events > prevEvents, track.title + ' playable beat density');
  assert(presses > prevPresses, track.title + ' finger density');
  const gap = Math.min(...times.slice(1).map((t, i) => (t - times[i]) / rate * 1000));
  assert(gap >= 125, track.title + ' unplayable pair');
  const busy = [-1, -1, -1];
  const at = new Map(grid.map(([ms, accent]) => [Math.round(ms), accent]));
  for (const n of notes) {
    assert(at.get(Math.round(n.timeSec * 1000)) >= 20, track.title + ' no attack at bar');
    assert(at.get(Math.round(n.endTimeSec * 1000)) >= 20, track.title + ' no attack at release');
    assert(n.timeSec > busy[n.lane], track.title + ' overlaps a hold');
    assert(n.endTimeSec < track.durationSec);
    busy[n.lane] = n.endTimeSec;
  }
  const accents = times.filter(t => at.get(Math.round(t * 1000)) >= 20).length;
  assert.equal(accents, times.length, track.title + ' weak or unsupported onsets');
  const pitched = notes.filter(n => n.midi).length;
  assert(pitched > 0, track.title + ' no playable melody');
  summary.push({ stage: track.stageNo, bpm: +measuredBpm.toFixed(1), events: times.length, notes: notes.length,
    eventsPerMin: +events.toFixed(1), pressesPerMin: +presses.toFixed(1), minimumGapMs: Math.round(gap), accents, pitched });
  prevBpm = measuredBpm;
  prevEvents = events;
  prevPresses = presses;
}
console.table(summary);
console.log('25 recordings passed, increasing tempo, rhythm density and presses per minute');
