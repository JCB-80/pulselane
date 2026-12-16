import { pick } from '../i18n/i18n.ts';
import { claimed, equipped, free, premium, priceChanged, saveFailed } from '../i18n/shop.ts';
import { isGuest, isHero, unlockedActors } from '../config/cast.ts';
import {
  BUILTIN_TRACKS,
  GAME_CONFIG,
  BALL_SKINS, NOTE_SKINS, HIT_SOUND_PACKS, PROFILE_TITLE_CATALOG, BEAM_SHAPE_CATALOG,
  HIT_EFFECT_CATALOG,
  isWingEffect,
  SEASON_PASS_TIERS,
  STAGE_DECORS,
  RAIL_EQS,
  PERFORMANCE_PACKS,
  type PerformancePackId,
  type RailEqId,
  type BeamShapeId,
  type HitEffectId,
  type HitSoundPackId,
  type NoteSkinId,
  type ProfileTitleId,
  type StageDecorId,
} from '../config/gameConfig.ts';
import type { GhostSample } from '../modes/GhostRaceMode';

export interface PlayerSaveData {
  hero:number;
  monster:number;
  bestCastTier:number;
  showCast:boolean;
  gems: number;
  adFreePass: boolean;
  seasonPassPremium: boolean;
  seasonXp: number;
  claimedFreeTiers: number[];
  claimedPremTiers: number[];
  firstGemPurchaseDone: boolean;
  emergencyOfferUsed: boolean;
  shields: number;
  reviveTickets: number;
  lastFreeGemMs: number;
  freeGemDateKey: string;
  freeGemDailyCount: number;
  equippedSkin: string;
  unlockedSkins: string[];
  equippedNoteSkin: NoteSkinId;
  unlockedNoteSkins: NoteSkinId[];
  equippedHitSound: HitSoundPackId;
  unlockedHitSounds: HitSoundPackId[];
  equippedHitEffect: HitEffectId;
  unlockedHitEffects: HitEffectId[];
  equippedPerformancePack: PerformancePackId | null;
  unlockedPerformancePacks: PerformancePackId[];
  equippedBeamShape: BeamShapeId;
  equippedRailEq: RailEqId;
  unlockedRailEqs: RailEqId[];
  unlockedBeamShapes: BeamShapeId[];
  equippedTitle: ProfileTitleId;
  unlockedTitles: ProfileTitleId[];
  unlockedDecors: StageDecorId[];
  equippedDecors: StageDecorId[];
  syncOffsetSec: number;
  swipeSensitivity: number;
  noteSpeed: number;
  highScores: Record<string, number>;
  clearedStages: number[];
  bestGhosts: Record<string, GhostSample[]>;
}

