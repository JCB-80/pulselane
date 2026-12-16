import './platform/android';
import { setTrackLoading } from './ui/TrackLoading';
import { missingItem } from './i18n/shop';
import {PerfectStreak} from './gameplay/PerfectStreak.ts';
import {CastCues} from './gameplay/CastCues.ts';
import { GAME_NAME, LANG, pick, locDecor, locNoteSkin, locHitSound, locHitEffect, locBeamShape, locTitle } from './i18n/i18n';
import { beatGuard, type BeatGuard } from './gameplay/LeagueRules';
import type { PracticeLoop, RankedRun, Receipt } from './services/ServerRankClient';
import type { FailureCause } from './gameplay/InputFeedback';
import { readSpectrum } from './render/StageRig';
import {
  BALL_SKINS,
  BEAM_SHAPE_CATALOG,
  GAME_CONFIG,
  HIT_EFFECT_CATALOG,
  HIT_SOUND_PACKS,
  IAP_PRODUCTS,
  NOTE_SKINS,
  PROFILE_TITLE_CATALOG,
  STAGE_DECORS,
  type BeamShapeId,
  type GameModeId,
  type HitEffectId,
  type HitSoundPackId,
  type NoteSkinId,
  type ProfileTitleId,
  type StageDecorId,
  type TrackSpec,
} from './config/gameConfig';
import { AudioMasterClock } from './core/AudioMasterClock';
import { EventBus } from './core/EventBus';
import { StateMachine } from './core/StateMachine';
import { FftBeatGenerator } from './audio/FftBeatGenerator';
import { SfxSynthesizer } from './audio/SfxSynthesizer';
import { FeverDirector } from './gameplay/FeverDirector';
import {
  beatAt,
  consumeHoldTicks,
  evaluateSekaiTiming,
  generateSekaiChartFromAudio,
  type BeatGrid,
  type SekaiJudgeGrade,
  type SekaiNote,
} from './gameplay/SekaiChart';
import { MultiTouchLaneInput } from './input/MultiTouchLaneInput';
import { explainRejectedPress, type MissReason } from './gameplay/InputFeedback';
import { StageTourMode } from './modes/StageTourMode';
import { SekaiStageRenderer } from './render/SekaiStageRenderer';
import { BillingAdapter } from './services/BillingAdapter';
import { OfflineStorage } from './services/OfflineStorage';
import { ServerRankClient } from './services/ServerRankClient';
import { SocialAuthAdapter } from './services/SocialAuthAdapter';
import { MobileHudOverlay } from './ui/MobileHudOverlay';

const MAX_HP = 1000;

interface ActiveSekaiStage {
  track: TrackSpec;
  buffer: AudioBuffer;
  grid: BeatGrid;
  notes: SekaiNote[];
}

// Sample a short window of the decoded backing track at the audible playhead.
// Keep the light meter independent of the hit sounds and the system volume.
function musicLevel(buffer: AudioBuffer, timeSec: number): number {
  const samples = buffer.getChannelData(0);
  const from = Math.max(0, Math.floor((timeSec - .018) * buffer.sampleRate));
  const until = Math.min(samples.length, from + Math.floor(.024 * buffer.sampleRate));
  let power = 0, count = 0;
  for (let i = from; i < until; i += 11) {
    power += samples[i] ** 2;
    count++;
  }
  return Math.min(1, 3.8 * Math.sqrt(power / Math.max(1, count)));
}

class NeonBounceSekaiApp {
  private readonly spectrum = new Float32Array(8);
  private readonly bus = new EventBus();
  private readonly fsm = new StateMachine(this.bus);
  private readonly storage = new OfflineStorage();
  private readonly billing = new BillingAdapter();
  private readonly auth = new SocialAuthAdapter();
  private readonly serverRank = new ServerRankClient(this.auth);
  private readonly pendingRestores=new Set<string>();
  private readonly clock: AudioMasterClock;
  private readonly sfx: SfxSynthesizer;
  private readonly generator = new FftBeatGenerator();
  private readonly stageTour = new StageTourMode(this.generator);
  private readonly fever = new FeverDirector(this.bus);

  private readonly renderer: SekaiStageRenderer;
  private readonly input: MultiTouchLaneInput;
  private readonly hud: MobileHudOverlay;

  private activeStage: ActiveSekaiStage | null = null;
  private activeMode: GameModeId = 'STAGE_TOUR';
  private loadGeneration = 0;
  private interrupted = false;
  private interruptedAt = 0;
  private preparing = false;
  private lastTrackId = '';
  private timing = { count: 0, absoluteMs: 0, fast: 0, late: 0 };

  private score = 0;
  private combo = 0;
  private readonly castCues=new CastCues();
  private readonly perfectStreak=new PerfectStreak();
  private maxCombo = 0;
  private perfects = 0;
  private greats = 0;
  private goods = 0;
  private bads = 0;
  private misses = 0;
  private hp = MAX_HP;
  private guard:BeatGuard={shield:1,streak:0,used:false};
  private ranked:RankedRun|null=null;
  private practice?:PracticeLoop;
  private settlement?:Promise<Receipt|null>;
  private recoveringUntil=0;
  private revivesUsed = 0;
  private endlessLap = 0;
  private baseSpeedMult = 1.0;
  private speedMult = 1.0;
  private readonly autoPlayDemo = new URLSearchParams(window.location.search).get('autoplay') === '1';

  // 4-Tap Bluetooth Sync Calibrator state
  private calIntervalId = 0;
  private calLastBeatMs = 0;
  private calOffsets: number[] = [];

  private lastFrameMs = performance.now();

