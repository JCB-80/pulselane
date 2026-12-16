import { bindSongPicker } from './SongPicker';
import { jacket, profileChoices, stageBackdrop, titleMark } from './RecordArt';
import { catalog, departmentLinks, departments, type Department, type Shelf } from './Storefront';
import entranceStyles from './entrance.css?raw';
import storeStyles from './boutique.css?raw';
import recordStyles from './record.css?raw';
import { claimed, free, premium, premiumReward, saveFailed } from '../i18n/shop';
import {mountCastStudio,passCastNames,portrait} from './CastStudio';
import {castFinish} from '../gameplay/CastCues';
import { SekaiStageRenderer } from '../render/SekaiStageRenderer';
import { menuHead, insignia } from './MenuChrome';
import menuStyles from './menus.css?raw';
import frontstageStyles from './frontstage.css?raw';
import { leaguePanel, seasonOffers } from './LeaguePanel';
import { lastChance, survivalPanel, type ReviveView } from './SurvivalPanel';
import { dailyLimit, localBest, noClear, place, settling, stageName, tierName } from '../i18n/league';
import { accuracyPercent } from '../gameplay/LeagueRules';
import type { PracticeLoop } from '../services/ServerRankClient';
import { mountDecorStudio } from './StageStudio';
import { judgeFeedback, PRESS_LABELS } from '../gameplay/InputFeedback';
import type { PackPreview } from '../render/PerformancePreview';
import { mountEffectStudio } from './EffectStudio';
import { bindControls, icon, wordmark } from './ConsoleControls';
import leagueStyles from './league.css?raw';
import controlStyles from './controls.css?raw';
import {
  LANG,
  locHitSound,
  locNoteSkin,
  locShopItem,
  locTitle,
  pick,
} from '../i18n/i18n';
import {
  BALL_SKINS,
  BUILTIN_TRACKS,
  GAME_CONFIG,
  HARDCORE_START,
  HIT_SOUND_PACKS,
  NOTE_SKINS,
  PROFILE_TITLE_CATALOG,
  SEASON_PASS_TIERS,
  type RailEqId,
  type BeamShapeId,
  type GameModeId,
  type HitEffectId,
  type HitSoundPackId,
  type NoteSkinId,
  type ProfileTitleId,
  type StageDecorId,
  type TrackSpec,
} from '../config/gameConfig';
import type { EventBus, GameEventMap } from '../core/EventBus';
import type { GameStateId } from '../core/StateMachine';
import type { OfflineStorage } from '../services/OfflineStorage';
import type { ServerRankClient } from '../services/ServerRankClient';
import type { SocialAuthAdapter, SocialProvider } from '../services/SocialAuthAdapter';

export interface HudCallbacks {
  onPressControl: (strong: boolean) => void;
  onStartPlay: (trackId: string, mode: GameModeId) => void;
  onCustomAudioSelected: (file: File, mode: GameModeId) => void;
  onEquipOrBuySkin: (skinId: string, price: number) => boolean;
  onSyncOffsetChanged: (sec: number) => void;
  onSensitivityChanged: (val: number) => void;
  onStartCalibrateTick: () => void;
  onStopCalibrate: () => void;
  onCalibrateTap: () => number | null;
  onClaimVoluntaryReward: () => Promise<void> | void;
  onBuyIapProduct: (sku: string) => Promise<string>;
  onBuyOrToggleDecor: (decorId: StageDecorId) => string;
  onBuyOrEquipNoteSkin: (skinId: NoteSkinId) => string;
  onBuyOrEquipHitSound: (soundId: HitSoundPackId) => string;
  onBuyOrEquipHitEffect: (effectId: HitEffectId) => string;
  onPreviewPerformance: PackPreview;
  onPreviewRailEq: (id: RailEqId, bpm:number) => void;
  onBuyOrEquipBeamShape: (beamId: BeamShapeId) => string;
  onBuyOrEquipTitle: (titleId: ProfileTitleId) => string;
  onClaimSeasonTier: (level: number, isPrem: boolean) => string;
  onPractice:(track:string,mode:GameModeId,loop:PracticeLoop)=>void;
  onReturnLobby: () => void;
  onPlayAgain: () => void;
}

export class MobileHudOverlay {
  private selectedMode: GameModeId = 'STAGE_TOUR';
  private selectedTrackId: string = BUILTIN_TRACKS[0].id;
  private tourTrackId: string = BUILTIN_TRACKS[0].id;
  private activeModal: 'NONE' | 'SKIN' | 'SHOP' | 'PASS' | 'SETTINGS' | 'AUTH' | 'RANK' = 'NONE';
  private rankTimer=0;
  private shelf: Shelf = 'packs';
  private buying = false;
  private choosingProfile = false;
  private fromShop = false;
  private shopReturn?: {tab: Department; top: number; expanded: boolean};
  private decorTab: Department = 'DECORS';
  private shopNotice = '';
  private judgeTimer = 0;

  private lobbyEl!: HTMLDivElement;
  private loginEl!: HTMLDivElement;
  private ingameEl!: HTMLDivElement;
  private modalEl!: HTMLDivElement;
  private reviveEl!: HTMLDivElement;
  private resultEl!: HTMLDivElement;

  private scoreValEl!: HTMLElement;
  private rankBadgeEl!: HTMLElement;
  private rankFillEl!: HTMLElement;
  private comboValEl!: HTMLElement;
  private judgeEl!: HTMLElement;
  private progressFillEl!: HTMLElement;
  private feverFillEl!: HTMLElement;
  private feverLabelEl!: HTMLElement;
  private lifeFillEl!: HTMLElement;
  private lifeLabelEl!: HTMLElement;
  private ghostPillEl!: HTMLElement;
  private speedPillEl!: HTMLElement;
  private shieldPillEl!: HTMLElement;
  private audioUnlockBtn!: HTMLButtonElement;
  private swipeHintEl!: HTMLElement;

  constructor(
    private readonly root: HTMLElement,
    private readonly bus: EventBus,
    private readonly storage: OfflineStorage,
    private readonly auth: SocialAuthAdapter,
    private readonly serverRank: ServerRankClient,
    private readonly cb: HudCallbacks
  ) {
    this.injectStyles();
    this.buildDom();
    bindControls(this.root, this.cb.onPressControl);
    this.bindBus();
    this.renderLobby(false);
    if (!this.auth.hasCompletedLogin()) {
      this.renderLoginGate();
    } else {
      void this.syncServerRank();
    }
  }

  private async syncServerRank(): Promise<void> {
    const profile = this.auth.getProfile();
    const snap = await this.serverRank.fetchRank(this.selectedTrackId, profile.userId, profile.nickname);
    if (snap) this.storage.restoreServerCosmetics(snap.unlocks);
    if ((snap || this.lobbyEl.querySelector('[data-server-online]')) && !this.lobbyEl.classList.contains('nb-hidden') && this.auth.hasCompletedLogin()) {
      this.renderLobby(false);
    }
  }

