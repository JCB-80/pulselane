import type { SekaiJudgeGrade } from '../gameplay/SekaiChart';
import type { GameStateId } from './StateMachine';
import type { MissReason, PressFeedback } from '../gameplay/InputFeedback';

export interface GameEventMap {
  'state:changed': { from: GameStateId; to: GameStateId };
  'landing:judged': {
    grade: SekaiJudgeGrade;
    lane: number;
    combo: number;
    scoreDelta: number;
    timingBias: 'EXACT' | 'FAST' | 'LATE';
    timingMs?: number;
    isCritical: boolean;
    isFlick: boolean;
    isHold: boolean;
    reason?: MissReason;
  };
  'input:feedback': { reason: PressFeedback };
  'shield:blocked': { remainShields: number };
  'fever:changed': { active: boolean; gauge: number; multiplier: number };
  'hud:update': {
    score: number;
    rank: 'D' | 'C' | 'B' | 'A' | 'S' | 'S+';
    rankProgress: number;
    combo: number;
    maxCombo: number;
    progress: number;
    feverGauge: number;
    feverActive: boolean;
    life: number;
    maxLife: number;
    shields: number;
    shieldCombo:number;
    speedMult: number;
    bpm: number;
    audioSuspended: boolean;
    ghostDelta: number | null;
  };
  'run:complete': {
    trackId: string;
    cleared: boolean;
    score: number;
    maxCombo: number;
    perfects: number;
    greats: number;
    goods: number;
    bads: number;
    misses: number;
    isFullCombo: boolean;
    isAllPerfect: boolean;
    gemsEarned: number;
    settlement?: Promise<import('../services/ServerRankClient').Receipt|null>;
    timing: { meanErrorMs: number; fast: number; late: number } | null;
  };
}

type Handler<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameEventMap, Set<Handler<unknown>>>();

  on<K extends keyof GameEventMap>(event: K, handler: Handler<GameEventMap[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as Handler<unknown>);
    return () => {
      set?.delete(handler as Handler<unknown>);
    };
  }

  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      (fn as Handler<GameEventMap[K]>)(payload);
    }
  }
}