  constructor() {
    window.addEventListener('madhand-memory',()=>{
      document.documentElement.dataset.light='true';
      this.stageTour.dropCache();
      if(!this.fsm.isPlaying() && this.fsm.state==='LOBBY') {
        this.activeStage=null;
        this.clock.releaseBuffer();
      }
      this.renderer.resize();
    });
    const save = this.storage.getSave();
    this.clock = new AudioMasterClock(save.syncOffsetSec);
    this.sfx = new SfxSynthesizer(this.clock);
    this.sfx.setSoundPack(save.equippedHitSound);

    const canvas = document.getElementById('gl-canvas') as HTMLCanvasElement;
    const hudRoot = document.getElementById('hud-root') as HTMLElement;
    const stageEl = (document.getElementById('stage-frame') || document.body) as HTMLElement;

    this.renderer = new SekaiStageRenderer(canvas);
    this.input = new MultiTouchLaneInput(stageEl, {
      onLanePress: (lane, eventMs) => this.handleLanePress(lane, eventMs),
      onLaneFlick: (lane, eventMs) => this.handleLaneFlick(lane, eventMs),
      onLaneRelease: (lane, eventMs) => this.handleLaneRelease(lane, eventMs),
    });

    this.hud = new MobileHudOverlay(hudRoot, this.bus, this.storage, this.auth, this.serverRank, {
      onPressControl: (strong) => this.sfx.playControl(strong),
      onSignedIn: () => {
        const current=this.storage.getSave();
        this.clock.setSyncOffset(current.syncOffsetSec);
        this.sfx.setSoundPack(current.equippedHitSound);
        for(const sku of this.pendingRestores) this.restoreProduct(sku);
        this.pendingRestores.clear();
      },
      onStartPlay: (trackId, mode) => void this.startBuiltinRun(trackId, mode),
      onCustomAudioSelected: () => {},
      onEquipOrBuySkin: (skinId, price) => this.storage.unlockOrEquipSkin(skinId, price),
      onSyncOffsetChanged: (sec) => {
        this.clock.setSyncOffset(sec);
        this.storage.setSyncOffset(sec);
      },
      onSensitivityChanged: (val) => {
        this.storage.setNoteSpeed(val);
      },
      onStartCalibrateTick: () => this.startCalibrate(),
      onStopCalibrate: () => this.stopCalibrate(),
      onCalibrateTap: () => this.handleCalibrateTap(),
      onClaimVoluntaryReward: () => this.handleClaimFreeGems(),
      onBuyIapProduct: (sku) => this.handleBuyIap(sku),
      onBuyOrToggleDecor: (decorId) => this.handleBuyOrToggleDecor(decorId),
      onBuyOrEquipNoteSkin: (skinId) => this.handleBuyOrEquipNoteSkin(skinId),
      onBuyOrEquipHitSound: (soundId) => this.handleBuyOrEquipHitSound(soundId),
      onBuyOrEquipHitEffect: (effectId) => this.handleBuyOrEquipHitEffect(effectId),
      onBuyOrEquipBeamShape: (beamId) => this.handleBuyOrEquipBeamShape(beamId),
      onPreviewPerformance: this.renderer.previewPerformance,
      onPreviewRailEq: (id,bpm) => this.sfx.playLanding('PERFECT', 1, false, 2, 69, 1, 1, id, bpm, 0),
      onBuyOrEquipTitle: (titleId) => this.handleBuyOrEquipTitle(titleId),
      onClaimSeasonTier: (level, isPrem) => this.handleClaimSeasonTier(level, isPrem),
      onPractice: (track,mode,loop)=>void this.startBuiltinRun(track,mode,loop),
      onReturnLobby: () => this.returnToLobby(),
      onPlayAgain: () => {
        if (this.lastTrackId) void this.startBuiltinRun(this.lastTrackId, this.activeMode);
      },
    });

    this.bus.on('fever:changed', ({ active }) => {
      if (active && this.fsm.state === 'PLAYING') {
        this.fsm.transition('FEVER');
        this.sfx.playFeverStart();
      } else if (!active && this.fsm.state === 'FEVER') {
        this.fsm.transition('PLAYING');
      }
    });

    const unlockAudio = () => {
      if (!this.interrupted) this.clock.getContext();
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('click', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });
    if (window.madhandDevice) {
      window.addEventListener('touchstart', unlockAudio, { passive:true });
      window.addEventListener('madhand-layout', () => this.renderer.resize());
      window.madhandDevice.bind(this.bus, () => this.activeStage?.track, () => {
        if (this.interrupted || !this.fsm.isPlaying()) return false;
        this.interrupted = true;
        this.interruptedAt = this.clock.pause();
        this.input.setEnabled(false);
        return true;
      }, () => {
        if (!this.interrupted || !this.fsm.isPlaying() || !this.activeStage) return;
        if (this.clock.isAudioSuspended()) throw new Error('Audio interrupted');
        // Allow a held ribbon to be picked back up after an interruption.
        // The lead-in ends at the paused position, without resetting any notes.
        this.recoveringUntil = Math.max(this.recoveringUntil, this.interruptedAt);
        const floor = (this.practice?.start ?? 0) * this.baseSpeedMult;
        const from = Math.max(floor, this.interruptedAt - .75 * this.speedMult);
        this.clock.start(this.activeStage.buffer, from, this.speedMult);
        this.interrupted = false;
        this.input.setEnabled(true);
      }, () => this.clock.resumeFromGesture());
    } else {
      window.addEventListener('resize', () => this.renderer.resize());
    }
    this.bindBillingRestore();
    requestAnimationFrame((t) => this.loop(t));
  }

  private bindBillingRestore(): void {
    window.addEventListener('pulse-billing-restore', ((ev: CustomEvent<{ sku: string; ok: boolean }>) => {
      if (!ev.detail?.ok || !ev.detail.sku) return;
      if(this.auth.hasCompletedLogin()) this.restoreProduct(ev.detail.sku);
      else this.pendingRestores.add(ev.detail.sku);
    }) as EventListener);
  }