  private injectStyles(): void {
    const style = document.createElement('style');
    style.textContent = `
      .nb-layer { position: absolute; inset: 0; pointer-events: none; display: flex; flex-direction: column; }
      .nb-hidden { display: none !important; }
      .nb-glass { background: rgba(10, 14, 34, 0.78); backdrop-filter: blur(14px); border: 1px solid rgba(56, 189, 248, 0.28); border-radius: 16px; }
      @keyframes nb-shimmer {
        0% { background-position: 0% 50%; }
        50% { background-position: 100% 50%; }
        100% { background-position: 0% 50%; }
      }
      @keyframes nb-disc-spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
      @keyframes nb-confetti-fall {
        0% { transform: translateY(-10vh) rotate(0deg) scale(0.9); opacity: 1; }
        85% { opacity: 0.95; }
        100% { transform: translateY(105vh) rotate(640deg) scale(1); opacity: 0; }
      }
      @keyframes nb-rank-stamp {
        0% { transform: scale(2.4) rotate(-18deg); opacity: 0; }
        55% { transform: scale(0.88) rotate(5deg); opacity: 1; }
        80% { transform: scale(1.06) rotate(-2deg); opacity: 1; }
        100% { transform: scale(1) rotate(0deg); opacity: 1; }
      }
      @keyframes nb-star-pop {
        0% { transform: scale(0) rotate(-35deg); opacity: 0; }
        65% { transform: scale(1.35) rotate(8deg); opacity: 1; }
        100% { transform: scale(1) rotate(0deg); opacity: 1; }
      }
      .nb-confetti-wrap { position: fixed; inset: 0; overflow: hidden; pointer-events: none; z-index: 0; }
      .nb-confetti { position: absolute; top: -16px; width: 9px; height: 15px; border-radius: 3px; animation: nb-confetti-fall linear infinite; box-shadow: 0 0 8px currentColor; }
      .nb-res-card { position: relative; z-index: 1; text-align: center; overflow: hidden; background: linear-gradient(160deg, rgba(14,22,52,0.92), rgba(28,12,48,0.92)) !important; border: 1.5px solid rgba(244,114,182,0.58) !important; box-shadow: 0 0 40px rgba(56,189,248,0.28), 0 0 70px rgba(236,72,153,0.22), inset 0 1px 0 rgba(255,255,255,0.25); }
      .nb-res-card::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 4px; background: linear-gradient(90deg,#22d3ee,#f472b6,#fde047,#34d399,#22d3ee); background-size: 200% 100%; animation: nb-shimmer 3s linear infinite; }
      .nb-rank-emblem-wrap { position: relative; width: 92px; height: 92px; margin: 4px auto 2px; display: flex; align-items: center; justify-content: center; }
      .nb-rank-sunburst { position: absolute; inset: -14px; border-radius: 50%; background: conic-gradient(from 0deg, rgba(250,204,21,0.35), transparent 22deg, rgba(56,189,248,0.32) 45deg, transparent 67deg, rgba(244,114,182,0.35) 90deg, transparent 112deg, rgba(250,204,21,0.35) 135deg, transparent 157deg, rgba(56,189,248,0.32) 180deg, transparent 202deg, rgba(244,114,182,0.35) 225deg, transparent 247deg, rgba(250,204,21,0.35) 270deg, transparent 292deg, rgba(56,189,248,0.32) 315deg, transparent 337deg); animation: nb-disc-spin 9s linear infinite; filter: blur(1px); }
      .nb-rank-stamp { position: relative; z-index: 1; width: 78px; height: 78px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 38px; font-weight: 900; font-style: italic; color: #fff; border: 3px solid rgba(255,255,255,0.8); animation: nb-rank-stamp 520ms cubic-bezier(.18,.9,.3,1.15) forwards; text-shadow: 0 3px 12px rgba(0,0,0,0.6); }
      .nb-res-stars { display: flex; justify-content: center; gap: 8px; margin: 2px 0 4px; font-size: 24px; }
      .nb-res-star { display: inline-block; opacity: 0; animation: nb-star-pop 420ms cubic-bezier(.18,.95,.3,1.25) forwards; filter: drop-shadow(0 0 10px rgba(250,204,21,0.75)); }
      .nb-res-pills { display: flex; justify-content: center; flex-wrap: wrap; gap: 6px; margin: 2px 0; }
      .nb-res-pill { padding: 4px 9px; border-radius: 999px; font-size: 11px; font-weight: 900; background: rgba(15,23,42,0.78); border: 1px solid rgba(148,163,184,0.32); }
      .nb-pill { pointer-events: auto; background: rgba(10,16,38,0.82); border: 1px solid rgba(148,163,184,0.34); color: #f8fafc; border-radius: 999px; padding: 4px 9px; font-size: 11px; font-weight: 800; white-space: nowrap; }
      .nb-sec-btn { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; min-height: 44px; line-height: 1.2; text-align: center; padding: 12px 10px; border-radius: 14px; background: rgba(15,23,42,0.84); color: #f1f5f9; border: 1px solid rgba(148,163,184,0.34); font-size: 13px; font-weight: 800; backdrop-filter: blur(8px); }
      .nb-shop-btn { background: linear-gradient(135deg, rgba(250,204,21,0.28), rgba(244,63,94,0.26)); border-color: rgba(250,204,21,0.65); color: #fef08a; }
      .nb-shop-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 11px; border-radius: 12px; background: rgba(30,41,59,0.78); border: 1px solid rgba(148,163,184,0.22); text-align: left; }
      .nb-shop-row.vip { background: linear-gradient(135deg, rgba(250,204,21,0.2), rgba(244,63,94,0.18)); border-color: rgba(250,204,21,0.65); }
      .nb-buy-pill { padding: 7px 11px; border-radius: 10px; background: linear-gradient(135deg,#38bdf8,#818cf8); color: #0f172a; font-size: 11px; font-weight: 900; white-space: nowrap; flex-shrink: 0; }
      .nb-buy-pill.gold { background: linear-gradient(135deg,#facc15,#f97316); color: #0f172a; }
      .nb-shield-pill { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 900; background: rgba(56,189,248,0.24); border: 1px solid rgba(56,189,248,0.6); color: #bae6fd; }
      .nb-reward-strip { margin-top: 8px; width: 100%; padding: 9px; border-radius: 12px; background: rgba(250,204,21,0.14); border: 1px solid rgba(250,204,21,0.45); color: #fde047; font-size: 11px; font-weight: 800; }
      /* In-game HUD */
      .nb-ingame { justify-content: space-between; padding: max(26px, env(safe-area-inset-top)) 14px max(20px, env(safe-area-inset-bottom)); }
      .nb-prog-bar { height: 5px; border-radius: 99px; background: rgba(255,255,255,0.14); overflow: hidden; margin-bottom: 10px; }
      .nb-prog-fill { height: 100%; width: 0%; background: linear-gradient(90deg,#38bdf8,#f472b6,#facc15); }
      .nb-hud-top { display: flex; justify-content: space-between; align-items: flex-start; }
      .nb-score { font-size: 28px; font-weight: 900; line-height: 1; text-shadow: 0 0 18px rgba(56,189,248,0.65); }
      .nb-rank-row { display: flex; align-items: center; gap: 6px; margin-top: 5px; }
      .nb-rank-chip { font-size: 11px; font-weight: 900; padding: 2px 7px; border-radius: 6px; background: linear-gradient(135deg,#38bdf8,#a855f7); color: #fff; min-width: 26px; text-align: center; }
      .nb-rank-bar { width: min(96px, 23vw, 13dvh); height: 6px; border-radius: 99px; background: rgba(15,23,42,0.85); border: 1px solid rgba(148,163,184,0.3); overflow: hidden; }
      .nb-rank-fill { height: 100%; width: 0%; background: linear-gradient(90deg,#38bdf8,#f472b6,#fde047); }
      /* The sphere owns the visible count. Keep a text equivalent for VoiceOver. */
      .nb-combo { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; }
      .nb-run-mode:empty { display:none; }
      .nb-fever-wrap { width: min(140px, 36vw, 20dvh); }
      .nb-fever-label { font-size: 10px; font-weight: 900; color: #38bdf8; text-align: right; margin-bottom: 4px; }
      .nb-fever-bar { height: 8px; border-radius: 99px; background: rgba(15,23,42,0.85); border: 1px solid rgba(56,189,248,0.45); overflow: hidden; }
      .nb-fever-fill { height: 100%; width: 0%; background: linear-gradient(90deg,#38bdf8,#f472b6,#facc15); }
      .nb-life-label { font-size: 10px; font-weight: 900; color: #34d399; text-align: right; margin: 5px 0 3px; }
      .nb-life-bar { height: 7px; border-radius: 99px; background: rgba(15,23,42,0.85); border: 1px solid rgba(52,211,153,0.45); overflow: hidden; }
      .nb-life-fill { height: 100%; width: 100%; background: linear-gradient(90deg,#38bdf8,#34d399); transition: width .18s ease-out, background .2s; }
      @keyframes nb-judge-pop-a {
        from { transform: scale(.91) translateY(4px); }
        42% { transform: scale(1.07); }
        to { transform: scale(1); }
      }
      @keyframes nb-judge-pop-b {
        from { transform: scale(.91) translateY(4px); }
        42% { transform: scale(1.07); }
        to { transform: scale(1); }
      }
      .nb-judge {
        position: absolute; top: 86%; left: 0; right: 0; margin-inline: auto;
        width: max-content; max-width: 96%; padding: 2px 10px; text-align: center;
        white-space: nowrap; word-break: keep-all; font-size: clamp(15px, min(5.2vw, 2.9dvh), 27px);
        line-height: 1.12; font-weight: 900; font-style: italic; letter-spacing: .55px; opacity: 0;
        transition: opacity .10s ease-out; pointer-events: none; paint-order: stroke fill;
        -webkit-text-stroke: 3px #100e26; text-shadow: 0 2px 4px #020417, 0 0 10px #08061c;
      }
      .nb-judge.show { opacity: 1; }
      .nb-judge.pop-a { animation: nb-judge-pop-a 160ms ease-out; }
      .nb-judge.pop-b { animation: nb-judge-pop-b 160ms ease-out; }
      .nb-judge.crit { letter-spacing: .9px; }
      @media (prefers-reduced-motion: reduce) {
        .nb-judge.pop-a, .nb-judge.pop-b { animation: none; transition: none; }
      }
      .nb-mode-pills { display: flex; justify-content: center; gap: 6px; margin-top: 4px; }
      .nb-mode-pills > div { white-space: nowrap; word-break: keep-all; }
      .nb-ghost-pill { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; background: rgba(168,85,247,0.28); border: 1px solid rgba(192,132,252,0.55); color: #f3e8ff; }
      .nb-speed-pill { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 900; background: rgba(250,204,21,0.22); border: 1px solid rgba(250,204,21,0.6); color: #fef08a; }
      .nb-action-banner { align-self: center; min-width: 190px; padding: 7px 14px; border-radius: 14px; background: rgba(15,23,42,0.82); border: 1.5px solid #c084fc; text-align: center; font-size: 12px; font-weight: 900; color: #f5d0fe; box-shadow: 0 0 18px rgba(192,132,252,0.45); }
      .nb-action-banner.warn { border-color: #fb7185; color: #fda4af; box-shadow: 0 0 18px rgba(244,63,94,0.5); }
      .nb-action-banner.jump { border-color: #facc15; color: #fef08a; box-shadow: 0 0 18px rgba(250,204,21,0.55); }
      .nb-hold-bar { height: 6px; border-radius: 99px; background: rgba(255,255,255,0.16); overflow: hidden; margin-top: 5px; }
      .nb-hold-fill { height: 100%; width: 0%; background: linear-gradient(90deg,#c084fc,#38bdf8,#facc15); transition: width .06s linear; }
      .nb-swipe-hint { align-self: center; max-width: calc(100% - 24px); padding: 7px 11px; border-radius: 12px; background: rgba(8,15,30,0.94); border: 1px solid #7dd3fc; font-size: clamp(11px, 3.3vw, 13px); font-weight: 800; line-height: 1.25; text-align: center; color: #f0f9ff; margin-bottom: 0; pointer-events: none; word-break: keep-all; overflow-wrap: break-word; }
      .nb-swipe-hint strong { display: block; }
      .nb-swipe-hint small { display: block; margin-top: 3px; color: #bae6fd; font-size: 0.87em; }
      /* Leave the LED display clear for the count-in even on a 320 × 568 stage. */
      @media (max-height: 760px) {
        .nb-ingame { padding: max(10px, env(safe-area-inset-top)) 12px max(10px, env(safe-area-inset-bottom)); }
        .nb-prog-bar { height: 4px; margin-bottom: 6px; }
        .nb-score { font-size: 22px; }
        .nb-rank-row { margin-top: 2px; }
        .nb-mode-pills { gap: 4px; margin-top: 1px; }
        .nb-mode-pills > * { padding: 2px 6px; font-size: 10px; }
      }
      /* Modal Backdrop */
      .nb-modal-bg { pointer-events: auto; background: rgba(2,6,23,0.82); backdrop-filter: blur(8px); align-items: center; justify-content: center; padding: 18px; z-index: 20; }
      .nb-card { width: 100%; max-width: 380px; padding: 18px; color: #f8fafc; display: flex; flex-direction: column; gap: 12px; }
      .nb-card > * { flex-shrink: 0; }
      .nb-card h3 { font-size: 18px; font-weight: 900; }
      .nb-revive-prompt .nb-play-btn { font-size: clamp(12px, 3.6vw, 15px); }
      .nb-failure-reason { padding: 9px 10px; border-radius: 10px; background: rgba(244,63,94,0.12); color: #fecdd3; font-size: 12px; line-height: 1.45; word-break: keep-all; }
      #nb-buy-spass { font-size: clamp(9px, 2.65vw, 11px) !important; }
      .nb-skin-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .nb-skin-item { padding: 12px 10px; border-radius: 14px; background: rgba(30,41,59,0.8); border: 1px solid rgba(148,163,184,0.25); color: #fff; text-align: center; }
      .nb-skin-item.equipped { border-color: #38bdf8; box-shadow: 0 0 14px rgba(56,189,248,0.45); }
      .nb-swatch { width: 34px; height: 34px; border-radius: 50%; margin: 0 auto 6px; box-shadow: 0 0 16px currentColor; }
      .nb-slider-row { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #cbd5e1; }
      .nb-slider-row input { width: 100%; accent-color: #38bdf8; }
      .nb-stat-grid { display: grid; grid-template-columns: repeat(3,1fr); gap: 8px; text-align: center; }
      .nb-stat-box { background: rgba(30,41,59,0.75); border-radius: 12px; padding: 10px 6px; }
      .nb-stat-num { font-size: 18px; font-weight: 900; }
      .nb-stat-lbl { font-size: 10px; color: #94a3b8; margin-top: 2px; }
      .nb-res-card { max-height: 100%; overflow-y: auto; touch-action: pan-y; }
      .nb-res-card .nb-stat-box { padding: 8px 1px; }
      .nb-studio { max-height: 88dvh; overflow-y: auto; touch-action: pan-y; }
      .nb-studio .nb-tab { padding: 7px 1px; }
      .nb-studio h3 { font-size: clamp(14px, 4.1vw, 17px); word-break: keep-all; }
      .nb-fx { display: grid; grid-template-columns: minmax(0,1fr); gap: 8px; text-align: left; word-break: keep-all; }
      .nb-fx-header, .nb-fx-offer { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .nb-fx-header { color: #ffe3ad; font-size: 11px; letter-spacing: 1px; }
      .nb-fx-header button, .nb-fx-hint button { background: transparent; padding: 6px; color: #b9ebff; font-size: 11px; font-weight: 700; }
      .nb-fx-stage { border-radius: 12px; overflow: hidden; background: linear-gradient(#09091c80, #0c081d21), url('./art/sunset-arena.png') center 24% / cover #130c28; }
      .nb-fx-stage canvas { display: block; width: 100%; height: auto; }
      .nb-fx-options { display: grid; grid-template-columns: repeat(5,minmax(0,1fr)); gap: 3px; }
      .nb-fx-options button { font-size: 11px; font-weight: 800; padding: 9px 0; border-radius: 8px; background: #20233d; color: #ced6eb; }
      .nb-fx-options button[aria-pressed=true] { background: #ffdb9f; color: #271a34; }
      .nb-fx-offer { min-height: 52px; font-size: 14px; }
      .nb-fx-offer p { font-size: 11px; line-height: 1.4; color: #c7d3e6; margin-top: 3px; }
      .nb-fx-offer button { min-height: 36px; }
      .nb-fx-offer button:disabled { color: #a4fbd8; background: #105042; cursor: default; }
      .nb-fx-hint { color: #ffe3ad; font-size: 10.5px; line-height: 1.45; }
      .nb-fx-hint button { margin-left: 6px; text-decoration: underline; }
      @media (max-height: 660px), (max-width: 340px) {
        .nb-studio { gap: 8px; padding: 11px; }
        .nb-res-card { gap: 6px; padding: 10px; }
        .nb-res-card .nb-stat-lbl { font-size: 9px; }
      }
    `;
    style.textContent += controlStyles+'\n'+leagueStyles+'\n'+menuStyles+'\n'+frontstageStyles;
    style.textContent += [entranceStyles,storeStyles,recordStyles].join('\n');
    document.head.appendChild(style);
  }

