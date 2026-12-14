import type { DifficultyTier } from '../config/gameConfig';
import { BUILTIN_TRACKS } from '../config/gameConfig.ts';

export type SekaiNoteKind = 'TAP' | 'CRITICAL' | 'FLICK' | 'HOLD';
export type SekaiJudgeGrade = 'PERFECT' | 'GREAT' | 'GOOD' | 'BAD' | 'MISS';

export interface SekaiNote {
  readonly id: number;
  readonly lane: 0 | 1 | 2; // 3-finger portrait lanes: Left(0), Center(1), Right(2)
  readonly timeSec: number;
  readonly endTimeSec: number; // > timeSec for HOLD notes
  readonly kind: SekaiNoteKind;
  readonly chordCount: number; // 1 = single, 2 = 2-finger chord, 3 = 3-finger chord
  readonly midi?: number;
  readonly holdTicksSec?: readonly number[];
  hit: boolean;
  missed: boolean;
  holding: boolean;
  holdCompleted: boolean;
  lastTickSec: number;
}

export interface SekaiJudgeResult {
  grade: SekaiJudgeGrade;
  scoreRatio: number;
  keepsCombo: boolean;
  hpDelta: number;
}

/**
 * Project SEKAI authentic 5-tier timing windows (ergonomic +10% PERFECT window for mobile touch):
 * PERFECT ±53ms | GREAT ±88ms | GOOD ±118ms (breaks combo, 0 HP) | BAD ±150ms (-50 HP) | MISS >150ms (-80 HP)
 */
export function evaluateSekaiTiming(absDeltaMs: number): SekaiJudgeResult {
  if (absDeltaMs <= 53) {
    return { grade: 'PERFECT', scoreRatio: 1.0, keepsCombo: true, hpDelta: 5 };
  }
  if (absDeltaMs <= 88) {
    return { grade: 'GREAT', scoreRatio: 0.7, keepsCombo: true, hpDelta: 0 };
  }
  if (absDeltaMs <= 118) {
    return { grade: 'GOOD', scoreRatio: 0.5, keepsCombo: false, hpDelta: 0 };
  }
  if (absDeltaMs <= 150) {
    return { grade: 'BAD', scoreRatio: 0, keepsCombo: false, hpDelta: -50 };
  }
  return { grade: 'MISS', scoreRatio: 0, keepsCombo: false, hpDelta: -80 };
}

function introScore(duration: number, grid: BeatGrid): SekaiNote[] {
  // Use the performed downbeats, including the four-beat lead-in. Let rests pass silently.
  const lanes = [0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 2, 1, 0, 0, 1, 2, 1, 0] as const;
  const notes: SekaiNote[] = [];
  for(let i=8;i<grid.length;i+=4) {
    const [ms, power, midi] = grid[i];
    const timeSec = ms/1000;
    if (timeSec > duration-.55) break;
    if (power < 20) continue;
    const lane=lanes[notes.length%lanes.length];
    notes.push({ id:notes.length+1, timeSec, endTimeSec:timeSec, lane, kind:'TAP', midi, chordCount:1,
      hit:false, missed:false, holding:false, holdCompleted:false, lastTickSec:timeSec });
  }
  return notes;
}

/** Milliseconds in the original recording, onset strength (0–100), MIDI pitch or 0 for percussion.
 * Even rows mark beats. Odd rows are candidate subdivisions, never a second clock.
 */
export type BeatGrid = readonly (readonly number[])[];

/** Credit each recorded subdivision at most once, including when a frame spans multiple ticks. */
export function consumeHoldTicks(note: SekaiNote, throughSec: number): number {
  let count = 0;
  for (const tick of note.holdTicksSec ?? []) {
    if (tick > throughSec) break;
    if (tick <= note.lastTickSec) continue;
    note.lastTickSec = tick;
    count++;
  }
  return count;
}

export function steadyGrid(bpm: number, durationSec: number): BeatGrid {
  return Array.from({ length: Math.floor(durationSec * bpm / 30) }, (_, i) =>
    [i * 30000 / bpm, i % 8 === 0 ? 95 : i % 2 === 0 ? 65 : 35, 0]);
}

/** Prefer strong subdivisions within a four-bar phrase. Keep space on both sides of a fast tap. */
function phraseSlots(grid: BeatGrid, start: number, stage: number, rate: number): number[] {
  const full: number[] = [];
  const between: number[] = [];
  const end = Math.min(start + 32, grid.length);
  for (let i = start; i < end; i += 2) {
    full.push(i);
    if (i + 2 >= grid.length || stage < 7) continue;
    const gap = Math.min(grid[i + 1][0] - grid[i][0], grid[i + 2][0] - grid[i + 1][0]);
    if (gap >= 126 * rate && grid[i + 1][1] >= 20) between.push(i + 1);
  }
  const accents = (a: number, b: number) => grid[b][1] - grid[a][1];
  if (stage < 6) {
    const anchors = full.filter((_, i) => i % 2 === 0);
    const spare = full.filter((_, i) => i % 2 === 1).sort(accents);
    return anchors.concat(spare.slice(0, Math.round(spare.length * (stage - 2) / 4))).sort((a, b) => a - b);
  }
  const count = Math.round(full.length * (stage - 6) / 16);
  return full.concat(between.sort(accents).slice(0, count)).sort((a, b) => a - b);
}