  private restoreProduct(sku:string): void {
    const save = this.storage.getSave();
    let changed = false;
    if (sku === 'nb_remove_ads_forever' && !save.adFreePass) {
      this.storage.activateRemoveAds(0);
      changed = true;
    } else if (sku === 'nb_vip_pass_forever' && !save.adFreePass) {
      this.storage.activateVipPass(0);
      changed = true;
    } else if (sku === 'nb_concert_stage_pack' && !save.unlockedDecors.includes('woofer_speaker')) {
      this.storage.activateConcertPack(0);
      changed = true;
    } else if (sku === 'nb_season_pass_s1' && !save.seasonPassPremium) {
      this.storage.activateSeasonPass(0);
      changed = true;
    }
    if (changed) this.hud.renderLobby(false);
  }

  private async startBuiltinRun(trackId: string, mode: GameModeId, practice?:PracticeLoop): Promise<void> {
    const device = window.madhandDevice;
    if (this.preparing || this.fsm.isPlaying() || !this.auth.hasCompletedLogin()) return;
    if (device && !this.clock.getContext()) {
      device.loadFailed('unsupported');
      return;
    }
    const tracks = this.stageTour.getBuiltinTracks();
    const track = tracks.find(t => t.id === trackId) || tracks[0];
    const setLoading = (active: boolean) => {
      if (device) device.loading(active, track);
      else setTrackLoading(document.getElementById('stage-frame')!, active, track);
    };
    this.preparing = true;
    try {
      setLoading(true);
      if (!await this.auth.verifyPlay()) {
        this.returnToLobby();
        this.hud.requireLogin();
        return;
      }
      if (device && this.activeStage && this.activeStage.track.id !== trackId) {
        // Release both references before decoding a different stereo recording.
        this.activeStage = null;
        this.clock.releaseBuffer();
      }
      await this.prepareRun(trackId,mode,practice);
    } finally {
      this.preparing = false;
      setLoading(false);
    }
  }

  private async prepareRun(trackId: string, mode: GameModeId, practice?:PracticeLoop): Promise<void> {
    const tracks = this.stageTour.getBuiltinTracks();
    const targetTrack = tracks.find((t) => t.id === trackId) || tracks[0];
    if (!this.storage.isStageUnlocked(targetTrack.stageNo)) {
      this.hud.renderLobby(false);
      return;
    }
    const request = ++this.loadGeneration;
    const ctx = this.clock.ensureContext();
    this.clock.voices?.prepare();
    let loaded;
    try {
      loaded = await this.stageTour.loadBuiltinStage(ctx, trackId);
    } catch (error) {
      if (!window.madhandDevice) {this.hud.renderLobby(false);return;}
      if (request === this.loadGeneration) window.madhandDevice.loadFailed();
      return;
    }
    if (request !== this.loadGeneration) return;
    const notes = generateSekaiChartFromAudio(
      loaded.buffer,
      loaded.track.difficulty,
      loaded.track.seed,
      loaded.track.stageNo,
      loaded.grid,
      loaded.track.speedMult
    );
    const server=this.serverRank.getCached();
    if(practice && !server?.practice && !server?.locked && document.documentElement.dataset.edition!=='practice')return;
    const duration=loaded.buffer.duration/loaded.track.speedMult;
    if (practice && !(practice.start>=0 && practice.end<=duration+.01 && practice.end>=practice.start+3 &&
        practice.rate>=.7 && practice.rate<=1.2)) return;
    if(!practice && server?.locked) practice={start:0,end:duration,rate:1};
    if(this.settlement){
      await this.settlement;
      const p=this.auth.getProfile();
      await this.serverRank.fetchRank(trackId,p.userId,p.nickname);
      this.settlement=undefined;
    }
    if(request!==this.loadGeneration)return;
    const ranked=loaded.measured && !this.autoPlayDemo && !practice ?
      await this.serverRank.begin(loaded.track,mode,notes.length,this.auth.getProfile().userId) : null;
    if(request!==this.loadGeneration)return;
    if (!this.auth.hasCompletedLogin()) return;
    this.ranked=ranked;
    this.practice=practice;
    const playable=practice?notes.filter(n=>n.timeSec>=practice.start*loaded.track.speedMult &&
      n.endTimeSec<practice.end*loaded.track.speedMult):notes;
    this.beginStage({ track: loaded.track, buffer: loaded.buffer, grid: loaded.grid, notes:playable }, mode);
  }

  private beginStage(stage: ActiveSekaiStage, mode: GameModeId): void {
    if(!this.auth.hasCompletedLogin()) return;
    this.loadGeneration++;
    this.stopCalibrate();
    this.activeStage = stage;
    this.castCues.reset();
    this.perfectStreak.reset();
    this.lastTrackId = stage.track.id;
    this.activeMode = mode;
    this.timing = { count: 0, absoluteMs: 0, fast: 0, late: 0 };
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfects = 0;
    this.greats = 0;
    this.goods = 0;
    this.bads = 0;
    this.misses = 0;
    this.hp = MAX_HP;
    this.guard={shield:1,streak:0,used:false};
    this.recoveringUntil=0;
    this.revivesUsed = 0;
    this.endlessLap = 0;
    this.baseSpeedMult = stage.track.speedMult || 1.0;
    this.speedMult = this.baseSpeedMult*(this.practice?.rate??1);

    for (const n of stage.notes) {
      n.hit = false;
      n.missed = false;
      n.holding = false;
      n.holdCompleted = false;
      n.lastTickSec = n.timeSec;
    }

    this.fever.reset();
    this.input.setEnabled(true);
    this.clock.start(stage.buffer, (this.practice?.start??0)*this.baseSpeedMult, this.speedMult);
    this.fsm.transition('PLAYING');
    this.hud.showRunMode(this.practice?pick('구간 연습','Practice','練習')+' · '+this.practice.rate.toFixed(1)+'×':this.ranked?pick('시즌 랭킹','Ranked','ランキング'):'');
  }