const STORAGE_KEY = 'neon_bounce_overdrive_save_v1';

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export class OfflineStorage {
  private data: PlayerSaveData;
  private saveKey=STORAGE_KEY;

  bindPlayer(id:string) {
    if(!id) throw new Error('unauthorized');
    const key='madhand.save.owner';
    try {
      if(!localStorage.getItem(key)) localStorage.setItem(key,id);
      this.saveKey=localStorage.getItem(key)===id?STORAGE_KEY:STORAGE_KEY+':'+id;
    } catch {this.saveKey=STORAGE_KEY+':'+id;}
    this.data=this.load();
  }

  constructor() {
    this.data = this.load();
  }

  private load(): PlayerSaveData {
    try {
      const raw = localStorage.getItem(this.saveKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PlayerSaveData>;
        const unlockedRailEqs = RAIL_EQS.filter(s => s.priceGems === 0 ||
          (Array.isArray(parsed.unlockedRailEqs) && parsed.unlockedRailEqs.includes(s.id))).map(s => s.id);
        const unlockedPerformancePacks = PERFORMANCE_PACKS.filter(pack =>
          Array.isArray(parsed.unlockedPerformancePacks) && parsed.unlockedPerformancePacks.includes(pack.id)
        ).map(pack => pack.id);
        const bestCastTier=Number.isInteger(parsed.bestCastTier)&&parsed.bestCastTier!>=0&&parsed.bestCastTier!<=5?parsed.bestCastTier!:0;
        const heroes=unlockedActors(bestCastTier,Array.isArray(parsed.claimedPremTiers)?parsed.claimedPremTiers:[]);
        return {
          bestCastTier,showCast:parsed.showCast!==false,
          hero:isHero(parsed.hero)&&heroes.includes(parsed.hero)?parsed.hero:1,
          monster:isGuest(parsed.monster)?parsed.monster:0,
          unlockedPerformancePacks,
          equippedPerformancePack: unlockedPerformancePacks.find(id => id === parsed.equippedPerformancePack) ?? null,
          unlockedRailEqs,
          equippedRailEq: unlockedRailEqs.find(id => id === parsed.equippedRailEq) ?? 'eq_neon',
          gems: typeof parsed.gems === 'number' ? parsed.gems : 120,
          adFreePass: !!parsed.adFreePass,
          seasonPassPremium: !!parsed.seasonPassPremium,
          seasonXp: typeof parsed.seasonXp === 'number' ? parsed.seasonXp : 0,
          claimedFreeTiers: Array.isArray(parsed.claimedFreeTiers) ? parsed.claimedFreeTiers : [],
          claimedPremTiers: Array.isArray(parsed.claimedPremTiers) ? parsed.claimedPremTiers : [],
          firstGemPurchaseDone: !!parsed.firstGemPurchaseDone,
          emergencyOfferUsed: !!parsed.emergencyOfferUsed,
          shields: typeof parsed.shields === 'number' ? parsed.shields : 1,
          reviveTickets: typeof parsed.reviveTickets === 'number' ? parsed.reviveTickets : 1,
          lastFreeGemMs: typeof parsed.lastFreeGemMs === 'number' ? parsed.lastFreeGemMs : 0,
          freeGemDateKey: typeof parsed.freeGemDateKey === 'string' ? parsed.freeGemDateKey : todayKey(),
          freeGemDailyCount: typeof parsed.freeGemDailyCount === 'number' ? parsed.freeGemDailyCount : 0,
          equippedSkin: parsed.equippedSkin || 'cyber_core',
          unlockedSkins: Array.isArray(parsed.unlockedSkins) ? parsed.unlockedSkins : ['cyber_core'],
          equippedNoteSkin: (parsed.equippedNoteSkin as NoteSkinId) || 'classic_neon',
          unlockedNoteSkins: Array.isArray(parsed.unlockedNoteSkins) ? parsed.unlockedNoteSkins : ['classic_neon'],
          equippedHitSound: (parsed.equippedHitSound as HitSoundPackId) || 'piano_soft',
          unlockedHitSounds: Array.isArray(parsed.unlockedHitSounds) ? parsed.unlockedHitSounds : ['piano_soft'],
          equippedHitEffect: (parsed.equippedHitEffect as HitEffectId) || 'neon_ring',
          unlockedHitEffects: Array.isArray(parsed.unlockedHitEffects) ? parsed.unlockedHitEffects : ['neon_ring'],
          equippedBeamShape: (parsed.equippedBeamShape as BeamShapeId) || 'classic_beam',
          unlockedBeamShapes: Array.isArray(parsed.unlockedBeamShapes) ? parsed.unlockedBeamShapes : ['classic_beam'],
          equippedTitle: (parsed.equippedTitle as ProfileTitleId) || 'none',
          unlockedTitles: Array.isArray(parsed.unlockedTitles) ? parsed.unlockedTitles : ['none'],
          unlockedDecors: Array.isArray(parsed.unlockedDecors) ? parsed.unlockedDecors : [],
          equippedDecors: Array.isArray(parsed.equippedDecors) ? parsed.equippedDecors : [],
          syncOffsetSec: typeof parsed.syncOffsetSec === 'number' ? parsed.syncOffsetSec : 0,
          swipeSensitivity:
            typeof parsed.swipeSensitivity === 'number'
              ? parsed.swipeSensitivity
              : GAME_CONFIG.DEFAULT_SWIPE_SENSITIVITY,
          noteSpeed: typeof parsed.noteSpeed === 'number' ? parsed.noteSpeed : 9.5,
          highScores: parsed.highScores || {},
          clearedStages: Array.isArray(parsed.clearedStages) ? parsed.clearedStages : [],
          bestGhosts: parsed.bestGhosts || {},
        };
      }
    } catch {
      // ignore corrupt storage
    }
    return {
      hero:1,monster:0,bestCastTier:0,showCast:true,
      gems: 0,
      adFreePass: false,
      seasonPassPremium: false,
      seasonXp: 0,
      claimedFreeTiers: [],
      claimedPremTiers: [],
      firstGemPurchaseDone: false,
      emergencyOfferUsed: false,
      shields: 1,
      reviveTickets: 1,
      lastFreeGemMs: 0,
      freeGemDateKey: todayKey(),
      freeGemDailyCount: 0,
      equippedSkin: 'cyber_core',
      unlockedSkins: ['cyber_core'],
      equippedNoteSkin: 'classic_neon',
      unlockedNoteSkins: ['classic_neon'],
      equippedHitSound: 'piano_soft',
      unlockedHitSounds: ['piano_soft'],
      equippedHitEffect: 'neon_ring',
      unlockedHitEffects: ['neon_ring'],
      equippedPerformancePack: null,
      unlockedPerformancePacks: [],
      equippedBeamShape: 'classic_beam',
      equippedRailEq: 'eq_neon',
      unlockedRailEqs: ['eq_neon'],
      unlockedBeamShapes: ['classic_beam'],
      equippedTitle: 'none',
      unlockedTitles: ['none'],
      unlockedDecors: [],
      equippedDecors: [],
      syncOffsetSec: 0,
      swipeSensitivity: GAME_CONFIG.DEFAULT_SWIPE_SENSITIVITY,
      noteSpeed: 9.5,
      highScores: {},
      clearedStages: [],
      bestGhosts: {},
    };
  }

  private persist(snapshot = this.data): boolean {
    try {
      localStorage.setItem(this.saveKey, JSON.stringify(snapshot));
      return true;
    } catch {
      return false;
    }
  }

  getSave(): PlayerSaveData {
    return this.data;
  }

  private updateCast(changes:Partial<Pick<PlayerSaveData,'hero'|'monster'|'showCast'|'bestCastTier'>>){
    if(!this.persist({...this.data,...changes}))return false;
    Object.assign(this.data,changes);
    return true;
  }

  noteCastTier(level:number){
    if(Number.isInteger(level)&&level>this.data.bestCastTier&&level<=5)this.updateCast({bestCastTier:level});
  }

  setCastVisible(on:boolean){return this.updateCast({showCast:on});}

  equipActor(id:number){
    if(isGuest(id))return this.updateCast({monster:id,showCast:true});
    const {bestCastTier,claimedPremTiers}=this.data;
    if(!isHero(id)||!unlockedActors(bestCastTier,claimedPremTiers).includes(id))return false;
    return this.updateCast({hero:id,showCast:true});
  }

  addGems(amount: number): number {
    this.data.gems = Math.max(0, this.data.gems + amount);
    this.persist();
    return this.data.gems;
  }

  spendGems(amount: number): boolean {
    if (this.data.gems < amount) return false;
    this.data.gems -= amount;
    this.persist();
    return true;
  }

  activateRemoveAds(bonusGems = 100): void {
    this.data.adFreePass = true;
    this.data.gems += bonusGems;
    this.persist();
  }

  activateVipPass(bonusGems = 500): void {
    this.data.adFreePass = true;
    this.data.gems += bonusGems;
    this.data.shields += 3;
    this.data.reviveTickets += 3;
    if (!this.data.unlockedSkins.includes('vip_solaris')) {
      this.data.unlockedSkins.push('vip_solaris');
    }
    this.data.equippedSkin = 'vip_solaris';
    this.unlockAndEquipDecors(['woofer_speaker', 'club_spotlights']);
    if (!this.data.unlockedHitEffects.includes('holo_shockwave')) {
      this.data.unlockedHitEffects.push('holo_shockwave');
    }
    this.data.equippedHitEffect = 'holo_shockwave';
    if (!this.data.unlockedBeamShapes.includes('aurora_flame')) {
      this.data.unlockedBeamShapes.push('aurora_flame');
    }
    this.data.equippedBeamShape = 'aurora_flame';
    if (!this.data.unlockedTitles.includes('vip_legend')) {
      this.data.unlockedTitles.push('vip_legend');
    }
    this.data.equippedTitle = 'vip_legend';
    this.persist();
  }

  activateConcertPack(bonusGems = 200): void {
    this.data.gems += bonusGems;
    this.unlockAndEquipDecors(['woofer_speaker', 'club_spotlights', 'side_equalizer']);
    if (!this.data.unlockedHitEffects.includes('gold_fireworks')) {
      this.data.unlockedHitEffects.push('gold_fireworks');
    }
    this.data.equippedHitEffect = 'gold_fireworks';
    this.persist();
  }

  activateSeasonPass(bonusGems = 100): void {
    this.data.seasonPassPremium = true;
    this.data.gems += bonusGems;
    if (!this.data.unlockedTitles.includes('stage_king')) {
      this.data.unlockedTitles.push('stage_king');
    }
    this.data.equippedTitle = 'stage_king';
    this.persist();
  }

  activateEmergencyPack(): void {
    this.data.emergencyOfferUsed = true;
    this.data.shields += 5;
    this.data.reviveTickets += 3;
    this.persist();
  }

  creditGemPack(amount:number):{isFirst:boolean; awarded:number}|null {
    const isFirst = !this.data.firstGemPurchaseDone;
    const awarded = isFirst ? amount*2 : amount;
    if (!Number.isSafeInteger(awarded) || awarded <= 0) return null;
    const next = {...this.data, gems:this.data.gems+awarded, firstGemPurchaseDone:true};
    if (!this.persist(next)) return null;
    Object.assign(this.data, next);
    return {isFirst, awarded};
  }

  addSeasonXp(xp: number): number {
    this.data.seasonXp = Math.max(0, this.data.seasonXp + xp);
    this.persist();
    return this.data.seasonXp;
  }

  claimSeasonTier(level: number, isPrem: boolean): { ok: boolean; msg: string } {
    const tier = SEASON_PASS_TIERS.find((t) => t.level === level);
    if (!tier) return { ok: false, msg: pick('패스 단계 없음','Tier not found','対象レベルなし') };
    if (this.data.seasonXp < tier.xpRequired) return { ok: false, msg: `XP ${this.data.seasonXp}/${tier.xpRequired}` };
    if (isPrem && !this.data.seasonPassPremium)
      return { ok: false, msg: pick('프리미엄 패스 전용','Premium pass required','プレミアムパス限定') };
    const key = isPrem ? 'claimedPremTiers' : 'claimedFreeTiers';
    if (this.data[key].includes(level)) return {ok:false, msg:claimed};
    const next = { ...this.data, [key]: [...this.data[key], level] };
    next.gems += isPrem ? tier.premGems : tier.freeGems;
    const item = isPrem && tier.premUnlock;
    if (item) {
      if (item.kind === 'decor') {
        const id = item.id as StageDecorId;
        if (!next.unlockedDecors.includes(id)) next.unlockedDecors = [...next.unlockedDecors, id];
        if (!next.equippedDecors.includes(id)) next.equippedDecors = [...next.equippedDecors, id];
      } else if (item.kind === 'noteSkin') {
        const id = item.id as NoteSkinId;
        if (!next.unlockedNoteSkins.includes(id)) next.unlockedNoteSkins = [...next.unlockedNoteSkins, id];
        next.equippedNoteSkin = id;
      } else {
        const id = item.id as HitSoundPackId;
        if (!next.unlockedHitSounds.includes(id)) next.unlockedHitSounds = [...next.unlockedHitSounds, id];
        next.equippedHitSound = id;
      }
    }
    if (!this.persist(next)) return {ok:false, msg:saveFailed};
    Object.assign(this.data, next);
    return {ok:true, msg:`${isPrem ? premium : free} Lv.${level} · ${claimed}`};
  }

  buyOrEquipNoteSkin(id: NoteSkinId, priceGems: number): { ok: boolean; msg: string } {
    const spec=NOTE_SKINS.find(s=>s.id===id);
    if(!spec || spec.priceGems!==priceGems)return {ok:false,msg:priceChanged};
    const items=this.data.unlockedNoteSkins;
    const owned=items.includes(id);
    return this.equipCosmetic(owned?0:spec.priceGems,{
      equippedNoteSkin:id,unlockedNoteSkins:owned?items:[...items,id],
    },equipped(owned));
  }

  buyOrEquipHitSound(id: HitSoundPackId, priceGems: number): { ok: boolean; msg: string } {
    const spec = HIT_SOUND_PACKS.find(sound => sound.id === id);
    if (!spec || spec.priceGems !== priceGems) return { ok:false, msg:priceChanged };
    const items = this.data.unlockedHitSounds;
    const owned = items.includes(id);
    return this.equipCosmetic(owned ? 0 : spec.priceGems, {
      equippedHitSound:id, unlockedHitSounds:owned ? items : [...items, id],
    }, equipped(owned));
  }

  private equipCosmetic(cost: number, change: Partial<PlayerSaveData>, message: string): { ok: boolean; msg: string } {
    if (this.data.gems < cost) return { ok: false, msg: pick('젬 부족 · 필요 '+cost+'젬','Requires '+cost+' gems',cost+'ジェム必要です') };
    // Write the ownership and balance together. Keep the live object unchanged on failure.
    const next = { ...this.data, ...change, gems: this.data.gems - cost };
    if (!this.persist(next)) return { ok: false, msg: saveFailed };
    Object.assign(this.data, next);
    return { ok: true, msg: message };
  }

  buyOrEquipHitEffect(id: HitEffectId, priceGems: number): { ok: boolean; msg: string } {
    const item=HIT_EFFECT_CATALOG.find(effect=>effect.id===id);
    const items = this.data.unlockedHitEffects;
    const owned = items.includes(id);
    if(!item || (!owned && priceGems!==item.priceGems))return {ok:false,msg:priceChanged};
    return this.equipCosmetic(owned ? 0 : item.priceGems, {
      equippedHitEffect: id, unlockedHitEffects: owned ? items : [...items, id],
    }, equipped(owned));
  }

  setPerformancePack(id: PerformancePackId | null): { ok: boolean; msg: string } {
    if (id === null) return this.equipCosmetic(0, { equippedPerformancePack: null }, pick('이전 빛기둥과 EQ로 복원','Previous beam and EQ restored','元の光柱とEQに戻しました'));
    const pack = PERFORMANCE_PACKS.find(item => item.id === id);
    if (!pack) return { ok: false, msg: pick('팩 없음','Pack not found','パックなし') };
    const items = this.data.unlockedPerformancePacks;
    const owned = items.includes(id);
    // Leave the individual slots intact so removing the set is reversible.
    return this.equipCosmetic(owned ? 0 : pack.priceGems, {
      equippedPerformancePack: id, unlockedPerformancePacks: owned ? items : [...items, id],
    }, equipped(owned));
  }

  buyOrEquipBeamShape(id: BeamShapeId, priceGems: number): { ok: boolean; msg: string } {
    const spec = BEAM_SHAPE_CATALOG.find(beam => beam.id === id);
    if (!spec || spec.priceGems !== priceGems) return { ok:false, msg:priceChanged };
    const items = this.data.unlockedBeamShapes;
    const owned = items.includes(id);
    return this.equipCosmetic(owned ? 0 : priceGems, {
      equippedPerformancePack: null,
      equippedBeamShape: id, unlockedBeamShapes: owned ? items : [...items, id],
    }, equipped(owned));
  }

  restoreServerCosmetics(ids:readonly string[]):boolean {
    const change:Partial<PlayerSaveData>={};
    const add=RAIL_EQS.filter(spec=>ids.includes(spec.id) && !this.data.unlockedRailEqs.includes(spec.id));
    if(add.length) change.unlockedRailEqs=[...this.data.unlockedRailEqs,...add.map(s=>s.id)];
    if(ids.includes('taiko_drum') && !this.data.unlockedHitSounds.includes('taiko_drum'))
      change.unlockedHitSounds=[...this.data.unlockedHitSounds,'taiko_drum'];
    if(ids.includes('holo_rainbow') && !this.data.unlockedNoteSkins.includes('holo_rainbow'))
      change.unlockedNoteSkins=[...this.data.unlockedNoteSkins,'holo_rainbow'];
    const wings=HIT_EFFECT_CATALOG.filter(s=>isWingEffect(s.id) && ids.includes(s.id) && !this.data.unlockedHitEffects.includes(s.id));
    if(wings.length)change.unlockedHitEffects=[...this.data.unlockedHitEffects,...wings.map(s=>s.id)];
    return !Object.keys(change).length || this.equipCosmetic(0,change,'').ok;
  }

  buyOrEquipRailEq(id: RailEqId): { ok: boolean; msg: string } {
    const spec = RAIL_EQS.find(s => s.id === id);
    if (!spec) return { ok: false, msg: pick('레일 EQ 없음','EQ not found','EQなし') };
    const items = this.data.unlockedRailEqs;
    const owned = items.includes(id);
    return this.equipCosmetic(owned ? 0 : spec.priceGems, {
      equippedPerformancePack: null,
      equippedRailEq: id, unlockedRailEqs: owned ? items : [...items, id],
    }, equipped(owned));
  }

  buyOrEquipTitle(id: ProfileTitleId, priceGems: number): { ok: boolean; msg: string } {
    const spec = PROFILE_TITLE_CATALOG.find(title => title.id === id);
    if (!spec || spec.priceGems !== priceGems) return { ok:false, msg:priceChanged };
    const items = this.data.unlockedTitles;
    const owned = items.includes(id);
    return this.equipCosmetic(owned ? 0 : spec.priceGems, {
      equippedTitle:id, unlockedTitles:owned ? items : [...items, id],
    }, equipped(owned));
  }

  private unlockAndEquipDecors(ids: StageDecorId[]): void {
    for (const id of ids) {
      if (!this.data.unlockedDecors.includes(id)) this.data.unlockedDecors.push(id);
      if (!this.data.equippedDecors.includes(id)) this.data.equippedDecors.push(id);
    }
  }

  buyOrToggleDecor(id: StageDecorId, priceGems: number): { ok: boolean; msg: string } {
    const spec = STAGE_DECORS.find(d => d.id === id);
    if (!spec || spec.priceGems !== priceGems) return { ok: false, msg: priceChanged };
    const { unlockedDecors, equippedDecors } = this.data;
    const owned = unlockedDecors.includes(id);
    const remove = owned && equippedDecors.includes(id);
    return this.equipCosmetic(owned ? 0 : spec.priceGems, {
      unlockedDecors: owned ? unlockedDecors : [...unlockedDecors, id],
      equippedDecors: remove ? equippedDecors.filter(d => d !== id) : [...new Set([...equippedDecors, id])],
    }, remove ? pick('무대에서 해제','Removed from stage','ステージから外しました') : equipped(owned));
  }

  addShields(qty: number): void {
    this.data.shields = Math.max(0, this.data.shields + qty);
    this.persist();
  }

  buyConsumable(kind: 'shield' | 'revive', priceGems: number, qty = 1): boolean {
    if (this.data.gems < priceGems) return false;
    this.data.gems -= priceGems;
    if (kind === 'shield') this.data.shields += qty;
    else this.data.reviveTickets += qty;
    this.persist();
    return true;
  }

  consumeShield(): boolean {
    if (this.data.shields <= 0) return false;
    this.data.shields--;
    this.persist();
    return true;
  }

  consumeReviveTicket(): boolean {
    if (this.data.reviveTickets <= 0) return false;
    this.data.reviveTickets--;
    this.persist();
    return true;
  }

  getFreeGemStatus(): { ok: boolean; remainSec: number; remainToday: number } {
    const today = todayKey();
    if (this.data.freeGemDateKey !== today) {
      this.data.freeGemDateKey = today;
      this.data.freeGemDailyCount = 0;
      this.persist();
    }
    const remainToday = Math.max(0, GAME_CONFIG.FREE_GEM_DAILY_LIMIT - this.data.freeGemDailyCount);
    const elapsedSec = (Date.now() - this.data.lastFreeGemMs) / 1000;
    const remainSec = Math.max(0, Math.ceil(GAME_CONFIG.FREE_GEM_COOLDOWN_SEC - elapsedSec));
    return { ok: remainToday > 0 && remainSec <= 0, remainSec, remainToday };
  }

  claimFreeGemReward(): boolean {
    const st = this.getFreeGemStatus();
    if (!st.ok) return false;
    this.data.gems += GAME_CONFIG.FREE_GEM_REWARD_AMOUNT;
    this.data.freeGemDailyCount++;
    this.data.lastFreeGemMs = Date.now();
    this.persist();
    return true;
  }

  unlockOrEquipSkin(skinId: string, price: number): boolean {
    const item = BALL_SKINS.find(skin => skin.id === skinId);
    if (!item || item.priceGems !== price) return false;
    const items = this.data.unlockedSkins;
    const owned = items.includes(skinId);
    return this.equipCosmetic(owned ? 0 : price, {
      equippedSkin:skinId, unlockedSkins:owned ? items : [...items, skinId],
    }, equipped(owned)).ok;
  }

  setSyncOffset(sec: number): void {
    this.data.syncOffsetSec = sec;
    this.persist();
  }

  setSwipeSensitivity(v: number): void {
    this.data.swipeSensitivity = v;
    this.persist();
  }

  setNoteSpeed(v: number): void {
    this.data.noteSpeed = Math.max(6.0, Math.min(12.0, v));
    this.persist();
  }

  markStageCleared(stageNo: number): void {
    if (stageNo <= 0) return;
    if (!this.data.clearedStages.includes(stageNo)) {
      this.data.clearedStages.push(stageNo);
      this.data.clearedStages.sort((a, b) => a - b);
      this.persist();
    }
  }

  getMaxUnlockedStage(): number {
    let unlocked = 1;
    while (this.data.clearedStages.includes(unlocked) && unlocked < BUILTIN_TRACKS.length) {
      unlocked++;
    }
    return unlocked;
  }

  isStageUnlocked(stageNo: number): boolean {
    if (stageNo <= 1) return true;
    return stageNo <= this.getMaxUnlockedStage();
  }

  recordTrackResult(trackId: string, score: number, ghost: GhostSample[]): boolean {
    const prev = this.data.highScores[trackId] || 0;
    if (score > prev) {
      this.data.highScores[trackId] = score;
      if (ghost.length > 8) this.data.bestGhosts[trackId] = ghost;
      this.persist();
      return true;
    }
    return false;
  }

  getBestGhost(trackId: string): GhostSample[] | null {
    return this.data.bestGhosts[trackId] || null;
  }
}
