import {readAsset,withDeadline} from '../platform/limits.ts';
import { BUILTIN_TRACKS, type TrackSpec } from '../config/gameConfig';
import type { FftBeatGenerator } from '../audio/FftBeatGenerator';
import type { BeatNode } from '../gameplay/BouncePhysics';
import { steadyGrid, type BeatGrid } from '../gameplay/SekaiChart';
import recordings from '../audio/songBeats.json';
import hardcore from '../audio/hardcoreBeats.json';

export interface LoadedStage {
  track: TrackSpec;
  buffer: AudioBuffer;
  nodes: BeatNode[];
  isCustomMp3: boolean;
}

const scores: Record<string, { tempo: number; grid: BeatGrid }> = { ...recordings, ...hardcore };
export function recordedBeats(trackId:string):BeatGrid {
  return scores[trackId]?.grid??[];
}

export class StageTourMode {
  // Only retain the last recording. Caching every uncompressed stereo track exceeds 500 MB.
  private cached?: { key: string; buffer: AudioBuffer };

  constructor(private readonly generator: FftBeatGenerator) {}

  dropCache() { this.cached=undefined; }

  getBuiltinTracks(): readonly TrackSpec[] {
    return BUILTIN_TRACKS;
  }

  async loadBuiltinStage(ctx: AudioContext, trackId: string): Promise<Omit<LoadedStage, 'nodes'> & { grid: BeatGrid; measured:boolean }> {
    const track = BUILTIN_TRACKS.find((t) => t.id === trackId) || BUILTIN_TRACKS[0];
    const cacheKey = track.audioUrl || track.id;
    let buffer = this.cached?.key === cacheKey ? this.cached.buffer : undefined;

    if (!buffer && track.audioUrl && typeof window !== 'undefined' && window.madhandDevice) {
      this.cached = undefined;
      buffer = await withDeadline(window.madhandDevice.readAudio(ctx,track.audioUrl),30000);
      if (Math.abs(buffer.duration - track.durationSec) >= .1) throw new Error('Unexpected recording length');
      this.cached = {key:cacheKey,buffer};
    } else if (!buffer && track.audioUrl) {
      try {
        this.cached=undefined;
        const arrBuf=await readAsset(track.audioUrl,24*1024*1024);
        buffer=await withDeadline(ctx.decodeAudioData(arrBuf),12000);
        if(buffer?.length) this.cached={key:cacheKey,buffer};
      } catch {
        // Fallback to procedural synthesizer if offline audio missing
      }
    }

    // The fallback is synthesized at the target tempo. Never reuse a missing song's timing map
    // or cache the substitute as a real recording on the next attempt.
    const score = buffer && Math.abs(buffer.duration - track.durationSec) < .1 ? scores[track.id] : undefined;
    if (!buffer) buffer = this.generator.synthesizeOriginalTrack(ctx, track);
    const speedMult = score ? track.bpm / score.tempo : 1;
    const grid = score?.grid ?? steadyGrid(track.bpm, buffer.duration);
    return { measured:!!score, track: { ...track, speedMult, durationSec: buffer.duration }, grid, buffer, isCustomMp3: false };
  }

  async loadCustomAudioFile(
    ctx: AudioContext,
    file: File,
    difficulty: 'EASY' | 'NORMAL' | 'HARD' = 'NORMAL'
  ): Promise<LoadedStage> {
    if(!file?.size || file.size>24*1024*1024) throw Error('Unsupported audio size');
    const arrBuf = await withDeadline(file.arrayBuffer(),10000);
    const buffer = await withDeadline(ctx.decodeAudioData(arrBuf),15000);
    const nodes = this.generator.generateFromAudioBuffer(buffer, difficulty);
    const title = file.name.replace(/\.[^.]+$/, '').slice(0, 24).toUpperCase();
    const track: TrackSpec = {
      id: `custom_${Date.now()}`,
      stageNo: 0,
      title: title || 'MY CUSTOM TRACK',
      artist: 'LOCAL AUDIO · 3-BAND FFT',
      genre: 'Custom MP3/WAV',
      bpm: 128,
      speedMult: 1.0,
      durationSec: buffer.duration,
      difficulty,
      accentHex: 0x22d3ee,
      secondaryHex: 0xf472b6,
      bgHex: 0x060b1c,
      seed: 999,
    };
    return { track, buffer, nodes, isCustomMp3: true };
  }
}