  private async handleClaimFreeGems(): Promise<void> {
    const st = this.storage.getFreeGemStatus();
    if (!st.ok) return;
    const isVip = this.storage.getSave().adFreePass;
    const res = await this.billing.showRewardedAd('FREE_GEMS', isVip);
    if (res.ok && this.storage.claimFreeGemReward()) {
      this.sfx.playFeverStart();
      this.hud.renderLobby();
    }
  }

  private async handleBuyIap(sku: string): Promise<string> {
    const prod = IAP_PRODUCTS.find((p) => p.sku === sku);
    if (!prod) return missingItem;
    if ((prod.kind === 'VIP_PASS' || prod.kind === 'REMOVE_ADS') && this.storage.getSave().adFreePass) {
      return pick('이미 광고 제거 또는 VIP를 이용 중이에요.','You already have ad removal or VIP.','広告非表示またはVIPを利用中です。');
    }
    const res = await this.billing.purchaseProduct(prod);
    if (!res.ok) return res.message;
    if (prod.kind === 'VIP_PASS') {
      this.storage.activateVipPass(prod.gems);
    } else if (prod.kind === 'SEASON_PASS') {
      this.storage.activateSeasonPass(prod.gems);
    } else if (prod.kind === 'CONCERT_PACK') {
      this.storage.activateConcertPack(prod.gems);
    } else if (prod.kind === 'REMOVE_ADS') {
      this.storage.activateRemoveAds(prod.gems);
    } else {
      const credit = this.storage.creditGemPack(prod.gems);
      if (!credit) return pick('결제 후 젬을 저장하지 못했어요. 다시 결제하지 말고 주문 내역을 확인하세요.',
        'Gems could not be saved. Check your order before buying again.',
        '購入したジェムを保存できません。再購入せずに注文履歴をご確認ください。');
      const {isFirst, awarded} = credit;
      this.sfx.playFeverStart();
      return isFirst
        ? pick('첫 구매 2배 · ','First purchase ×2 · ','初回購入2倍 · ')+'+'+awarded.toLocaleString()+pick('젬',' gems','ジェム')
        : res.message;
    }
    this.sfx.playFeverStart();
    return res.message;
  }

  private handleBuyOrToggleDecor(decorId: StageDecorId): string {
    const spec = STAGE_DECORS.find((d) => d.id === decorId);
    if (!spec) return missingItem;
    const res = this.storage.buyOrToggleDecor(decorId, spec.priceGems);
    if (res.ok) this.sfx.playFeverStart();
    return locDecor(spec.id,spec.name,spec.desc).name+' · '+res.msg;
  }

  private handleBuyOrEquipNoteSkin(skinId: NoteSkinId): string {
    const spec = NOTE_SKINS.find((s) => s.id === skinId);
    if (!spec) return missingItem;
    const res = this.storage.buyOrEquipNoteSkin(skinId, spec.priceGems);
    if (res.ok) this.sfx.playFeverStart();
    return locNoteSkin(spec.id,spec.name,spec.desc).name+' · '+res.msg;
  }

  private handleBuyOrEquipHitSound(soundId: HitSoundPackId): string {
    const spec = HIT_SOUND_PACKS.find((s) => s.id === soundId);
    if (!spec) return missingItem;
    const res = this.storage.buyOrEquipHitSound(soundId, spec.priceGems);
    if (res.ok) {
      this.sfx.setSoundPack(soundId);
      this.sfx.playLanding('PERFECT', 5, false, 2);
    }
    return locHitSound(spec.id,spec.name,spec.desc).name+' · '+res.msg;
  }

  private handleBuyOrEquipHitEffect(effectId: HitEffectId): string {
    const spec = HIT_EFFECT_CATALOG.find((e) => e.id === effectId);
    if (!spec) return missingItem;
    const res = this.storage.buyOrEquipHitEffect(effectId, spec.priceGems);
    if (res.ok) this.hud.renderLobby();
    return locHitEffect(spec.id,spec.name,spec.desc).name+' · '+res.msg;
  }

  private handleBuyOrEquipBeamShape(beamId: BeamShapeId): string {
    const spec = BEAM_SHAPE_CATALOG.find((b) => b.id === beamId);
    if (!spec) return missingItem;
    const res = this.storage.buyOrEquipBeamShape(beamId, spec.priceGems);
    if (res.ok) this.hud.renderLobby();
    return locBeamShape(spec.id,spec.name,spec.desc).name+' · '+res.msg;
  }

  private handleBuyOrEquipTitle(titleId: ProfileTitleId): string {
    const spec = PROFILE_TITLE_CATALOG.find((t) => t.id === titleId);
    if (!spec) return missingItem;
    const res = this.storage.buyOrEquipTitle(titleId, spec.priceGems);
    if (res.ok) this.hud.renderLobby();
    return locTitle(spec.id,spec.label,spec.desc).name+' · '+res.msg;
  }

  private handleClaimSeasonTier(level: number, isPrem: boolean): string {
    const res = this.storage.claimSeasonTier(level, isPrem);
    if (res.ok) {
      this.sfx.setSoundPack(this.storage.getSave().equippedHitSound);
      this.sfx.playFeverStart();
    }
    return res.msg;
  }