export function generateSekaiChartFromAudio(
  buffer: AudioBuffer,
  difficulty: DifficultyTier,
  seed: number,
  stageNo = 1,
  recording?: BeatGrid,
  playbackRate = BUILTIN_TRACKS[stageNo - 1]?.speedMult ?? 1
): SekaiNote[] {
  const track = BUILTIN_TRACKS[stageNo - 1];
  const grid = recording ?? steadyGrid(track?.bpm ?? 120, buffer.duration);
  if (stageNo === 1) return introScore(buffer.duration, grid);
  const rate = recording ? playbackRate : 1;
  const notes: SekaiNote[] = [];
  const audible = (i: number) => grid[i]?.[1] >= 20;
  const freeAfter = [-1, -1, -1];
  const lanes = [0, 1, 2] as const;
  let previousLane = seed % 3;
  let previousPitch = 0;
  const lastPlayable = buffer.duration - .55 * rate;
  const start = grid[8]?.[0] / rate >= 1400 ? 8 : 16;
  for (let phrase = start; phrase < grid.length; phrase += 32) {
    // Beat tracking bridges rests for lighting and motion. Only play measured attacks.
    const slots = phraseSlots(grid, phrase, stageNo, rate).filter(audible);
    const phraseNo = (phrase - start) / 32;
    // Stage changes set the density. The recording chooses where those accents fall.
    // Reserve a sustained note on the second bar so that chords never take over every hold.
    const priority = (i: number) => grid[i][1] + (i % 8 === 0 ? 15 : 0);
    const onsets = slots.filter(i => i % 2 === 0 && i > start && grid[i][1] >= 38)
      .sort((a, b) => priority(b) - priority(a));
    const sustain = stageNo === 23 ? 6 : 4;
    const hold = stageNo >= 4 ? onsets.find(i => i >= phrase + 8 && i <= phrase + 14 &&
      grid[i][2] && audible(i + sustain) && grid[i + sustain][0] / 1000 < lastPlayable) : undefined;
    const budget = stageNo <= 2 ? 0 : stageNo < 5 ? phraseNo % 2 : 1 + Math.floor((stageNo - 5) / 3);
    const chords = onsets.filter(i => hold == null || i < hold || i > hold + sustain)
      .slice(0, Math.round(budget * Math.min(1, (grid.length - phrase) / 32)));
    const flicks = difficulty === 'EASY' ? [] : onsets
      .filter(i => i !== hold && !chords.includes(i) && grid[i][2] >= 64)
      .slice(0, stageNo < 11 ? 1 : stageNo < 16 ? 2 : stageNo >= 24 ? 4 : 3);
    for (const i of slots) {
      const [ms, accent, midi] = grid[i];
      const timeSec = ms / 1000;
      if (timeSec > lastPlayable) break;

      // A rising/falling melody moves right/left. Avoid forcing a rapid repeat on one finger.
      const direction = previousPitch && midi ? Math.sign(midi - previousPitch) : 0;
      let target = direction ? Math.max(0, Math.min(2, previousLane + direction))
        : (previousLane + (i % 4 === 0 ? 1 : 2)) % 3;
      // The five encores introduce sweeps, stereo call/response, anchored sustains,
      // high-note flicks and finally a second three-key downbeat in the same phrase.
      if (stageNo === 21) target = [0, 1, 2, 1][i % 4];
      if (stageNo === 22) target = i % 2 ? 2 : 0;
      if (stageNo === 23 && i === hold) target = phraseNo % 2 ? 0 : 2;
      const free = lanes.filter(lane => freeAfter[lane] < timeSec);
      const cost = (lane: number) => Math.abs(lane - target) + (previousLane === lane ? 1.5 : 0);
      free.sort((a, b) => cost(a) - cost(b));
      if (free.length === 0) continue;

      const triple = stageNo >= 15 && (i === chords[0] || (stageNo === 25 && i === chords[1])) && accent >= 75;
      const chosen = free.slice(0, triple ? 3 : chords.includes(i) ? 2 : 1);
      const tail = grid[i + sustain]?.[0] / 1000;
      let kind: SekaiNoteKind = 'TAP';
      if (i === hold) {
        kind = 'HOLD';
      } else if (flicks.includes(i)) {
        kind = 'FLICK';
      } else if (i % 8 === 0 && accent >= 75 && stageNo >= 3) {
        kind = 'CRITICAL';
      }
      const endTimeSec = kind === 'HOLD' ? tail : timeSec;
      const holdTicksSec = kind === 'HOLD'
        ? grid.slice(i + 1, i + sustain).filter(row => row[1] >= 20).map(row => row[0] / 1000)
        : undefined;
      for (const lane of chosen) {
        notes.push({ id: notes.length + 1, lane, kind, timeSec, endTimeSec, midi, holdTicksSec, chordCount: chosen.length,
          hit: false, missed: false, holding: false, holdCompleted: false, lastTickSec: timeSec });
        freeAfter[lane] = endTimeSec + rate * (kind === 'HOLD' ? .12 : .085);
      }
      previousLane = chosen[0];
      if (midi) previousPitch = midi;
    }
  }
  return notes;
}

/** The integer part identifies the last audible beat. Fractional progress also follows tempo changes. */
export function beatAt(grid: BeatGrid, songSec: number): number {
  const time = songSec * 1000;
  let lo = 0;
  let hi = Math.floor((grid.length - 1) / 2);
  if (hi < 1) return 0;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (grid[mid * 2][0] <= time) lo = mid;
    else hi = mid;
  }
  const t0 = grid[lo * 2][0];
  return lo + (time - t0) / Math.max(1, grid[(lo + 1) * 2][0] - t0);
}
