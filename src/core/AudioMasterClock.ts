import {HandVoices} from '../audio/HandVoices.ts';
import { GAME_CONFIG } from '../config/gameConfig.ts';

export class AudioMasterClock {
  private ctx: AudioContext | null = null;
  voices?:HandVoices;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private musicPunchEq: BiquadFilterNode | null = null;
  private musicSource: AudioBufferSourceNode | null = null;
  private activeBuffer: AudioBuffer | null = null;
  private startAudioTime = 0;
  private frameSongSec = 0;
  private pausedOffsetSec = 0;
  private playbackRate = 1.0;
  private syncOffsetSec = 0;
  private running = false;

  constructor(initialSyncSec = 0) {
    this.setSyncOffset(initialSyncSec);
  }

  private get contextClass(): typeof AudioContext | undefined {
    return window.AudioContext || (window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
  }

  ensureContext(): AudioContext {
    if (!this.ctx) {
      const AC = this.contextClass;
      if (!AC) throw new Error('Web Audio unavailable');
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1.0;
      this.masterGain.connect(this.ctx.destination);

      // Interactive stem-emulation chain: Filter (muffle-on-miss) -> Punch EQ (hit accent) -> Music Gain -> Master
      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 18000;
      this.musicFilter.Q.value = 0.7;

      this.musicPunchEq = this.ctx.createBiquadFilter();
      this.musicPunchEq.type = 'peaking';
      this.musicPunchEq.frequency.value = 2200;
      this.musicPunchEq.Q.value = 0.9;
      this.musicPunchEq.gain.value = 0;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.92;

      this.musicFilter.connect(this.musicPunchEq);
      this.musicPunchEq.connect(this.musicGain);
      this.voices=new HandVoices(this.ctx,this.masterGain);
      this.musicGain.connect(this.voices.backing);
    }
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  getContext(): AudioContext | null {
    return this.contextClass ? this.ensureContext() : null;
  }

  async resumeFromGesture(): Promise<boolean> {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed') return false;
    if (ctx.state !== 'running') await ctx.resume();
    return this.ctx === ctx && ctx.state === 'running';
  }

  getMasterGain(): GainNode {
    this.ensureContext();
    return this.masterGain!;
  }

  setSyncOffset(sec: number): void {
    this.syncOffsetSec = Math.max(
      GAME_CONFIG.SYNC_OFFSET_MIN_SEC,
      Math.min(GAME_CONFIG.SYNC_OFFSET_MAX_SEC, sec)
    );
  }

  getSyncOffset(): number {
    return this.syncOffsetSec;
  }

  start(buffer: AudioBuffer, offsetSec = 0, rate = 1.0): void {
    const ctx = this.ensureContext();
    this.stop();
    this.activeBuffer = buffer;
    this.playbackRate = rate;
    this.pausedOffsetSec = Math.max(0, offsetSec);

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.connect(this.musicFilter || this.masterGain!);
    const now = ctx.currentTime;
    if (this.musicFilter && this.musicGain && this.musicPunchEq) {
      this.musicFilter.frequency.cancelScheduledValues(now);
      this.musicFilter.frequency.setValueAtTime(18000, now);
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setValueAtTime(0.95, now);
      this.musicPunchEq.gain.cancelScheduledValues(now);
      this.musicPunchEq.gain.setValueAtTime(0, now);
    }
    src.start(now, this.pausedOffsetSec);
    this.musicSource = src;
    this.startAudioTime = now - this.pausedOffsetSec / rate;
    this.frameSongSec = this.pausedOffsetSec;
    this.running = true;
  }

  isAudioSuspended(): boolean {
    return !!this.ctx && this.ctx.state !== 'running';
  }

  pause(): number {
    if (!this.running || !this.ctx) return this.pausedOffsetSec;
    const t = this.getSongTimeSec();
    this.stop();
    this.pausedOffsetSec = Math.max(0, t);
    return this.pausedOffsetSec;
  }

  resume(rate = this.playbackRate): void {
    if (!this.activeBuffer) return;
    this.start(this.activeBuffer, this.pausedOffsetSec, rate);
  }

  stop(): void {
    this.voices?.stop();
    if (this.musicSource) {
      try {
        this.musicSource.stop();
        this.musicSource.disconnect();
      } catch {
        // already stopped
      }
      this.musicSource = null;
    }
    this.running = false;
  }

  releaseBuffer(): void {
    this.stop();
    this.activeBuffer = null;
    this.pausedOffsetSec = 0;
  }

  isRunning(): boolean {
    return this.running;
  }

  tickFrame(nowMs: number): number {
    // Prevent small output timestamp corrections from ever pulling a bar back up the lane.
    this.frameSongSec = Math.max(this.frameSongSec, this.getSongTimeSec(nowMs));
    return this.frameSongSec;
  }

  /** The display and pointer events share the same audible clock. The saved offset is a
   * complete calibration, not an extra delay to add on top of device latency. */
  getSongTimeSec(eventMs = performance.now()): number {
    if (!this.running || !this.ctx) return this.pausedOffsetSec;
    const nowMs = performance.now();
    const age = nowMs - eventMs;
    const eventAge = age >= 0 && age < 250 ? age / 1000 : 0;
    const current = this.ctx.currentTime;
    let audible = current - this.syncOffsetSec;
    if (this.syncOffsetSec === 0 && this.ctx.state === 'running') {
      const stamp = this.ctx.getOutputTimestamp?.();
      if (stamp?.contextTime && stamp.performanceTime != null) {
        const projected = stamp.contextTime + (nowMs - stamp.performanceTime) / 1000;
        if (projected <= current && current - projected <= .35) audible = projected;
      }
    }
    return (audible - eventAge - this.startAudioTime) * this.playbackRate;
  }

  /** Musical "playing the track" feedback: opens filter crystal-clear + transient presence punch on beat hit! */
  triggerHitPunch(isPerfect: boolean): void {
    if (!this.ctx || !this.musicFilter || !this.musicGain || !this.musicPunchEq) return;
    const now = this.ctx.currentTime;
    this.musicFilter.frequency.cancelScheduledValues(now);
    this.musicFilter.frequency.setTargetAtTime(18000, now, 0.015);

    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(isPerfect ? 1.06 : 0.98, now);
    this.musicGain.gain.setTargetAtTime(0.9, now + 0.04, 0.06);

    this.musicPunchEq.gain.cancelScheduledValues(now);
    this.musicPunchEq.gain.setValueAtTime(isPerfect ? 4.5 : 2.2, now);
    this.musicPunchEq.gain.setTargetAtTime(0, now + 0.03, 0.055);
  }

  /** A short dip acknowledges a miss without masking the next playable beat. */
  triggerMissMuffle(bpm = 120): void {
    if (!this.ctx || !this.musicFilter || !this.musicGain || !this.musicPunchEq) return;
    const now = this.ctx.currentTime;
    // Restore the backing groove before the next eighth note, even on a fast stage.
    const release = Math.min(.08, 9 / bpm);
    this.musicFilter.frequency.cancelScheduledValues(now);
    this.musicFilter.frequency.setValueAtTime(1400, now);
    this.musicFilter.frequency.setTargetAtTime(16000, now + release, release * .5);

    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(0.62, now);
    this.musicGain.gain.setTargetAtTime(0.9, now + release, release * .5);

    this.musicPunchEq.gain.cancelScheduledValues(now);
    this.musicPunchEq.gain.setValueAtTime(-4, now);
    this.musicPunchEq.gain.setTargetAtTime(0, now + release, release * .5);
  }

  /** Long-hold slider response: holding lifts melody shimmer; letting go early muffles the track! */
  setHoldSustain(holding: boolean): void {
    if (!this.ctx || !this.musicFilter || !this.musicGain) return;
    const now = this.ctx.currentTime;
    this.musicFilter.frequency.setTargetAtTime(holding ? 18000 : 720, now, 0.04);
    this.musicGain.gain.setTargetAtTime(holding ? 1.02 : 0.45, now, 0.04);
  }

  getDurationSec(): number {
    return this.activeBuffer ? this.activeBuffer.duration : 0;
  }
}