  private recover(at:number):void {
    if (!this.activeStage || this.fsm.state!=='REVIVE_PROMPT') return;
    this.hp=MAX_HP;
    this.recoveringUntil=at;
    this.castCues.signal('revive');
    // Replay a short count-in without reopening or rewarding an already judged note.
    const resume=Math.max(0,at-1.2*this.speedMult);
    this.input.setEnabled(true);
    this.clock.start(this.activeStage.buffer,resume,this.speedMult);
    this.fsm.transition('PLAYING');
  }

  private onDeath(at:number,failure:FailureCause):void {
    if(!this.activeStage)return;
    this.clock.stop();
    const version=this.loadGeneration;
    const turn=this.revivesUsed+1;
    const run=this.ranked;
    const current=()=>version===this.loadGeneration && this.fsm.state==='REVIVE_PROMPT';
    this.hud.showSurvival({
      turn,progress:Math.min(1,at/this.activeStage.buffer.duration),failure,
      tickets:this.storage.getSave().reviveTickets,
      preview:turn<=GAME_CONFIG.MAX_REVIVES_PER_RUN?run?.quote(turn):undefined,
      accept:async (method,quotedCost)=>{
        if (!current() || turn>GAME_CONFIG.MAX_REVIVES_PER_RUN || this.revivesUsed!==turn-1) return false;
        if (method==='ticket') {
          if(run || !this.storage.consumeReviveTicket())return false;
        } else {
          if(!run || quotedCost===undefined)return false;
          await run.revive(turn,method,quotedCost);
          if(!current())return false;
        }
        this.revivesUsed=turn;
        this.recover(at);
        return true;
      },
      finish:()=>{if(current())this.finishRun(false);},
    });
  }

  private interruptBeat(chance:boolean,failure:FailureCause):void {
    const stage=this.activeStage;
    if(!stage || !this.fsm.isPlaying())return;
    const at=this.clock.pause();
    this.input.setEnabled(false);
    this.fsm.transition('REVIVE_PROMPT');
    if(!chance){this.onDeath(at,failure);return;}
    const version=this.loadGeneration;
    // Put the next subdivision at the centre of the 500ms recovery cue.
    const end=stage.grid.find(g=>g[0]/1000>at+.05*this.speedMult);
    const cueRate=Math.min(this.speedMult*.85,end?(end[0]/1000-at)*2:this.speedMult*.45);
    this.clock.start(stage.buffer,at,cueRate);
    this.hud.showLastChance(performance.now(),delta=>{
      if(version!==this.loadGeneration || this.fsm.state!=='REVIVE_PROMPT')return;
      this.ranked?.events.push([0,delta]);
      if(Math.abs(delta)<=53)this.recover(at);
      else this.onDeath(at,failure);
    });
  }

  private finishRun(cleared = true): void {
    this.clock.stop();
    this.input.setEnabled(false);

    const diffBonus =
      this.activeStage?.track.difficulty === 'HARDCORE' || this.activeStage?.track.difficulty === 'INSANE'
        ? 25
        : this.activeStage?.track.difficulty === 'HARD'
          ? 18
          : this.activeStage?.track.difficulty === 'NORMAL'
            ? 12
            : 8;
    const scoreGems = Math.min(25, Math.floor(this.score / 12000));
    const baseGems = (cleared ? 15 + diffBonus : 5) + scoreGems;
    const gemsEarned = this.autoPlayDemo || this.practice ? 0 : baseGems;
    this.storage.addGems(gemsEarned);
    if(!this.autoPlayDemo && !this.practice)this.storage.addSeasonXp(cleared ? 180 + diffBonus * 3 : 60);

    const trackId = this.activeStage?.track.id ?? 'st01_funky_overdrive';
    if (this.activeStage && !this.practice && !this.autoPlayDemo) {
      if (cleared && this.activeStage.track.stageNo > 0) {
        this.storage.markStageCleared(this.activeStage.track.stageNo);
      }
      this.storage.recordTrackResult(trackId, this.score, []);
    }

    const isFullCombo = cleared && this.goods === 0 && this.bads === 0 && this.misses === 0;
    const isAllPerfect = isFullCombo && this.greats === 0;

    this.settlement=cleared?this.ranked?.finish():undefined;
    this.ranked=null;
    this.fsm.transition('RESULT');
    this.bus.emit('run:complete', {
      trackId,
      cleared,
      score: this.score,
      maxCombo: this.maxCombo,
      perfects: this.perfects,
      greats: this.greats,
      goods: this.goods,
      bads: this.bads,
      misses: this.misses,
      isFullCombo,
      isAllPerfect,
      gemsEarned, settlement:this.settlement,
      timing: this.timing.count ? {
        meanErrorMs: Math.round(this.timing.absoluteMs / this.timing.count),
        fast: this.timing.fast,
        late: this.timing.late,
      } : null,
    });
  }

  private returnToLobby(): void {
    this.interrupted = false;
    this.loadGeneration++;
    this.clock.stop();
    this.input.setEnabled(false);
    this.fsm.transition('LOBBY');
  }

  private getAvailableShields(): number { return this.guard.shield; }

  private findClosestNoteInLane(lane: 0 | 1 | 2, songTime: number, maxWindowSec = 0.155): SekaiNote | null {
    if (!this.activeStage) return null;
    let best: SekaiNote | null = null;
    const windowSec = maxWindowSec * this.speedMult;
    let bestDiff = windowSec;
    for (const n of this.activeStage.notes) {
      if (n.hit || n.missed || n.lane !== lane) continue;
      const diff = Math.abs(n.timeSec - songTime);
      if (diff <= bestDiff) {
        bestDiff = diff;
        best = n;
      }
      if (n.timeSec > songTime + windowSec) break;
    }
    return best;
  }