  private buildDom(): void {
    this.root.innerHTML = '';
    this.root.lang = LANG;

    this.lobbyEl = document.createElement('div');
    this.lobbyEl.className = 'nb-layer nb-lobby';
    this.root.appendChild(this.lobbyEl);

    this.ingameEl = document.createElement('div');
    this.ingameEl.className = 'nb-layer nb-ingame nb-hidden';
    this.ingameEl.innerHTML = `
      <div>
        <div class="nb-prog-bar"><div class="nb-prog-fill" id="nb-prog-fill"></div></div>
        <div class="nb-hud-top">
          <div>
            <div class="nb-score" id="nb-score">0</div>
            <div class="nb-rank-row">
              <span class="nb-rank-chip" id="nb-rank-chip">D</span>
              <div class="nb-rank-bar"><div class="nb-rank-fill" id="nb-rank-fill"></div></div>
            </div>
            <div class="nb-combo" id="nb-combo">READY</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <div class="nb-fever-wrap">
              <div class="nb-fever-label" id="nb-fever-label">FEVER 0%</div>
              <div class="nb-fever-bar"><div class="nb-fever-fill" id="nb-fever-fill"></div></div>
              <div class="nb-life-label" id="nb-life-label">${pick('실드 준비','Shield ready','シールド有効')}</div>
              <div class="nb-life-bar"><div class="nb-life-fill" id="nb-life-fill"></div></div>
            </div>
            <button class="nb-btn nb-pill" id="nb-exit-btn" aria-label="${pick('나가기','Exit','戻る')}">${icon('close')}</button>
          </div>
        </div>
        <div class="nb-mode-pills">
          <div class="nb-ghost-pill nb-hidden" id="nb-ghost-pill"></div>
          <span class="nb-run-mode"></span>
          <div class="nb-speed-pill nb-hidden" id="nb-speed-pill"></div>
          <div class="nb-shield-pill nb-hidden" id="nb-shield-pill"></div>
          <button class="nb-btn nb-speed-pill nb-hidden" id="nb-audio-unlock" style="background:rgba(244,63,94,0.85);border-color:#fda4af;color:#fff;">${pick('소리 켜기','Enable sound','音をオン')}</button>
        </div>
      </div>
      <div class="nb-judge" id="nb-judge">PERFECT</div>
      <div class="nb-swipe-hint" id="nb-swipe-hint"><strong>흰 선에 맞춰 같은 칸을 탭</strong><small>연결은 동시에, 긴 노트는 끝까지, 화살표는 밀기</small></div>
    `;
    this.root.appendChild(this.ingameEl);

    this.scoreValEl = this.ingameEl.querySelector('#nb-score')!;
    this.rankBadgeEl = this.ingameEl.querySelector('#nb-rank-chip')!;
    this.rankFillEl = this.ingameEl.querySelector('#nb-rank-fill')!;
    this.comboValEl = this.ingameEl.querySelector('#nb-combo')!;
    this.judgeEl = this.ingameEl.querySelector('#nb-judge')!;
    this.progressFillEl = this.ingameEl.querySelector('#nb-prog-fill')!;
    this.feverFillEl = this.ingameEl.querySelector('#nb-fever-fill')!;
    this.feverLabelEl = this.ingameEl.querySelector('#nb-fever-label')!;
    this.lifeFillEl = this.ingameEl.querySelector('#nb-life-fill')!;
    this.lifeLabelEl = this.ingameEl.querySelector('#nb-life-label')!;
    this.ghostPillEl = this.ingameEl.querySelector('#nb-ghost-pill')!;
    this.speedPillEl = this.ingameEl.querySelector('#nb-speed-pill')!;
    this.shieldPillEl = this.ingameEl.querySelector('#nb-shield-pill')!;
    this.audioUnlockBtn = this.ingameEl.querySelector('#nb-audio-unlock')!;
    this.swipeHintEl = this.ingameEl.querySelector('#nb-swipe-hint')!;
    this.ingameEl.querySelector('#nb-exit-btn')!.addEventListener('click', () => {
      this.cb.onReturnLobby();
    });

    this.modalEl = document.createElement('div');
    this.modalEl.className = 'nb-layer nb-modal-bg nb-hidden';
    this.modalEl.addEventListener('keydown',e=>{
      if(e.key==='Escape' && !e.isComposing)this.closeModal();
    });
    this.root.appendChild(this.modalEl);

    this.loginEl = document.createElement('div');
    this.loginEl.className = 'nb-layer nb-modal-bg nb-login nb-hidden';
    this.root.appendChild(this.loginEl);

    this.reviveEl = document.createElement('div');
    this.reviveEl.className = 'nb-layer nb-modal-bg nb-revive-prompt nb-hidden';
    this.root.appendChild(this.reviveEl);

    this.resultEl = document.createElement('div');
    this.resultEl.className = 'nb-layer nb-modal-bg nb-hidden';
    this.root.appendChild(this.resultEl);
  }

  private bindBus(): void {
    this.bus.on('state:changed', ({ to }) => this.applyState(to));

    let lastHudDrawMs = 0;
    let lastScore = -1;
    let lastCombo = -1;
    let lastLifePct = -1;
    this.bus.on('hud:update', (u) => {
      const now = performance.now();
      const lifePct = u.shields?100:Math.round(u.shieldCombo/30*100);
      const importantChange = u.score !== lastScore || u.combo !== lastCombo || lifePct !== lastLifePct;
      if (!importantChange && now - lastHudDrawMs < 55) return;
      lastHudDrawMs = now;

      if (u.score !== lastScore) {
        lastScore = u.score;
        this.scoreValEl.textContent = u.score.toLocaleString();
      }
      this.rankBadgeEl.textContent = u.rank;
      this.rankFillEl.style.width = `${Math.round(u.rankProgress * 100)}%`;
      this.rankBadgeEl.style.background =
        u.rank === 'S+' || u.rank === 'S'
          ? 'linear-gradient(135deg,#facc15,#f97316)'
          : u.rank === 'A'
            ? 'linear-gradient(135deg,#f472b6,#a855f7)'
            : 'linear-gradient(135deg,#38bdf8,#818cf8)';
      if (u.combo !== lastCombo) {
        lastCombo = u.combo;
        this.comboValEl.textContent = u.combo > 1 ? `${u.combo} COMBO` : 'READY';
      }
      this.progressFillEl.style.width = `${Math.min(100, Math.max(0, u.progress * 100)).toFixed(1)}%`;
      this.feverFillEl.style.width = `${Math.min(100, Math.max(0, u.feverGauge)).toFixed(0)}%`;
      this.feverLabelEl.textContent = u.feverActive ? 'OVERDRIVE ×2' : `FEVER ${Math.round(u.feverGauge)}%`;
      this.feverLabelEl.style.color = u.feverActive ? '#facc15' : '#38bdf8';

      if (lifePct !== lastLifePct) {
        lastLifePct = lifePct;
        this.lifeFillEl.style.width = `${lifePct}%`;
        this.lifeLabelEl.textContent = u.shields?pick('실드 준비','Shield ready','シールド有効'):pick('실드 ','Shield ','シールド ')+u.shieldCombo+'/30';
        if (lifePct <= 25) {
          this.lifeLabelEl.style.color = '#fb7185';
          this.lifeFillEl.style.background = 'linear-gradient(90deg,#f43f5e,#fb7185)';
        } else if (lifePct <= 50) {
          this.lifeLabelEl.style.color = '#facc15';
          this.lifeFillEl.style.background = 'linear-gradient(90deg,#f59e0b,#facc15)';
        } else {
          this.lifeLabelEl.style.color = '#34d399';
          this.lifeFillEl.style.background = 'linear-gradient(90deg,#38bdf8,#34d399)';
        }
      }

      if (u.ghostDelta !== null) {
        this.ghostPillEl.classList.remove('nb-hidden');
        this.ghostPillEl.textContent =
          pick('목표 대비 ','Pace ','目標差 ')+(u.ghostDelta>0?'+':'')+u.ghostDelta;
      } else {
        this.ghostPillEl.classList.add('nb-hidden');
      }

      this.speedPillEl.classList.remove('nb-hidden');
      const tempoLabel = `${u.bpm} BPM`;
      if (this.speedPillEl.textContent !== tempoLabel) this.speedPillEl.textContent = tempoLabel;

      if (u.shields > 0) {
        this.shieldPillEl.classList.remove('nb-hidden');
        this.shieldPillEl.textContent = `🛡️ x${u.shields}`;
      } else {
        this.shieldPillEl.classList.add('nb-hidden');
      }

      this.audioUnlockBtn.classList.toggle('nb-hidden', !u.audioSuspended);

      const hintUntil = this.selectedTrackId === 'st01_funky_overdrive' ? 0.042 : 0.08;
      if (u.progress > hintUntil) {
        this.swipeHintEl.style.opacity = '0';
      } else {
        this.swipeHintEl.style.opacity = '1';
      }
    });

    this.bus.on('input:feedback', ({ reason }) => {
      const colors = { FAST: '#fbbf24', LATE: '#c4b5fd', WRONG_LANE: '#67e8f9' } as const;
      this.showJudgePopup(PRESS_LABELS[reason], colors[reason], 580);
    });

    this.bus.on('landing:judged', ({ grade, isCritical, isFlick, timingBias, timingMs, reason }) => {
      const label =
        grade === 'PERFECT'
          ? isCritical
            ? '★ CRITICAL PERFECT'
            : isFlick
              ? '▲ FLICK PERFECT'
              : 'PERFECT'
          : judgeFeedback(grade, timingBias, reason);
      const color =
        grade === 'PERFECT'
          ? isCritical
            ? '#fde047'
            : '#38bdf8'
          : grade === 'GREAT'
            ? '#f472b6'
            : grade === 'GOOD'
              ? '#34d399'
              : grade === 'BAD'
                ? '#c084fc'
                : '#fb7185';
      const error = timingMs != null && timingBias !== 'EXACT' ? ` ${Math.round(Math.abs(timingMs))} ms` : '';
      this.showJudgePopup(label + error, color);
    });

    this.bus.on('shield:blocked', ({ remainShields }) => {
      this.shieldPillEl.classList.toggle('nb-hidden', remainShields <= 0);
      if (remainShields > 0) this.shieldPillEl.textContent = `🛡️ x${remainShields}`;
      this.ingameEl.classList.remove('nb-shattered');
      void this.ingameEl.offsetWidth;
      this.ingameEl.classList.add('nb-shattered');
      this.showJudgePopup(pick('실드 방어','Shield used','シールド発動'), '#38bdf8');
    });

    this.bus.on('run:complete', (res) => {
      this.renderResult(res);
    });
  }

  private judgeToggle = false;

  private showJudgePopup(text: string, color: string, lifetimeMs = 440): void {
    this.judgeEl.textContent = text;
    this.judgeEl.style.color = color;
    this.judgeToggle = !this.judgeToggle;
    const isCrit = text.includes('CRITICAL');
    this.judgeEl.classList.remove('pop-a', 'pop-b', 'crit');
    this.judgeEl.classList.add('show', this.judgeToggle ? 'pop-a' : 'pop-b');
    if (isCrit) this.judgeEl.classList.add('crit');
    window.clearTimeout(this.judgeTimer);
    this.judgeTimer = window.setTimeout(() => {
      this.judgeEl.classList.remove('show', 'pop-a', 'pop-b', 'crit');
    }, lifetimeMs);
  }

  private applyState(state: GameStateId): void {
    this.lobbyEl.classList.toggle('nb-hidden', state !== 'LOBBY');
    this.ingameEl.classList.toggle('nb-hidden', state !== 'PLAYING' && state !== 'FEVER');
    this.reviveEl.classList.toggle('nb-hidden', state !== 'REVIVE_PROMPT');
    if (state !== 'REVIVE_PROMPT') this.reviveEl.replaceChildren();
    this.resultEl.classList.toggle('nb-hidden', state !== 'RESULT');
    window.AndroidAds?.setBannerVisible?.(state === 'LOBBY' && !this.storage.getSave().adFreePass && !this.serverRank.getCached()?.vip);
    if (state === 'PLAYING') {
      this.swipeHintEl.innerHTML = this.selectedTrackId === 'st01_funky_overdrive'
        ? pick(
              '<strong>노트가 흰 선에 닿으면 같은 칸을 탭</strong><small>네 박자 듣고 두 박자에 한 번씩</small>',
              '<strong>Tap when the bar meets the white line</strong><small>Count four, then tap every other beat</small>',
              '<strong>バーが白い線に重なったらタップ</strong><small>4拍聴いてから2拍ごとに1回ずつ</small>'
          )
        : pick(
            '<strong>흰 선에 맞춰 같은 칸을 탭</strong><small>연결은 동시에, 긴 노트는 끝까지, 화살표는 밀기</small>',
            '<strong>Tap matching lanes on the judgment line</strong><small>Linked = simultaneous · Long = hold · Arrow = flick</small>',
            '<strong>判定線に合わせてレーンをタップ</strong><small>連結は同時押し・ロングは長押し・矢印はフリック</small>'
          );
    }
    if (state === 'LOBBY') {
      this.renderLobby();
    }
  }