  private handleLanePress(lane: 0 | 1 | 2, eventMs: number): void {
    if (!this.fsm.isPlaying() || !this.activeStage) return;
    const songTime = this.clock.getSongTimeSec(eventMs);
    const note = this.findClosestNoteInLane(lane, songTime, 0.155);
    if (!note) {
      const reason = explainRejectedPress(this.activeStage.notes, lane, songTime, this.speedMult);
      if (reason) this.bus.emit('input:feedback', { reason });
      return;
    }

    const signedMs = (songTime - note.timeSec) * 1000 / this.speedMult;
    const deltaMs = Math.abs(signedMs);
    // Keep the close-tap assist in the tour. Hardcore arrows are judged at the swipe itself.
    if (note.kind === 'FLICK' && (this.activeStage.track.difficulty === 'HARDCORE' || deltaMs > 65)) return;
    this.resolveNoteHit(note, signedMs);
  }

  private handleLaneFlick(lane: 0 | 1 | 2, eventMs: number): void {
    if (!this.fsm.isPlaying() || !this.activeStage) return;
    const songTime = this.clock.getSongTimeSec(eventMs);
    const note = this.findClosestNoteInLane(lane, songTime, 0.165);
    if (!note || note.kind !== 'FLICK') return;
    const signedMs = (songTime - note.timeSec) * 1000 / this.speedMult;
    this.resolveNoteHit(note, signedMs);
  }

  private creditHoldTicks(note: SekaiNote, songTime: number): void {
    const ticks = consumeHoldTicks(note, songTime);
    for (let i = 0; i < ticks; i++) {
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.score += Math.round(90 * this.fever.getMultiplier());
      this.fever.addGauge(2.5);
    }
  }

  private handleLaneRelease(lane: 0 | 1 | 2, eventMs: number): void {
    if (!this.fsm.isPlaying() || !this.activeStage) return;
    const songTime = this.clock.getSongTimeSec(eventMs);
    for (const n of this.activeStage.notes) {
      if (n.kind === 'HOLD' && n.holding && !n.holdCompleted && n.lane === lane) {
        this.creditHoldTicks(n, songTime);
        if (n.endTimeSec - songTime <= 0.15 * this.speedMult) {
          n.holding = false;
          n.holdCompleted = true;
          this.applyJudgment(n, 'PERFECT', 1.0, true, 5, 'EXACT');
        } else {
          n.holding = false;
          n.missed = true;
          this.applyJudgment(n, 'MISS', 0, false, -60, 'FAST', 'HOLD_RELEASE');
        }
      }
    }
  }

  private resolveNoteHit(note: SekaiNote, signedDeltaMs: number): void {
    const absDeltaMs = Math.abs(signedDeltaMs);
    const res = evaluateSekaiTiming(absDeltaMs);
    const bias: 'EXACT' | 'FAST' | 'LATE' =
      res.grade === 'PERFECT' ? 'EXACT' : signedDeltaMs < 0 ? 'FAST' : 'LATE';
    if (!this.autoPlayDemo) {
      this.timing.count++;
      this.timing.absoluteMs += absDeltaMs;
      if (bias === 'FAST') this.timing.fast++;
      if (bias === 'LATE') this.timing.late++;
    }
    note.hit = true;
    if (note.kind === 'HOLD' && res.keepsCombo) {
      note.holding = true;
      note.lastTickSec = note.timeSec;
    } else if (note.kind === 'HOLD') {
      note.missed = true;
    }
    this.applyJudgment(note, res.grade, res.scoreRatio, res.keepsCombo, res.hpDelta, bias, undefined, signedDeltaMs);
  }

  private applyJudgment(
    note: SekaiNote,
    grade: SekaiJudgeGrade,
    scoreRatio: number,
    keepsCombo: boolean,
    hpDelta: number,
    timingBias: 'EXACT' | 'FAST' | 'LATE',
    reason?: MissReason,
    timingMs?: number
  ): void {
    const tail=note.kind==='HOLD' && timingMs==null && note.hit;
    const delta=grade==='MISS'?1000:timingMs==null?0:Math.sign(timingMs)*Math.ceil(Math.abs(timingMs));
    this.ranked?.events.push([tail?-note.id:note.id,delta]);
    const call=this.perfectStreak.judge(grade,tail);
    if(call)this.clock.voices?.play(call);
    const safety=beatGuard(this.guard,grade);
    if(safety==='shield')this.castCues.signal('shieldBreak');
    else if(safety==='restore')this.castCues.signal('shieldRestore');
    else if(grade==='BAD'||grade==='MISS'||grade==='GOOD')this.castCues.signal('miss');
    else if(note.kind==='FLICK')this.castCues.signal('flick');
    else if(grade==='GREAT')this.castCues.signal('great');
    else if(this.combo===0||this.combo%8===4)this.castCues.signal('perfect');
    if (grade === 'MISS' || grade === 'BAD') {
      // A shield protects life and the live streak, never the training record or AP title.
      if (grade === 'BAD') this.bads++;
      else this.misses++;
      if (safety==='shield') {
        this.sfx.playFeverStart();
        this.renderer.triggerHit(note.lane, 'PERFECT', true, false, 0);
        this.bus.emit('shield:blocked', { remainShields: this.getAvailableShields() });
        return;
      }
      this.combo = 0;
      this.hp = Math.max(0, this.hp + hpDelta);
      this.fever.addGauge(-20);
      this.clock.triggerMissMuffle(this.activeStage?.track.bpm);
      this.sfx.playLanding('MISS', 0, false, note.lane + 1);
      this.renderer.triggerHit(note.lane, grade, false, false, 0);

      this.bus.emit('landing:judged', {
        grade,
        lane: note.lane,
        combo: 0,
        scoreDelta: 0,
        timingBias,
        timingMs,
        reason,
        isCritical: note.kind === 'CRITICAL',
        isFlick: note.kind === 'FLICK',
        isHold: note.kind === 'HOLD',
      });

      if(!this.practice){
        this.hp=0;
        this.interruptBeat(safety==='chance',reason ?? (timingBias === 'FAST' ? 'FAST' : 'LATE'));
      }
      return;
    }

    if (keepsCombo) {
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
    } else {
      this.combo = 0;
    }

    if (grade === 'PERFECT') this.perfects++;
    else if (grade === 'GREAT') this.greats++;
    else this.goods++;

    this.hp = Math.min(MAX_HP, this.hp + hpDelta);
    const kindMult = note.kind === 'CRITICAL' ? 2.0 : note.kind === 'FLICK' ? 1.5 : 1.0;
    const comboBonus = 1 + Math.min(1.0, this.combo * 0.01);
    const scoreDelta = Math.round(300 * scoreRatio * kindMult * comboBonus * this.fever.getMultiplier());
    this.score += scoreDelta;

    this.fever.addGauge(grade === 'PERFECT' ? 10 : grade === 'GREAT' ? 6 : 2);
    this.clock.triggerHitPunch(grade === 'PERFECT');
    this.sfx.playLanding(grade === 'PERFECT' ? 'PERFECT' : 'GREAT', this.combo, note.kind === 'FLICK',
      note.lane + 1, note.midi, this.speedMult, note.chordCount,
      this.storage.getSave().equippedRailEq, this.activeStage!.track.bpm * this.speedMult / this.baseSpeedMult, timingMs);
    this.renderer.triggerHit(note.lane, grade, note.kind === 'CRITICAL', note.kind === 'FLICK', scoreDelta);

    this.bus.emit('landing:judged', {
      grade,
      lane: note.lane,
      combo: this.combo,
      scoreDelta,
      timingBias,
      timingMs,
      isCritical: note.kind === 'CRITICAL',
      isFlick: note.kind === 'FLICK',
      isHold: note.kind === 'HOLD',
    });
    if(safety==='restore') this.hud.showShieldRestore();
  }

  private startCalibrate(): void {
    this.stopCalibrate();
    if (!this.clock.getContext()) { window.madhandDevice?.loadFailed('unsupported'); return; }
    this.calOffsets = [];
    this.calLastBeatMs = performance.now();
    this.sfx.playCalibTick();
    this.calIntervalId = window.setInterval(() => {
      this.calLastBeatMs = performance.now();
      this.sfx.playCalibTick();
    }, 500);
  }

  private stopCalibrate(): void {
    if (this.calIntervalId) {
      window.clearInterval(this.calIntervalId);
      this.calIntervalId = 0;
    }
  }

  private handleCalibrateTap(): number | null {
    if (!this.calIntervalId) return null;
    const now = performance.now();
    let deltaMs = now - this.calLastBeatMs;
    if (deltaMs > 250) deltaMs -= 500;
    this.calOffsets.push(deltaMs / 1000);
    if (this.calOffsets.length >= 4) {
      const avg = this.calOffsets.reduce((a, b) => a + b, 0) / this.calOffsets.length;
      const clamped = Math.max(
        GAME_CONFIG.SYNC_OFFSET_MIN_SEC,
        Math.min(GAME_CONFIG.SYNC_OFFSET_MAX_SEC, avg)
      );
      this.clock.setSyncOffset(clamped);
      this.storage.setSyncOffset(clamped);
      this.stopCalibrate();
      return clamped;
    }
    return null;
  }

  private getThemeColorHex(): number {
    const eq = this.storage.getSave().equippedSkin;
    return BALL_SKINS.find((s) => s.id === eq)?.color ?? 0x38bdf8;
  }

  private computeLiveRank(noteCount: number): { rank: 'D' | 'C' | 'B' | 'A' | 'S' | 'S+'; progress: number } {
    const targetS = Math.max(20000, noteCount * 420);
    const ratio = this.score / targetS;
    const rank: 'D' | 'C' | 'B' | 'A' | 'S' | 'S+' =
      ratio >= 1.2 ? 'S+' : ratio >= 0.92 ? 'S' : ratio >= 0.68 ? 'A' : ratio >= 0.45 ? 'B' : ratio >= 0.22 ? 'C' : 'D';
    return { rank, progress: Math.min(1, ratio) };
  }

  private loop(nowMs: number): void {
    const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    if (this.interrupted) {
      requestAnimationFrame(t => this.loop(t));
      return;
    }

    if (this.fsm.isPlaying() && this.activeStage) {
      this.updateGameplay(dtSec, nowMs, this.activeStage);
    } else {
      this.renderer.renderFrame(dtSec, {
        songTimeSec: 0,
        beat: 0,
        musicLevel: 0,
        playbackRate: 1,
        notes: [],
        heldLanes: [false, false, false],
        noteSpeed: this.storage.getSave().noteSpeed,
        feverActive: false,
        combo: 0,
        isAP: false,
        isFC: false,
        themeColorHex: this.getThemeColorHex(),
        noteSkin: this.storage.getSave().equippedNoteSkin,
        hitEffect: this.storage.getSave().equippedHitEffect,
        beamShape: this.storage.getSave().equippedBeamShape,
        lifeRatio: 1,
        stageNo: 1,
        accentHex: 0x38bdf8,
        secondaryHex: 0xa855f7,
        equippedDecors: this.storage.getSave().equippedDecors,
        isLobby: true,
      });
    }

    requestAnimationFrame((t) => this.loop(t));
  }