  renderLobby(fetchServer = true): void {
    const save = this.storage.getSave();
    const profile = this.auth.getProfile();
    const srv = this.serverRank.getCached();
    if(srv)this.storage.noteCastTier(srv.tier);
    if (fetchServer && this.auth.hasCompletedLogin()) void this.syncServerRank();

    const modeTabs: Array<{ id: GameModeId; label: string; desc: string }> = [
      {
        id: 'STAGE_TOUR',
        label: pick('투어', 'Tour', 'ツアー'),
        desc: pick('완주하면 다음 곡이 열려요', 'Finish a track to unlock the next', 'クリアして次の曲へ'),
      },
      {
        id: 'HARDCORE',
        label: pick('하드코어', 'Hardcore', 'ハードコア'),
        desc: this.storage.isStageUnlocked(HARDCORE_START)
          ? pick('ST.21–25 · 연타, 동시타, 롱 노트', 'ST.21–25 · Runs, chords and holds', 'ST.21–25 · 連打、同時押しとロング')
          : pick('투어 20단계 클리어 시 하드코어 시작', 'Clear ST.20 to unlock Hardcore', 'ツアー20をクリアして全5曲に挑戦'),
      },
      {
        id: 'GHOST_RACE',
        label: pick('고스트', 'Ghost', 'ゴースト'),
        desc: pick('내 기록과 대결 · 최소 12,000점', 'Race your best · 12,000 point minimum', '自己ベストに挑戦 · 最低12,000点'),
      },
      {
        id: 'OVERDRIVE_ENDLESS',
        label: pick('무한', 'Endless', '無限'),
        desc: pick('한 바퀴 돌 때마다 빨라지는 템포', 'Tempo rises after each lap', '完走するたびにテンポが上がります'),
      },
    ];
    const activeModeSpec = modeTabs.find((m) => m.id === this.selectedMode) || modeTabs[0];
    this.lobbyEl.classList.toggle('hardcore', this.selectedMode === 'HARDCORE');

    const tracks = this.selectedMode === 'HARDCORE' ? BUILTIN_TRACKS.slice(HARDCORE_START - 1)
      : this.selectedMode === 'STAGE_TOUR' ? BUILTIN_TRACKS.slice(0, HARDCORE_START - 1) : BUILTIN_TRACKS;
    const carouselHtml = tracks.map((t: TrackSpec) => {
      const best = save.highScores[t.id] || 0;
      const unlocked = this.storage.isStageUnlocked(t.stageNo);
      const sel = t.id === this.selectedTrackId ? 'selected' : '';
      const stg = String(t.stageNo).padStart(2, '0');
      const prevStg = String(Math.max(1, t.stageNo - 1)).padStart(2, '0');

      const tourneyBadge = srv?.picks.includes(t.stageNo) && !srv.clears[t.stageNo] ? icon('trophy') : '';
      return `
        <button class="nb-btn nb-album-card ${sel} ${unlocked ? '' : 'locked'}" data-track="${t.id}"
          aria-label="ST.${stg} ${t.title}, ${t.bpm} BPM, ${unlocked ? t.difficulty + (best ? ', '+best.toLocaleString() : '') :
            pick(`ST.${prevStg} 클리어 시 해금`, `Clear ST.${prevStg}`, `ST.${prevStg}クリアで解放`)}" aria-pressed="${!!sel}">
          ${jacket(t.stageNo,true)}
          <span class="nb-album-top"><b>${stg}</b>${tourneyBadge || (unlocked?'':icon('lock'))}</span>
        </button>
      `;
    }).join('');

    const selIdx = Math.max(0, tracks.findIndex((t) => t.id === this.selectedTrackId));
    const selTrack = tracks[selIdx];
    const finalStage = tracks[tracks.length - 1].stageNo;
    const selUnlocked = this.storage.isStageUnlocked(selTrack.stageNo);
    const selPrevStg = String(Math.max(1, selTrack.stageNo - 1)).padStart(2, '0');
    const myBestSel = save.highScores[selTrack.id] || 0;
    const rankedMode = this.selectedMode==='STAGE_TOUR'||this.selectedMode==='HARDCORE';
    const rankState = !srv ? '' : srv.locked ? settling : !rankedMode ? pick('랭킹 제외','Unranked','対象外') :
      selTrack.stageNo>srv.highest+1 ? pick('다음 ','Next ','次は')+stageName(srv.highest+1) :
      srv.picks.includes(selTrack.stageNo) && !srv.clears[selTrack.stageNo] ? pick('추천','Pick','おすすめ')+' ×1.5' : pick('시즌 ','Season ','シーズン ')+srv.season;
    const freeGemSt = this.storage.getFreeGemStatus();
    const canWatch=!!window.AndroidAds?.showRewarded || save.adFreePass;
    const title = PROFILE_TITLE_CATALOG.find(t => t.id === save.equippedTitle && t.id !== 'none');
    const st = String(selTrack.stageNo).padStart(2, '0');
    this.lobbyEl.innerHTML = `
      ${stageBackdrop(selTrack.stageNo)}
      <div class="nb-console-top">
        <div class="nb-brand-wrap">
          ${wordmark()}
          <div class="nb-inventory">
            ${srv?.vip ? '<b>VIP</b>' : ''}
            ${srv?icon('coin')+'<b>'+srv.coins.toLocaleString()+pick(' 코인',' coins',' コイン')+'</b>':icon('shield')+'1'}
          </div>
        </div>
        <div class="nb-pills">
          <button class="nb-btn" id="nb-pass-btn">${icon('pass')}${pick('패스','Pass','パス')}</button>
          <button class="nb-btn" id="nb-auth-btn">${icon('user')}<span></span></button>
          <button class="nb-btn" id="nb-gem-pill">${icon('gem')}<span data-wallet>${save.gems.toLocaleString()}</span></button>
          <button class="nb-btn" id="nb-settings-btn" aria-label="${pick('설정','Settings','設定')}">${icon('settings')}</button>
        </div>
        <div class="mh-status-row${srv ? ' mh-ranked' : ''}">
          <button class="nb-btn nb-ranking-key" id="nb-server-rank-banner" ${srv?'data-server-online':''}>
            ${srv?insignia(srv.tier,'lobby'):icon('trophy')}
            <span class="nb-ranking-title">
              <small>${srv?pick('참가자 ','Players ','参加者 ')+srv.total.toLocaleString():''}
                ${title ? `<b style="color:${title.badgeColor};background:${title.badgeBg};">${locTitle(title.id, title.label, title.desc).name}</b>` : ''}
              </small>
              <strong>${srv?tierName(srv.tier)+' · '+(srv.highest?place(srv.rank):noClear):pick('내 기록 보기','My records','自己ベスト')}</strong>
            </span>
            <span class="nb-ranking-current">${rankState}</span>
            ${icon('next')}
          </button>
          ${save.adFreePass || srv?.vip || window.madhandDevice || window.AndroidAds ? '' : `<div class="nb-pass-link">
            <button class="nb-btn" id="nb-banner-remove-btn">${pick('광고 제거', 'Remove ads', '広告を削除')} ${icon('next')}</button>
          </div>`}
        </div>
        <div class="nb-modes">
          ${modeTabs.map(m => `<button class="nb-btn nb-tab ${this.selectedMode === m.id ? 'active' : ''}" data-mode="${m.id}" aria-pressed="${this.selectedMode === m.id}">${m.label}</button>`).join('')}
        </div>
        <div class="nb-mode-info">${activeModeSpec.desc}</div>
      </div>
      <div class="nb-arena-showcase">
        <div class="nb-stage-stepper">
          <button class="nb-btn nb-step-arrow" id="nb-prev-stage" aria-label="${pick('이전 곡','Previous song','前の曲')}">${icon('prev')}</button>
          <div class="nb-center-hero" aria-live="polite">
            ${jacket(selTrack.stageNo)}
            <div class="nb-hero-index">ST.${st} / ${finalStage} <i></i> ${selUnlocked ? selTrack.difficulty : 'LOCKED'}</div>
            <div class="nb-hero-title" data-long="${selTrack.title.length > 14}">${selTrack.title}</div>
            <div class="nb-hero-meta">${icon('sound')} ${selTrack.bpm} BPM <i></i> ${icon('trophy')} ${myBestSel.toLocaleString()}</div>
          </div>
          <button class="nb-btn nb-step-arrow" id="nb-next-stage" aria-label="${pick('다음 곡','Next song','次の曲')}">${icon('next')}</button>
        </div>
      </div>
      <div class="nb-console-bottom">
        <div class="nb-carousel" id="nb-album-carousel">${carouselHtml}</div>
        <button class="nb-btn nb-play-btn ${selUnlocked ? '' : 'locked'}" id="nb-play-btn">
          ${selUnlocked
            ? `${icon('play')} ST.${st} ${pick('연주 시작','PLAY','プレイ')}`
            : `${icon('lock')} ${pick(`ST.${selPrevStg} 클리어 후 해금`, `Clear ST.${selPrevStg} to unlock`, `ST.${selPrevStg}クリアで解放`)}`}
        </button>
        <div class="nb-dock-row">
          <button class="nb-btn nb-dock-btn" id="nb-skin-btn">${icon('studio')}${pick('꾸미기','Style','カスタム')}</button>
          <button class="nb-btn nb-dock-btn" id="nb-shop-btn">${icon('shop')}${pick('상점','Shop','ショップ')}</button>
          <button class="nb-btn nb-dock-btn" id="nb-rank-btn">${icon('trophy')}${pick('랭킹','Rank','順位')}</button>
          <button class="nb-btn nb-dock-btn" id="nb-reward-btn" ${canWatch && !freeGemSt.ok ? 'disabled' : ''}>${icon('gift')}${!canWatch ? pick('보상','Rewards','報酬') : freeGemSt.ok
            ? pick(`+${GAME_CONFIG.FREE_GEM_REWARD_AMOUNT} 젬`, `+${GAME_CONFIG.FREE_GEM_REWARD_AMOUNT} gems`, `+${GAME_CONFIG.FREE_GEM_REWARD_AMOUNT} ジェム`)
            : pick('대기 중','Wait','待機中')}</button>
        </div>
      </div>
    `;
    if (this.activeModal === 'NONE' && save.showCast && !srv) {
      portrait(this.lobbyEl.querySelector('#nb-auth-btn'), save.hero, ['hello','idle','step'], 'nb-cast-mini');
    }
    const account = this.lobbyEl.querySelector<HTMLElement>('#nb-auth-btn span')!;
    account.textContent = profile.nickname.replace(/^GUEST-(\d+)$/, pick('게스트 $1','Guest $1','ゲスト $1'));
    window.AndroidAds?.setBannerVisible?.(!save.adFreePass && !srv?.vip);

    // Smoothly center the currently selected album card in the horizontal carousel
    const selCard = this.lobbyEl.querySelector<HTMLElement>('.nb-album-card.selected');
    selCard?.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });

    const changeSong = (step: -1 | 1, focus?: string) => {
      if (this.activeModal !== 'NONE' || this.lobbyEl.inert) return;
      this.selectedTrackId = tracks[(selIdx + step + tracks.length) % tracks.length].id;
      this.renderLobby(false);
      if (focus) this.lobbyEl.querySelector<HTMLButtonElement>(focus)?.focus({preventScroll:true});
    };
    const poster = this.lobbyEl.querySelector<HTMLElement>('.nb-center-hero')!;
    bindSongPicker(poster, step => {
      this.cb.onPressControl(false);
      changeSong(step);
    });
    for (const step of [-1, 1] as const) {
      const key = step < 0 ? '#nb-prev-stage' : '#nb-next-stage';
      const arrow = this.lobbyEl.querySelector<HTMLButtonElement>(key)!;
      arrow.addEventListener('click', e => changeSong(step, e.detail === 0 ? key : undefined));
      arrow.addEventListener('keydown', e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        changeSong(e.key === 'ArrowRight' ? 1 : -1, key);
      });
    }

    this.lobbyEl.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode as GameModeId;
        if (selTrack.stageNo < HARDCORE_START) this.tourTrackId = selTrack.id;
        if (mode === 'HARDCORE' && selTrack.stageNo < HARDCORE_START) {
          const stage = Math.max(HARDCORE_START, this.storage.getMaxUnlockedStage());
          this.selectedTrackId = BUILTIN_TRACKS[stage - 1].id;
        } else if (mode === 'STAGE_TOUR' && selTrack.stageNo >= HARDCORE_START) {
          this.selectedTrackId = this.tourTrackId;
        }
        this.selectedMode = mode;
        this.renderLobby();
      });
    });

    this.lobbyEl.querySelectorAll<HTMLButtonElement>('[data-track]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedTrackId = btn.dataset.track!;
        this.renderLobby();
      });
    });

    this.lobbyEl.querySelector('#nb-play-btn')!.addEventListener('click', () => {
      if (!selUnlocked) {
        const maxStage = this.storage.getMaxUnlockedStage();
        const unlockTrack = BUILTIN_TRACKS.find((t) => t.stageNo === maxStage) || BUILTIN_TRACKS[0];
        if (this.selectedMode === 'HARDCORE' && maxStage < HARDCORE_START) this.selectedMode = 'STAGE_TOUR';
        this.selectedTrackId = unlockTrack.id;
        this.renderLobby(false);
        return;
      }
      this.cb.onStartPlay(this.selectedTrackId, this.selectedMode);
    });
    this.lobbyEl.querySelector('#nb-pass-btn')!.addEventListener('click', () => {
      this.shopNotice = '';
      this.openModal('PASS');
    });
    this.lobbyEl.querySelector('#nb-skin-btn')!.addEventListener('click', () => {
      this.shopNotice = '';
      this.openModal('SKIN');
    });
    this.lobbyEl.querySelector('#nb-shop-btn')!.addEventListener('click', () => {
      this.shelf = 'packs';
      this.shopNotice = '';
      this.openModal('SHOP');
    });
    this.lobbyEl.querySelector('#nb-gem-pill')!.addEventListener('click', () => {
      this.shelf = 'gems';
      this.shopNotice = '';
      this.openModal('SHOP');
    });
    this.lobbyEl.querySelector('#nb-settings-btn')!.addEventListener('click', () => {
      this.openModal('SETTINGS');
    });
    this.lobbyEl.querySelector('#nb-rank-btn')!.addEventListener('click', () => {
      this.openModal('RANK');
    });
    this.lobbyEl.querySelector('#nb-server-rank-banner')!.addEventListener('click', () => {
      this.openModal('RANK');
    });
    this.lobbyEl.querySelector('#nb-auth-btn')!.addEventListener('click', () => {
      this.openModal('AUTH');
    });
    this.lobbyEl.querySelector('#nb-reward-btn')!.addEventListener('click', async () => {
      if(!canWatch){this.openModal('PASS');return;}
      await this.cb.onClaimVoluntaryReward();
      this.renderLobby();
    });
    this.lobbyEl.querySelector('#nb-banner-remove-btn')?.addEventListener('click', () => {
      this.shelf = 'packs';
      this.shopNotice = '';
      this.openModal('SHOP');
    });
  }

  private openModal(type: 'SKIN' | 'SHOP' | 'PASS' | 'SETTINGS' | 'AUTH' | 'RANK'): void {
    this.fromShop = this.activeModal==='SHOP' && type==='SKIN';
    this.activeModal = type;
    this.lobbyEl.inert=true;
    this.modalEl.setAttribute('role','dialog');
    this.modalEl.setAttribute('aria-modal','true');
    this.modalEl.classList.remove('nb-hidden');
    if (type === 'SKIN') this.renderSkinModal();
    else if (type === 'SHOP') this.renderShopModal();
    else if (type === 'PASS') this.renderSeasonPassModal();
    else if (type === 'SETTINGS') this.renderSettingsModal();
    else if (type === 'RANK') this.renderRankModal();
    else this.renderAuthModal();
    this.modalEl.setAttribute('aria-label',this.modalEl.querySelector('h3')?.textContent?.trim()||type);
  }

  private renderSeasonPassModal(): void {
    const save = this.storage.getSave();
    this.modalEl.innerHTML = `
      <div class="nb-glass nb-card nb-panel nb-pass">
        ${menuHead('pass',pick('리듬 패스','Rhythm Pass','リズムパス'),`<span class="nb-menu-value">${save.seasonXp.toLocaleString()} XP</span>`)}
        <div class="nb-menu-body">
        ${
          this.shopNotice
            ? `<div style="padding:7px 10px;border-radius:10px;background:rgba(56,189,248,0.18);border:1px solid rgba(56,189,248,0.45);font-size:11px;font-weight:800;color:#bae6fd;">${this.shopNotice}</div>`
            : ''
        }
        ${
          save.seasonPassPremium
            ? `<div style="padding:7px 10px;border-radius:10px;background:rgba(250,204,21,0.18);border:1px solid rgba(250,204,21,0.55);font-size:11px;font-weight:900;color:#fde047;">${pick('프리미엄 패스 이용 중', 'Premium pass active', 'プレミアムパス有効')}</div>`
            : `<div class="nb-league-brief">${pick('연주로 모은 XP에 따라 보상이 열려요.','Play tracks to unlock rewards with XP.','演奏でXPを集めると報酬が解放されます。')}</div>`
        }
        <details class="nb-cast-pass"><summary>${pick('프리미엄 캐릭터 8종','Premium cast','プレミアムキャスト')}</summary>
          ${SEASON_PASS_TIERS.map(t=>'<p>Lv.'+t.level+' · '+passCastNames(t.level)+'</p>').join('')}
        </details>
        <div class="nb-pass-head"><span>${pick('레벨','Level','レベル')}</span><span>${free}</span><span>${premium}</span></div>
        <div class="nb-pass-list">
          ${SEASON_PASS_TIERS.map((t) => {
            const unlocked = save.seasonXp >= t.xpRequired;
            const freeClaimed = save.claimedFreeTiers.includes(t.level);
            const premClaimed = save.claimedPremTiers.includes(t.level);
            const bonus = t.premUnlock && t.premGems > 0 ? ' +'+t.premGems : '';
            const reward = premiumReward(t);
            return `
              <div class="nb-shop-row nb-pass-tier">
                <div style="min-width:38px;">
                  <div style="font-size:12px;font-weight:900;color:#38bdf8;">Lv.${t.level}</div>
                  <div style="font-size:10px;color:#b6c7de;">${t.xpRequired} XP</div>
                </div>
                <button class="nb-btn nb-buy-pill" aria-label="Lv.${t.level} ${free} ${freeClaimed?claimed:t.freeLabel}" data-claim-free="${t.level}" ${!unlocked || freeClaimed ? 'disabled style="opacity:0.45;"' : ''}>
                  ${freeClaimed ? icon('check') : `${t.freeLabel.replace('💎', icon('gem'))}`}
                </button>
                <button class="nb-btn nb-buy-pill gold" aria-label="Lv.${t.level} ${premium} ${premClaimed?claimed:reward+bonus}" data-claim-prem="${t.level}" ${!unlocked || !save.seasonPassPremium || premClaimed ? 'disabled style="opacity:0.45;"' : ''}>
                  ${premClaimed ? icon('check') : reward.replace('💎', icon('gem'))+(bonus?'<small>'+bonus+icon('gem')+'</small>':'')}
                </button>
              </div>
            `;
          }).join('')}
        </div>
        </div>
      </div>
    `;
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-claim-free]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopNotice = this.cb.onClaimSeasonTier(Number(btn.dataset.claimFree), false);
        this.renderSeasonPassModal();
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-claim-prem]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopNotice = this.cb.onClaimSeasonTier(Number(btn.dataset.claimPrem), true);
        this.renderSeasonPassModal();
      });
    });
    this.modalEl.querySelector('#nb-modal-close')!.addEventListener('click', () => this.closeModal());
  }

  private renderShopModal(): void {
    const save = this.storage.getSave();
    const shop = this.modalEl;
    const message = this.buying ? pick('결제 확인 중…','Checking purchase…','購入を確認中…') : this.shopNotice;
    shop.innerHTML = `
      <div class="nb-glass nb-card nb-panel nb-store">
        ${menuHead('shop',pick('상점','Shop','ショップ'),`<span class="nb-menu-value">${icon('gem')}<span data-wallet>${save.gems.toLocaleString()}</span></span>`)}
        <div class="nb-menu-body">
          <div class="mh-notice" role="status"></div>
          ${window.madhandDevice ? departmentLinks() :
            catalog(this.shelf,save,!!window.AndroidBilling,this.buying) +
            seasonOffers(this.serverRank.getCached()) + (this.shelf==='packs' ? departmentLinks(true) : '')}
        </div>
      </div>`;
    shop.querySelector<HTMLElement>('.mh-notice')!.textContent = message;
    for (const [tab] of departments) {
      shop.querySelector(`[data-department="${tab}"]`)?.addEventListener('click', () => {
        this.shopReturn = {
          tab, top: shop.querySelector('.nb-menu-body')!.scrollTop,
          expanded: !!shop.querySelector('.nb-offers[open]'),
        };
        this.decorTab = tab;
        this.shopNotice = '';
        this.openModal('SKIN');
      });
    }
    shop.querySelectorAll<HTMLButtonElement>('[data-shelf]').forEach(btn => {
      btn.addEventListener('click', () => {
        const shelf = btn.dataset.shelf === 'gems' ? 'gems' : 'packs';
        if (this.shelf === shelf) return;
        this.shelf = shelf;
        this.shopNotice = '';
        this.renderShopModal();
        shop.querySelector<HTMLButtonElement>('[data-shelf][aria-pressed=true]')?.focus({preventScroll:true});
      });
    });
    shop.querySelectorAll<HTMLButtonElement>('[data-buy-iap]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (this.buying || btn.disabled) return;
        this.buying = true;
        this.renderShopModal();
        const pending = shop.querySelector<HTMLElement>('.mh-notice')!;
        let result: string;
        try {
          result = await this.cb.onBuyIapProduct(btn.dataset.buyIap!);
        } catch {
          result = pick('주문 내역을 먼저 확인해 주세요.', 'Check your order history before retrying.', '再購入の前に注文履歴をご確認ください。');
        } finally {
          this.buying = false;
        }
        this.finishPurchase(pending, result);
      });
    });
    shop.querySelector('#nb-modal-close')!.addEventListener('click', () => this.closeModal());
  }

  private finishPurchase(pending:HTMLElement, result:string):void {
    const save = this.storage.getSave();
    for (const el of this.root.querySelectorAll('[data-wallet],[data-studio-balance]')) {
      el.textContent = save.gems.toLocaleString();
    }
    if (this.activeModal === 'SHOP' && pending.isConnected) {
      this.shopNotice = result;
      this.renderShopModal();
      return;
    }
    // A different shelf or dialog now owns the screen. Preserve its scroll, choice and input.
    if (this.activeModal === 'SHOP') {
      const next = document.createElement('div');
      next.innerHTML = catalog(this.shelf,save,!!window.AndroidBilling,false);
      for (const btn of this.modalEl.querySelectorAll<HTMLButtonElement>('[data-buy-iap]')) {
        const updated = next.querySelector<HTMLButtonElement>(`[data-buy-iap="${btn.dataset.buyIap}"]`);
        if (!updated) continue;
        btn.textContent = updated.textContent;
        btn.disabled = updated.disabled;
        btn.setAttribute('aria-label',updated.getAttribute('aria-label')!);
      }
      this.modalEl.querySelector('.mh-notice')!.textContent = '';
      if (save.firstGemPurchaseDone) {
        this.modalEl.querySelectorAll('.mh-gem-event,[data-kind="GEM_PACK"] .nb-shop-desc b').forEach(n=>n.remove());
      }
    } else if (this.activeModal === 'SKIN') {
      this.modalEl.querySelector('.nb-decors')?.dispatchEvent(new Event('mh-wallet'));
      for (const key of this.modalEl.querySelectorAll<HTMLButtonElement>('[data-gem-cost]')) {
        key.classList.toggle('mh-short',Number(key.dataset.gemCost)>save.gems);
      }
    }
    this.root.querySelector('.mh-receipt')?.remove();
    const receipt = document.createElement('div');
    receipt.className = 'mh-receipt';
    receipt.setAttribute('role','status');
    receipt.textContent = result;
    this.root.appendChild(receipt);
    window.setTimeout(()=>receipt.remove(),5500);
  }

  private renderRankModal(): void {
    window.clearTimeout(this.rankTimer);
    const track=BUILTIN_TRACKS.find(t=>t.id===this.selectedTrackId)??BUILTIN_TRACKS[0];
    const refresh=async()=>{
      await this.syncServerRank();
      if(this.activeModal==='RANK') this.renderRankModal();
    };
    const save=this.storage.getSave();
    leaguePanel(this.modalEl,this.serverRank.getCached(),track,save.highScores,
      this.storage.isStageUnlocked(track.stageNo),save.unlockedRailEqs,{
        close:()=>this.closeModal(),refresh,
        redeem:id=>this.serverRank.redeem(id),
        practice:loop=>{this.closeModal();this.cb.onPractice(track.id,this.selectedMode,loop);},
      });
    const standings=this.serverRank.getCached();
    if(standings)this.storage.noteCastTier(standings.tier);
    if(save.showCast)portrait(this.modalEl.querySelector('.nb-rank-cover'),save.hero,
      standings?.highest&&standings.rank<=3?['heart','victory']:['hello','idle'],'nb-cast-rank');
    if (this.serverRank.getCached()) {
      const poll=()=>{
        if(this.activeModal!=='RANK')return;
        if (this.modalEl.querySelector('details[open]')) { this.rankTimer=window.setTimeout(poll,12000); return; }
        void refresh();
      };
      this.rankTimer=window.setTimeout(poll,12000);
    }
  }

  private closeModal(): void {
    this.shopReturn = undefined;
    window.clearTimeout(this.rankTimer);
    if (this.activeModal === 'SETTINGS') this.cb.onStopCalibrate();
    this.activeModal = 'NONE';
    this.lobbyEl.inert=false;
    this.modalEl.classList.add('nb-hidden');
    this.renderLobby();
  }

  private renderSkinModal(): void {
    const save = this.storage.getSave();
    const accentNames:Record<string,[string,string]>={
      cyber_core:['Cyber blue','ブルー'], neon_cat:['Neon pink','ピンク'],
      plasma_sphere:['Amber','アンバー'], prism_nova:['Prism mint','ミント'],
      crimson_boss:['Crimson','クリムゾン'], vip_solaris:['VIP Solaris','VIPソラリス'],
    };
    const ballSkinsHtml = `
      <div class="nb-studio-sub">${pick('무대 강조색', 'Stage accent', 'ステージカラー')}</div>
      <p class="nb-accent-note">${pick('이 색은 무대 조명이나 홀로그램 링을 켜야 보여요.','Turn on the spotlights or hologram rings to see this color.','この色は照明かホログラムリングをオンにすると見えます。')}</p>
      <div class="nb-skin-grid">
        ${BALL_SKINS.map((sk) => {
          const owned = save.unlockedSkins.includes(sk.id);
          const eq = save.equippedSkin === sk.id;
          const hex = '#' + sk.color.toString(16).padStart(6, '0');
          return `
            <button class="nb-btn nb-skin-item ${eq ? 'equipped' : ''}" data-skin="${sk.id}" data-price="${sk.priceGems}" ${eq?'disabled':''}>
              <div class="nb-swatch" style="background:${hex};color:${hex};"></div>
              <div style="font-size:12px;font-weight:800;">${pick(sk.name,accentNames[sk.id][0],accentNames[sk.id][1])}</div>
              <div style="font-size:11px;color:#94a3b8;margin-top:3px;">
                ${eq ? pick('장착 중', 'Equipped', '装備中') : owned ? pick('장착하기', 'Equip', '装備する') : pick(`${sk.priceGems}젬 구매`, `Buy · ${sk.priceGems} 💎`, `${sk.priceGems}ジェム`)}
              </div>
            </button>
          `;
        }).join('')}
      </div>`;
    const tabBody =
      this.decorTab === 'CAST'?'<div class="nb-cast-studio"></div>':
      this.decorTab === 'DECORS'
        ? `<div class="nb-decors"></div>${ballSkinsHtml}`
        : this.decorTab === 'NOTES'
          ? `<div class="nb-store-title">${pick('노트 디자인', 'Note styles', 'ノーツの形')}</div>
             <div style="display:flex;flex-direction:column;gap:6px;">
               ${NOTE_SKINS.map((ns) => {
                 const owned = save.unlockedNoteSkins.includes(ns.id);
                 const eq = save.equippedNoteSkin === ns.id;
                 const ln = locNoteSkin(ns.id, ns.name, ns.desc);
                 return `
                   <div class="nb-shop-row ${eq ? 'vip' : ''}">
                     <div style="display:flex;align-items:center;gap:9px;min-width:0;">
                       <canvas class="nb-note-sample" width="240" height="156" data-sample="${ns.id}" aria-hidden="true"></canvas>
                       <div style="min-width:0;">
                         <div class="nb-shop-name">${ln.name}</div>
                         <div class="nb-shop-desc">${ln.desc}</div>
                       </div>
                     </div>
                     <button class="nb-btn nb-buy-pill ${eq ? 'gold' : ''}" data-nskin="${ns.id}" ${eq?'disabled':''}>
                       ${eq ? pick('장착 중', 'Equipped', '装備中') : owned ? pick('장착하기', 'Equip', '装備する') : `${icon('gem')} ${ns.priceGems}`}
                     </button>
                   </div>
                 `;
               }).join('')}
             </div>`
          : this.decorTab === 'EFFECTS'
            ? `<section class="nb-fx"></section>
               <div style="font-size:11px;font-weight:800;color:#f472b6;margin-top:8px;">${pick('칭호와 프레임', 'Titles and frames', 'ランキング発光称号＆枠')}</div>
               <div style="display:flex;flex-direction:column;gap:6px;">
                 ${PROFILE_TITLE_CATALOG.map((tl) => {
                   const owned = save.unlockedTitles.includes(tl.id);
                   const eq = save.equippedTitle === tl.id;
                   const lt = locTitle(tl.id, tl.label, tl.desc);
                   return `
                     <div class="nb-shop-row ${eq ? 'vip' : ''}" style="border-color:${tl.borderCss};">
                       <div>
                         <div style="font-size:12px;font-weight:900;color:${tl.badgeColor};">${lt.name}</div>
                         <div style="font-size:10px;color:#94a3b8;margin-top:2px;">${lt.desc}</div>
                       </div>
                       <button class="nb-btn nb-buy-pill ${eq ? 'gold' : ''}" data-ptitle="${tl.id}" ${eq?'disabled':''}>
                         ${eq ? pick('장착 중', 'Equipped', '装備中') : owned ? pick('장착하기', 'Equip', '装備する') : `${icon('gem')} ${tl.priceGems}`}
                       </button>
                     </div>
                   `;
                 }).join('')}
               </div>`
            : `<div class="nb-store-title">${pick('타격음', 'Hit sounds', 'カスタム打鍵音 4種')}</div>
             <div style="display:flex;flex-direction:column;gap:6px;">
               ${HIT_SOUND_PACKS.map((sp) => {
                 const owned = save.unlockedHitSounds.includes(sp.id);
                 const eq = save.equippedHitSound === sp.id;
                 const ls = locHitSound(sp.id, sp.name, sp.desc);
                 return `
                   <div class="nb-shop-row ${eq ? 'vip' : ''}">
                     <div>
                       <div class="nb-shop-name">${icon('sound')} ${ls.name}</div>
                       <div class="nb-shop-desc">${ls.desc}</div>
                     </div>
                     <button class="nb-btn nb-buy-pill ${eq ? 'gold' : ''}" data-hsound="${sp.id}" ${eq?'disabled':''}>
                       ${eq ? pick('적용 중', 'Active', '適用中') : owned ? pick('적용하기', 'Apply', '適用する') : pick(`${sp.priceGems}젬 구매`, `Buy · ${sp.priceGems} 💎`, `${sp.priceGems}ジェム`)}
                     </button>
                   </div>
                 `;
               }).join('')}
             </div>`;

    this.modalEl.innerHTML = `
      <div class="nb-glass nb-card nb-panel nb-studio">
        ${menuHead('studio',pick('무대 꾸미기','Studio','ステージ設定'),`${this.fromShop ?
          `<button class="nb-btn nb-menu-key" id="mh-back-store" aria-label="${pick('상점으로 돌아가기','Back to shop','ショップに戻る')}">${icon('prev')}</button>` : ''}<span class="nb-menu-value">${icon('gem')}<span data-studio-balance>${save.gems.toLocaleString()}</span></span>`,'nb-close-studio')}
        <div class="nb-studio-tabs">
          <button class="nb-btn nb-tab ${this.decorTab === 'DECORS' ? 'active' : ''}" id="nb-dtab-decors" aria-pressed="${this.decorTab === 'DECORS'}">${pick('주변', 'Stage', '演出')}</button>
          <button class="nb-btn nb-tab ${this.decorTab === 'NOTES' ? 'active' : ''}" id="nb-dtab-notes" aria-pressed="${this.decorTab === 'NOTES'}">${pick('노트', 'Notes', 'ノーツ')}</button>
          <button class="nb-btn nb-tab ${this.decorTab === 'EFFECTS' ? 'active' : ''}" id="nb-dtab-effects" aria-pressed="${this.decorTab === 'EFFECTS'}">${pick('이펙트', 'FX', '光柱')}</button>
          <button class="nb-btn nb-tab ${this.decorTab === 'CAST' ? 'active' : ''}" id="nb-dtab-cast" aria-pressed="${this.decorTab === 'CAST'}">${pick('출연진','Cast','出演者')}</button>
          <button class="nb-btn nb-tab ${this.decorTab === 'SOUNDS' ? 'active' : ''}" id="nb-dtab-sounds" aria-pressed="${this.decorTab === 'SOUNDS'}">${pick('키음', 'SFX', '効果音')}</button>
        </div>
        <div class="nb-menu-body">
        ${
          this.shopNotice
            ? `<div style="padding:7px 10px;border-radius:10px;background:rgba(56,189,248,0.18);border:1px solid rgba(56,189,248,0.45);font-size:11px;font-weight:800;color:#bae6fd;">${this.shopNotice}</div>`
            : ''
        }
        ${tabBody}
        <button class="nb-btn nb-primary" id="nb-modal-close">${icon('check')}${pick('꾸미기 완료','Done','完了')}</button>
        </div>
      </div>
    `;
    this.modalEl.querySelector('#mh-back-store')?.addEventListener('click', () => {
      const previous = this.shopReturn;
      this.shopNotice = '';
      this.openModal('SHOP');
      this.shopReturn = undefined;
      if (previous) {
        if (previous.expanded) this.modalEl.querySelector('.nb-offers')?.setAttribute('open','');
        this.modalEl.querySelector('.nb-menu-body')!.scrollTop = previous.top;
        this.modalEl.querySelector<HTMLButtonElement>(`[data-department="${previous.tab}"]`)?.focus({preventScroll:true});
      }
    });
    this.modalEl.querySelector('#nb-close-studio')!.addEventListener('click', () => this.closeModal());
    this.modalEl.querySelector('#nb-dtab-decors')!.addEventListener('click', () => {
      this.decorTab = 'DECORS';
      this.renderSkinModal();
    });
    this.modalEl.querySelector('#nb-dtab-notes')!.addEventListener('click', () => {
      this.decorTab = 'NOTES';
      this.renderSkinModal();
    });
    this.modalEl.querySelector('#nb-dtab-effects')!.addEventListener('click', () => {
      this.decorTab = 'EFFECTS';
      this.renderSkinModal();
    });
    this.modalEl.querySelector('#nb-dtab-cast')!.addEventListener('click',()=>{
      this.decorTab='CAST';this.renderSkinModal();
    });
    const cast=this.modalEl.querySelector<HTMLElement>('.nb-cast-studio');
    if(cast)mountCastStudio(cast,this.storage);
    this.modalEl.querySelector('#nb-dtab-sounds')!.addEventListener('click', () => {
      this.decorTab = 'SOUNDS';
      this.renderSkinModal();
    });
    const selected = BUILTIN_TRACKS.find(t=>t.id===this.selectedTrackId) ?? BUILTIN_TRACKS[0];
    const decors = this.modalEl.querySelector<HTMLElement>('.nb-decors');
    if (decors) mountDecorStudio(decors,save,selected,this.cb.onBuyOrToggleDecor);
    this.modalEl.querySelectorAll<HTMLCanvasElement>('[data-sample]').forEach((canvas,i)=>{
      const c=canvas.getContext('2d');
      if(!c)return;
      c.scale(3,3);
      const color=['#35dbff','#4ca9fa','#fe73c8','#9b75fc','#ffb636','#f95fc8','#29ecff'][i];
      SekaiStageRenderer.drawNoteBar(c,0,80,24,.78,color,'#ffffff',false,canvas.dataset.sample as NoteSkinId,1.16);
    });
    // Opening a price never spends gems. Only the new confirmation key can charge.
    const offer = (btn: HTMLButtonElement, name:string, price:number, owned:boolean, apply:()=>string) => {
      if (!owned) btn.dataset.gemCost=String(price);
      btn.classList.toggle('mh-short',!owned && price>save.gems);
      btn.onclick = () => {
        this.modalEl.querySelector('.nb-shop-confirm')?.remove();
        const finish = () => {
          this.shopNotice = apply();
          this.renderSkinModal();
        };
        if (owned || !price) { finish(); return; }
        const panel = document.createElement('div');
        panel.className = 'nb-shop-confirm';
        const cost = price-save.gems;
        const label = document.createElement('span');
        label.setAttribute('role','status');
        label.textContent = name+' · '+(cost>0
          ? pick(cost+'젬 부족','Need '+cost+' more gems','あと'+cost+'ジェム必要')
          : pick(price+'젬','Spend '+price+' gems',price+'ジェム'));
        const cancel = document.createElement('button');
        cancel.className = 'nb-btn nb-sec-btn';
        cancel.textContent = cost>0?pick('닫기','Close','閉じる'):pick('취소','Cancel','キャンセル');
        cancel.onclick = () => { panel.remove(); btn.focus({preventScroll:true}); };
        panel.append(label,cancel);
        if (cost<=0) {
          const accept = document.createElement('button');
          accept.className = 'nb-btn nb-primary';
          accept.dataset.accept = 'true';
          accept.textContent = pick('구매 확정','Confirm','購入する');
          accept.onclick = () => {
            if (!panel.isConnected || accept.disabled) return;
            accept.disabled = true;
            finish();
          };
          panel.append(accept);
        }
        (btn.closest('.nb-shop-row') || btn).after(panel);
        panel.scrollIntoView({block:'nearest'});
      };
    };
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-nskin]').forEach(btn => {
      const item=NOTE_SKINS.find(x=>x.id===btn.dataset.nskin)!;
      offer(btn,locNoteSkin(item.id,item.name,item.desc).name,item.priceGems,save.unlockedNoteSkins.includes(item.id),
        ()=>this.cb.onBuyOrEquipNoteSkin(item.id));
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-hsound]').forEach(btn => {
      const item=HIT_SOUND_PACKS.find(x=>x.id===btn.dataset.hsound)!;
      offer(btn,locHitSound(item.id,item.name,item.desc).name,item.priceGems,save.unlockedHitSounds.includes(item.id),
        ()=>this.cb.onBuyOrEquipHitSound(item.id));
    });
    const studio = this.modalEl.querySelector<HTMLElement>('.nb-fx');
    if (studio) mountEffectStudio(studio, save, this.cb.onBuyOrEquipHitEffect, this.cb.onBuyOrEquipBeamShape,
      id => {
        const result = this.storage.buyOrEquipRailEq(id);
        if (result.ok) this.renderLobby();
        return result.msg;
      }, this.cb.onPreviewRailEq, selected, this.cb.onPreviewPerformance, id => {
        const result=this.storage.setPerformancePack(id);
        if(result.ok)this.renderLobby();
        return result.msg;
      });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-ptitle]').forEach(btn => {
      const item=PROFILE_TITLE_CATALOG.find(x=>x.id===btn.dataset.ptitle)!;
      offer(btn,locTitle(item.id,item.label,item.desc).name,item.priceGems,save.unlockedTitles.includes(item.id),
        ()=>this.cb.onBuyOrEquipTitle(item.id));
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-skin]').forEach(btn => {
      const item=BALL_SKINS.find(x=>x.id===btn.dataset.skin)!;
      const name=pick(item.name,accentNames[item.id][0],accentNames[item.id][1]);
      offer(btn,name,item.priceGems,save.unlockedSkins.includes(item.id),()=> {
        if(!this.cb.onEquipOrBuySkin(item.id,item.priceGems)) return saveFailed;
        this.renderLobby();
        return name+' · '+pick('장착 완료','Equipped','装備しました');
      });
    });
    this.modalEl.querySelector('#nb-modal-close')!.addEventListener('click', () => this.closeModal());
  }

  private renderSettingsModal(): void {
    const save = this.storage.getSave();
    const syncMs = Math.round(save.syncOffsetSec * 1000);
    this.modalEl.innerHTML = `
      <div class="nb-glass nb-card nb-panel nb-settings">
        ${menuHead('settings',pick('연주 설정','Play settings','演奏設定'))}
        <div class="nb-menu-body">
        <div class="nb-slider-row">
          <div style="display:flex;justify-content:space-between;">
            <span>${icon('sound')} ${pick('오디오 싱크', 'Audio Sync Offset', 'オーディオ遅延補正')}</span>
            <strong id="nb-sync-val">${syncMs >= 0 ? '+' : ''}${syncMs} ms</strong>
          </div>
          <input aria-label="${pick('오디오 싱크','Audio offset','音ズレ補正')}" type="range" id="nb-sync-range" min="-200" max="200" step="5" value="${syncMs}">
        </div>
        <div class="nb-cal-keys">
          <button class="nb-btn nb-sec-btn" id="nb-cal-start">${pick('보정음 시작', 'Start tones', '4タップ調整開始')}</button>
          <button class="nb-btn nb-primary" id="nb-cal-tap">${pick('박자에 맞춰 탭', 'Tap to beat', 'リズムに合わせてタップ')}</button>
        </div>
        <div id="nb-cal-msg" style="font-size:11px;color:#94a3b8;text-align:center;">${pick('소리에 맞춰 네 번 탭하세요.', 'Tap once per tone, four times.', 'ビープ音に合わせて4回タップで自動補正します。')}</div>

        <div class="nb-slider-row" style="margin-top:4px;">
          <div style="display:flex;justify-content:space-between;">
            <span>${icon('bolt')} ${pick('노트 낙하 속도', 'Note Fall Speed', 'ノーツ落下速度')}</span>
            <strong id="nb-sens-val">${save.noteSpeed.toFixed(1)}</strong>
          </div>
          <input aria-label="${pick('노트 낙하 속도','Note speed','ノーツ速度')}" type="range" id="nb-sens-range" min="6.0" max="12.0" step="0.5" value="${save.noteSpeed}">
        </div>
        <button class="nb-btn nb-primary" id="nb-settings-done">${icon('check')}${pick('설정 완료','Done','完了')}</button>
        </div>
      </div>
    `;
    this.modalEl.querySelector('#nb-settings-done')!.addEventListener('click',()=>this.closeModal());
    const syncRange = this.modalEl.querySelector<HTMLInputElement>('#nb-sync-range')!;
    const syncVal = this.modalEl.querySelector<HTMLElement>('#nb-sync-val')!;
    syncRange.addEventListener('input', () => {
      const ms = Number(syncRange.value);
      syncVal.textContent = `${ms >= 0 ? '+' : ''}${ms} ms`;
      this.cb.onSyncOffsetChanged(ms / 1000);
    });

    const sensRange = this.modalEl.querySelector<HTMLInputElement>('#nb-sens-range')!;
    const sensVal = this.modalEl.querySelector<HTMLElement>('#nb-sens-val')!;
    sensRange.addEventListener('input', () => {
      const v = Number(sensRange.value);
      sensVal.textContent = v.toFixed(1);
      this.cb.onSensitivityChanged(v);
    });

    const calMsg = this.modalEl.querySelector<HTMLElement>('#nb-cal-msg')!;
    this.modalEl.querySelector('#nb-cal-start')!.addEventListener('click', () => {
      this.cb.onStartCalibrateTick();
      calMsg.textContent = pick('소리가 날 때마다 한 번씩, 총 네 번 탭하세요.','Tap once per tone, four times.','音に合わせて4回タップしてください。');
      calMsg.style.color = '#38bdf8';
    });
    this.modalEl.querySelector('#nb-cal-tap')!.addEventListener('click', () => {
      const measuredSec = this.cb.onCalibrateTap();
      if (measuredSec !== null) {
        const ms = Math.round(measuredSec * 1000);
        syncRange.value = String(ms);
        syncVal.textContent = `${ms >= 0 ? '+' : ''}${ms} ms`;
        calMsg.textContent = pick('보정 완료','Calibrated','補正完了')+' · '+syncVal.textContent;
        calMsg.style.color = '#34d399';
      } else {
        calMsg.textContent = pick('다음 소리에 맞춰 탭하세요.','Tap on the next tone.','次の音に合わせてタップしてください。');
      }
    });

    this.modalEl.querySelector('#nb-modal-close')!.addEventListener('click', () => this.closeModal());
  }

  private renderLoginGate(): void {
    window.AndroidAds?.setBannerVisible?.(false);
    this.loginEl.classList.remove('nb-hidden');
    this.lobbyEl.inert = true;
    const edition = document.documentElement.dataset.edition;
    this.loginEl.innerHTML = `
      <div class="nb-glass nb-card nb-welcome">
        ${titleMark()}
        <p>${edition === 'practice' ? pick('하드코어 5곡 체험 · 진행 기록은 저장되지 않습니다', 'Five Hardcore tracks · Progress is not saved', 'ハードコア全5曲 · 記録は保存されません') :
          pick('투어 20곡 · 하드코어 5곡', '20 Tour tracks · 5 Hardcore tracks', 'ツアー20曲とハードコア5曲')}</p>
        <div id="nb-login-status" role="status"></div>
        <button class="nb-btn nb-play-btn" id="nb-login-guest">${icon('play')}${pick('게스트로 시작', 'Continue as Guest', 'ゲストで始める')}</button>
        ${profileChoices(true)}
      </div>
    `;
    const statusEl = this.loginEl.querySelector<HTMLElement>('#nb-login-status')!;
    const enter = () => {
      this.loginEl.classList.add('nb-hidden');
      this.lobbyEl.inert = false;
      this.renderLobby(true);
    };
    const keys = this.loginEl.querySelectorAll<HTMLButtonElement>('button');
    this.loginEl.querySelectorAll<HTMLButtonElement>('[data-first-login]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const prov = btn.dataset.firstLogin as Exclude<SocialProvider, 'GUEST'>;
        statusEl.textContent = pick('프로필 확인 중…', 'Checking profile…', 'プロフィールを確認中…');
        keys.forEach(key => key.disabled = true);
        try {
          const current = () => btn.isConnected && !this.loginEl.classList.contains('nb-hidden');
          if (await this.auth.signInWithProvider(prov,current) && current()) enter();
          else statusEl.textContent = pick('프로필 선택을 취소했어요.', 'Selection cancelled.', '選択をキャンセルしました。');
        } catch {
          statusEl.textContent = pick('프로필을 열지 못했어요. 다시 선택해 주세요.', 'Try selecting the profile again.', 'もう一度選択してください。');
        } finally {
          keys.forEach(key => key.disabled = false);
        }
      });
    });

    this.loginEl.querySelector('#nb-login-guest')!.addEventListener('click', () => {
      this.auth.continueAsGuest();
      enter();
    });
  }

  private renderAuthModal(): void {
    const profile = this.auth.getProfile();
    this.modalEl.innerHTML = `
      <div class="nb-glass nb-card nb-panel nb-profile">
        ${menuHead('user',pick('프로필','Profile','プロフィール'))}
        <div class="nb-menu-body">
        <div class="nb-profile-id">${icon('user')}<div><b id="nb-profile-name"></b><small>${profile.provider==='GUEST'?pick('게스트','Guest','ゲスト'):profile.provider}</small></div></div>
        <label for="nb-nick-input">${pick('랭킹 닉네임','Ranking name','ランキング名')}</label>
        <div class="nb-name-row">
          <input id="nb-nick-input" type="text" maxlength="16" autocomplete="off" placeholder="${pick('닉네임 입력','Enter nickname','ニックネーム')}" />
          <button class="nb-btn nb-primary" id="nb-nick-save">${pick('저장','Save','保存')}</button>
        </div>
        ${profileChoices(false)}
        <div class="mh-profile-status" role="status"></div>
        </div>
      </div>
    `;
    this.modalEl.querySelector('#nb-profile-name')!.textContent=profile.nickname;
    this.modalEl.querySelector<HTMLInputElement>('#nb-nick-input')!.value=profile.nickname;
    this.modalEl.querySelector('#nb-nick-save')!.addEventListener('click', () => {
      const inp = this.modalEl.querySelector<HTMLInputElement>('#nb-nick-input')!;
      this.auth.updateNickname(inp.value);
      this.closeModal();
      void this.syncServerRank();
    });
    const busy = () => {
      this.modalEl.querySelectorAll<HTMLButtonElement>('[data-prov],#nb-nick-save')
        .forEach(key => key.disabled = this.choosingProfile);
    };
    busy();
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-prov]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (this.choosingProfile) return;
        const current = () => btn.isConnected && this.activeModal==='AUTH';
        const status = this.modalEl.querySelector<HTMLElement>('.mh-profile-status')!;
        this.choosingProfile = true;
        busy();
        status.textContent = pick('프로필 확인 중…','Checking profile…','プロフィールを確認中…');
        try {
          const prof = await this.auth.signInWithProvider(btn.dataset.prov as Exclude<SocialProvider, 'GUEST'>,current);
          if (prof && current()) this.closeModal();
          else if (current()) status.textContent = pick('프로필 선택을 취소했어요.','Selection cancelled.','選択をキャンセルしました。');
        } catch {
          if (current()) status.textContent = pick('프로필을 다시 선택해 주세요.','Try selecting the profile again.','もう一度選択してください。');
        } finally {
          this.choosingProfile = false;
          if (this.activeModal==='AUTH') busy();
        }
      });
    });
    this.modalEl.querySelector('#nb-modal-close')!.addEventListener('click', () => this.closeModal());
  }

  showSurvival(view:ReviveView) {
    survivalPanel(this.reviveEl,view);
    const save=this.storage.getSave();
    if(save.showCast)portrait(this.reviveEl.querySelector('.nb-life-title'),save.hero,['plead','cry'],'nb-cast-life');
  }
  showLastChance(start:number,done:(delta:number)=>void) {
    lastChance(this.reviveEl,start,done);
    const save=this.storage.getSave();
    if(save.showCast)portrait(this.reviveEl.querySelector('.nb-chance'),save.hero,['lastChance'],'nb-cast-chance');
  }
  showShieldRestore() { this.showJudgePopup(pick('30콤보 · 실드 회복','30 combo · Shield restored','30コンボ · シールド回復'),'#82ebff',750); }
  showRunMode(label:string) { this.ingameEl.querySelector<HTMLElement>('.nb-run-mode')!.textContent=label; }

  private renderResult(res: GameEventMap['run:complete']): void {
    const curTrackIdx = BUILTIN_TRACKS.findIndex((t) => t.id === res.trackId);
    const curTrack = curTrackIdx >= 0 ? BUILTIN_TRACKS[curTrackIdx] : BUILTIN_TRACKS[0];
    const nextTrack = curTrackIdx >= 0 && curTrackIdx + 1 < BUILTIN_TRACKS.length ? BUILTIN_TRACKS[curTrackIdx + 1] : null;
    const totalNotes = Math.max(1, res.perfects + res.greats + res.goods + res.bads + res.misses);
    const accPct = accuracyPercent(res.perfects,res.greats,res.goods,totalNotes);

    const rankLetter = !res.cleared
      ? 'C'
      : res.isAllPerfect || accPct >= 98
        ? 'S+'
        : res.isFullCombo || accPct >= 92
          ? 'S'
          : accPct >= 82
            ? 'A'
            : 'B';
    const rankBg =
      rankLetter === 'S+'
        ? 'linear-gradient(135deg,#fde047,#f472b6,#22d3ee)'
        : rankLetter === 'S'
          ? 'linear-gradient(135deg,#facc15,#f97316)'
          : rankLetter === 'A'
            ? 'linear-gradient(135deg,#ec4899,#a855f7)'
            : rankLetter === 'B'
              ? 'linear-gradient(135deg,#38bdf8,#6366f1)'
              : 'linear-gradient(135deg,#64748b,#334155)';
    const stars = !res.cleared ? 0 : rankLetter === 'S+' || rankLetter === 'S' ? 3 : rankLetter === 'A' ? 2 : 1;

    const titleHtml = '<div class="nb-result-title">'+(!res.cleared?'LIVE FAILED':res.isAllPerfect?'ALL PERFECT':res.isFullCombo?'FULL COMBO':'LIVE CLEAR')+'</div>';

    const confettiCols = ['#22d3ee', '#f472b6', '#fde047', '#34d399', '#a855f7', '#fb923c'];
    const confettiHtml = res.cleared
      ? `<div class="nb-confetti-wrap">${Array.from({ length: 24 }, (_, i) => {
          const left = ((i * 37 + 11) % 96) + 2;
          const dur = (2.4 + (i % 5) * 0.45).toFixed(2);
          const delay = ((i % 8) * 0.22).toFixed(2);
          const col = confettiCols[i % confettiCols.length];
          return `<span class="nb-confetti" style="left:${left}%;background:${col};color:${col};animation-duration:${dur}s;animation-delay:-${delay}s;"></span>`;
        }).join('')}</div>`
      : '';

    this.resultEl.innerHTML = `
      ${confettiHtml}
      <div class="nb-glass nb-card nb-res-card">
        <div style="font-size:11px;font-weight:800;color:#94a3b8;letter-spacing:0.6px;">
          ${curTrack.title}
        </div>
        ${titleHtml}
        <div class="nb-rank-emblem-wrap">
          ${res.cleared ? '<div class="nb-rank-sunburst"></div>' : ''}
          <div class="nb-rank-stamp" style="background:${rankBg};box-shadow:0 0 28px rgba(250,204,21,0.55);">${rankLetter}</div>
        </div>
        <div class="nb-res-stars">
          ${[0, 1, 2]
            .map(
              (idx) =>
                `<span class="nb-res-star" style="animation-delay:${(0.14 + idx * 0.14).toFixed(2)}s;${
                  idx < stars ? '' : 'filter:grayscale(1) opacity(0.28);'
                }">${icon('star')}</span>`
            )
            .join('')}
        </div>
        <div id="nb-res-score-roll" style="font-size:40px;font-weight:900;letter-spacing:0.5px;background:linear-gradient(90deg,#ffffff,#67e8f9,#fde047);-webkit-background-clip:text;color:transparent;filter:drop-shadow(0 0 14px rgba(56,189,248,0.55));">0</div>
        <div class="nb-res-pills">
          <span class="nb-res-pill" role="status" id="nb-season-result">${res.settlement?pick('정산 중','Updating','集計中'):res.cleared?localBest:res.gemsEarned>0?pick('참여 보상','Play reward','参加報酬'):pick('보상 없음','No reward','報酬なし')}</span>
          <span class="nb-res-pill" style="color:#f472b6;border-color:rgba(244,114,182,0.5);">${icon('bolt')} ${res.maxCombo} COMBO</span>
          <span class="nb-res-pill" id="nb-res-accuracy" style="color:#67e8f9;border-color:rgba(34,211,238,0.5);">${pick('정확도','Accuracy','精度')} ${accPct}%</span>
          <span class="nb-res-pill" style="color:#6ee7b7;border-color:rgba(52,211,153,0.55);background:rgba(16,185,129,0.22);">${icon('gem')} +${res.gemsEarned}</span>
        </div>
        ${res.timing ? `<div id="nb-timing-summary" style="text-align:center;font-size:11px;color:#dbeafe;font-weight:700;word-break:keep-all;">
          ${pick('평균 오차', 'Avg. error', '平均誤差')} ${res.timing.meanErrorMs} ms ·
          ${pick('빠름', 'Early', '早い')} ${res.timing.fast} · ${pick('늦음', 'Late', '遅い')} ${res.timing.late}
        </div>` : ''}
        <div class="nb-stat-grid" style="grid-template-columns:repeat(5,minmax(0,1fr));gap:4px;">
          <div class="nb-stat-box" style="border-color:rgba(56,189,248,0.35);"><div class="nb-stat-num" style="font-size:15px;color:#38bdf8;">${res.perfects}</div><div class="nb-stat-lbl">PERF</div></div>
          <div class="nb-stat-box" style="border-color:rgba(244,114,182,0.35);"><div class="nb-stat-num" style="font-size:15px;color:#f472b6;">${res.greats}</div><div class="nb-stat-lbl">GREAT</div></div>
          <div class="nb-stat-box" style="border-color:rgba(52,211,153,0.35);"><div class="nb-stat-num" style="font-size:15px;color:#34d399;">${res.goods}</div><div class="nb-stat-lbl">GOOD</div></div>
          <div class="nb-stat-box" style="border-color:rgba(192,132,252,0.35);"><div class="nb-stat-num" style="font-size:15px;color:#c084fc;">${res.bads}</div><div class="nb-stat-lbl">BAD</div></div>
          <div class="nb-stat-box" style="border-color:rgba(251,113,133,0.35);"><div class="nb-stat-num" style="font-size:15px;color:#fb7185;">${res.misses}</div><div class="nb-stat-lbl">MISS</div></div>
        </div>
        <div class="nb-result-actions" style="display:grid;grid-template-columns:${nextTrack && res.cleared ? '0.9fr 0.9fr 1.4fr' : '1fr 1.5fr'};gap:6px;margin-top:2px;">
          <button class="nb-btn nb-sec-btn" id="nb-res-lobby" style="padding:12px 4px;font-size:12px;">${icon('home')}${pick('로비', 'Lobby', 'ロビー')}</button>
          <button class="nb-btn nb-sec-btn" id="nb-res-retry" style="padding:12px 4px;font-size:12px;border-color:rgba(56,189,248,0.55);color:#bae6fd;">${icon('reset')}${pick('다시', 'Retry', 'リトライ')}</button>
          ${
            nextTrack && res.cleared
              ? `<button class="nb-btn nb-play-btn" id="nb-res-next" style="font-size:13px;padding:12px 6px;letter-spacing:0;">${icon('play')}${pick('다음 곡', 'Next Song', '次の曲')}</button>`
              : ''
          }
        </div>
      </div>
    `;
    const save=this.storage.getSave();
    if(save.showCast){
      const pose=castFinish(res.cleared,res.isFullCombo,res.isAllPerfect);
      portrait(this.resultEl.querySelector('.nb-rank-emblem-wrap'),save.hero,
        res.cleared?[pose,'heart','victory']:['sleep'],'nb-cast-award');
    }
    // Joyful fast count-up score animation (0 -> final score in 550ms!)
    const scoreRollEl = this.resultEl.querySelector<HTMLElement>('#nb-res-score-roll')!;
    const rollStart = performance.now();
    const tickRoll = (now: number) => {
      const t = Math.min(1, (now - rollStart) / 550);
      const eased = 1 - Math.pow(1 - t, 3);
      scoreRollEl.textContent = Math.round(res.score * eased).toLocaleString();
      if (t < 1) requestAnimationFrame(tickRoll);
    };
    requestAnimationFrame(tickRoll);

    const receipt=this.resultEl.querySelector<HTMLElement>('#nb-season-result')!;
    if(res.settlement)void res.settlement.then(r=>{
      if(r)this.storage.noteCastTier(r.tier);
      if(receipt.isConnected) {
        if(!r)receipt.textContent=pick('정산 확인 불가','Result pending','集計未確認');
        else {
          const notes={paid:'',revived:pick('부활 사용','Revived','復活あり'),accuracy:pick('정확도 85% 미만','Below 85%','精度85%未満'),daily:dailyLimit,reserve:pick('잔액 한도','Coin cap','所持上限')};
          const reason=notes[r.reason];
          receipt.textContent=tierName(r.tier)+' '+place(r.rank)+' · +'+r.earned.toLocaleString()+pick(' 코인',' coins','コイン')+(reason?' · '+reason:'');
          if(Number.isFinite(r.precision))this.resultEl.querySelector('#nb-res-accuracy')!.textContent=pick('정확도 ','Accuracy ','精度 ')+r.precision+'%';
        }
      }
      if (r) void this.syncServerRank();
    });
    this.resultEl.querySelector('#nb-res-lobby')!.addEventListener('click', () => this.cb.onReturnLobby());
    this.resultEl.querySelector('#nb-res-retry')!.addEventListener('click', () => this.cb.onPlayAgain());
    this.resultEl.querySelector('#nb-res-next')?.addEventListener('click', () => {
      if (nextTrack) {
        if (this.selectedMode === 'STAGE_TOUR' && nextTrack.stageNo === HARDCORE_START) {
          this.tourTrackId = curTrack.id;
          this.selectedMode = 'HARDCORE';
        }
        this.selectedTrackId = nextTrack.id;
        this.cb.onStartPlay(nextTrack.id, this.selectedMode);
      }
    });
  }
}