  private updateGameplay(dtSec: number, nowMs: number, stage: ActiveSekaiStage): void {
    this.fever.update(dtSec);
    const songTime = this.clock.tickFrame(nowMs);
    const duration = Math.max(1, stage.track.durationSec);

    if (this.practice && songTime>=this.practice.end*this.baseSpeedMult) {
      this.beginStage(stage,this.activeMode);
      return;
    }
    if (!this.practice && songTime >= duration - 0.15) {
      if (this.activeMode === 'OVERDRIVE_ENDLESS') {
        this.endlessLap++;
        this.speedMult = Math.min(this.baseSpeedMult * 1.25, this.baseSpeedMult + this.endlessLap * 0.05);
        for (const n of stage.notes) {
          n.hit = false;
          n.missed = false;
          n.holding = false;
          n.holdCompleted = false;
        }
        this.clock.start(stage.buffer, 0, this.speedMult);
        this.sfx.playFeverStart();
        return;
      }
      this.finishRun(true);
      return;
    }

    const demoHeld: [boolean, boolean, boolean] = [false, false, false];
    for (const n of stage.notes) {
      if (n.missed || n.holdCompleted) continue;

      // AutoPlay demo mode hits every note & holds every ribbon cleanly
      if (this.autoPlayDemo) {
        if (!n.hit && songTime >= n.timeSec) {
          this.resolveNoteHit(n, 8);
        }
        if (n.holding) demoHeld[n.lane] = true;
      }

      // Active HOLD ribbon ticking & completion
      if (n.kind === 'HOLD' && n.holding) {
        const laneStillHeld = songTime<this.recoveringUntil || this.autoPlayDemo || this.input.isLaneHeld(n.lane);
        if (!laneStillHeld && n.endTimeSec - songTime > 0.15 * this.speedMult) {
          n.holding = false;
          n.missed = true;
          this.applyJudgment(n, 'MISS', 0, false, -60, 'FAST', 'HOLD_RELEASE');
          if(!this.fsm.isPlaying())return;
          continue;
        }
        this.creditHoldTicks(n, songTime);
        if (songTime >= n.endTimeSec) {
          n.holding = false;
          n.holdCompleted = true;
          this.applyJudgment(n, 'PERFECT', 1.0, true, 8, 'EXACT');
          continue;
        }
        continue;
      }

      // Passed judgment window (+155ms) without hit -> MISS!
      if (!n.hit && songTime - n.timeSec > 0.155 * this.speedMult) {
        n.missed = true;
        this.applyJudgment(n, 'MISS', 0, false, -80, 'LATE', 'UNPLAYED');
        if (!this.fsm.isPlaying()) return;
      }
    }

    const heldLanes: [boolean, boolean, boolean] = this.autoPlayDemo
      ? demoHeld
      : this.input.getHeldLanes();
    const liveRank = this.computeLiveRank(stage.notes.length);
    const isFC = this.goods === 0 && this.bads === 0 && this.misses === 0;
    const isAP = isFC && this.greats === 0;

    let ghostDelta: number | null = null;
    if (this.activeMode === 'GHOST_RACE') {
      const targetScore = Math.max(12000, this.storage.getSave().highScores[stage.track.id] || 0);
      const expectedGhostScore = Math.round(targetScore * Math.min(1, songTime / duration));
      ghostDelta = Math.round(this.score - expectedGhostScore);
    }

    this.bus.emit('hud:update', {
      score: this.score,
      rank: liveRank.rank,
      rankProgress: liveRank.progress,
      combo: this.combo,
      maxCombo: this.maxCombo,
      progress: songTime / duration,
      feverGauge: this.fever.getGauge(),
      feverActive: this.fever.isActive(),
      life: this.hp,
      maxLife: MAX_HP,
      shields: this.getAvailableShields(),
      shieldCombo:this.guard.streak,
      speedMult: this.speedMult,
      bpm: Math.round(stage.track.bpm * this.speedMult / this.baseSpeedMult),
      audioSuspended: this.clock.isAudioSuspended(),
      ghostDelta,
    });

    const beat=beatAt(stage.grid,songTime);
    const bpm=stage.track.bpm*this.speedMult/this.baseSpeedMult;
    const save=this.storage.getSave();
    this.renderer.renderFrame(dtSec, {
      cast:save.showCast?{
        hero:save.hero,monster:save.monster||(stage.track.stageNo%2?16:15),dt:dtSec,
        ...this.castCues.sample(beat,bpm,this.combo,this.fever.isActive(),heldLanes.some(Boolean)),
      }:undefined,
      songTimeSec: songTime,
      songProgress: songTime / duration,
      beat,
      musicLevel: musicLevel(stage.buffer, songTime),
      grid: stage.grid,
      bpm,
      spectrum: readSpectrum(stage.buffer,songTime,this.speedMult,this.spectrum),
      performancePack: this.storage.getSave().equippedPerformancePack,
      railEq: this.storage.getSave().equippedRailEq,
      playbackRate: this.speedMult,
      notes: stage.notes,
      heldLanes,
      noteSpeed: this.storage.getSave().noteSpeed,
      feverActive: this.fever.isActive(),
      combo: this.combo,
      isAP,
      isFC,
      themeColorHex: this.getThemeColorHex(),
      noteSkin: this.storage.getSave().equippedNoteSkin,
      hitEffect: this.storage.getSave().equippedHitEffect,
      beamShape: this.storage.getSave().equippedBeamShape,
      lifeRatio: Math.max(0, Math.min(1, this.hp / MAX_HP)),
      stageNo: stage.track.stageNo,
      accentHex: stage.track.accentHex,
      secondaryHex: stage.track.secondaryHex,
      equippedDecors: this.storage.getSave().equippedDecors,
      isLobby: false,
    });
  }
}

void BALL_SKINS;
document.documentElement.lang = LANG;
document.title = GAME_NAME;
new NeonBounceSekaiApp();
requestAnimationFrame(() => document.getElementById('mh-boot')?.remove());
