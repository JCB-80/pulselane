/** The client previews these rules. Balances, counters, rank and calendar belong to the server. */
export const BASE_COINS = [
  20,30,40,50,60, 80,110,140,180,220,270, 330,400,480,570,670,780,
  920,1080,1280,1540, 1900,2400,3100,4100,
] as const;
// Only constrain deposits from the selected song. Never trim an existing balance.
const STARTER_LIMITS = [60,120,200,300,400] as const;
export const REVIVE_SPEND = [[30000,6],[10000,4],[1,2]] as const;
export const DAILY_STARTER = [100,25,10] as const;
export const DAILY_STANDARD = [100,50,25] as const;
export const SKILL_RATES = [[98,100],[95,80],[90,50],[85,20]] as const;
export const TIERS = ['브론즈','실버','골드','플래티넘','다이아몬드','마스터'] as const;
const REQUIREMENTS = [[0,0,0],[6,1500,1350],[12,6000,5500],[18,20000,18500],
  [22,50000,47000],[25,100000,95000]] as const;
export type Payment = 'coin' | 'ad' | 'vip';
export type Finish = 'clear' | 'fc' | 'ap';
export const DAY = 86400000;
export const EPOCH = Date.parse('2026-12-14T00:00:00+09:00');
export function seasonAt(time: number) {
  const day = Math.floor((time-EPOCH)/DAY);
  const week = Math.floor(day/7);
  const season = 1 + Math.floor(day/28);
  const end = EPOCH + season*28*DAY;
  return { day, week, season, end, locked: time >= end-3600000 };
}

export function dailyPicks(highest: number, day: number): number[] {
  const hi = Math.max(1,highest);
  const choices = Array.from({length:Math.min(hi,3)},(_,i)=>hi-i);
  if (choices.length===3) choices.splice(((day+hi)%3+3)%3,1);
  return choices.sort((a,b)=>a-b);
}
function base(stage: number) {
  if (!Number.isInteger(stage) || !BASE_COINS[stage-1]) throw new RangeError('Invalid stage');
  return BASE_COINS[stage-1];
}

export function starterLimit(stage:number):number|null {
  base(stage);
  return STARTER_LIMITS[stage-1]??null;
}

/** Gross score multipliers, combo and purchased items have no part in accuracy.
 * Truncate at one decimal so 89.96% cannot round into the 90% payout. */
export function accuracyPercent(perfect:number,great:number,good:number,judged:number) {
  return Math.floor((1000*perfect+700*great+400*good)/Math.max(1,judged))/10;
}
export function skillRate(percent:number) {
  if (!Number.isFinite(percent)||percent<0||percent>100) throw new RangeError('Invalid accuracy');
  return SKILL_RATES.find(([minimum])=>percent>=minimum)?.[1]??0;
}
export function reviveDiscount(seasonKrw:number) {
  if (!Number.isSafeInteger(seasonKrw)||seasonKrw<0) throw new RangeError('Invalid spend');
  return REVIVE_SPEND.find(([threshold])=>seasonKrw>=threshold)?.[1]??0;
}
export function reviveCost(stage:number, turn:number, method:Payment='coin',discount:number=0):number {
  if (![1,2,3].includes(turn)) throw new RangeError('Invalid revive');
  if (discount!==0 && !REVIVE_SPEND.some(([,rate])=>rate===discount)) throw new RangeError('Invalid discount');
  const full=Math.ceil(base(stage)*[70,110,160][turn-1]/100);
  if(method==='vip')return 0;
  if(method==='ad')return Math.ceil(full/4);
  return full-Math.floor(full*discount/100);
}
export function dailyRate(stage:number,turn:number) {
  if (!Number.isSafeInteger(turn)||turn<1)throw new RangeError('Invalid reward');
  const rates=starterLimit(stage)==null?DAILY_STANDARD:DAILY_STARTER;
  return rates[turn-1]??0;
}

/** Multiply first, then round down once. An eligible fraction earns one coin. */
export function reward(stage:number,turn:number,finish:Finish,featured:boolean,percent=100):number {
  const bonus=finish==='ap'?15:finish==='fc'?12:10;
  const pick=featured&&turn===1?3:2;
  const numerator=base(stage)*dailyRate(stage,turn)*skillRate(percent)*bonus*pick;
  return numerator>0 ? Math.max(1,Math.floor(numerator/200000)) : 0;
}
export type PayoutReason='paid'|'revived'|'accuracy'|'daily'|'reserve';
export interface Payout {earned:number;reason:PayoutReason}
export function settleCoins(stage:number,turn:number,finish:Finish,featured:boolean,
    percent:number,coins:number,revived:boolean):Payout {
  if(!Number.isSafeInteger(coins)||coins<0)throw new RangeError('Invalid balance');
  const gross=reward(stage,turn,finish,featured,percent);
  if(revived)return {earned:0,reason:'revived'};
  if(!dailyRate(stage,turn))return {earned:0,reason:'daily'};
  if(!skillRate(percent))return {earned:0,reason:'accuracy'};
  const cap=starterLimit(stage);
  const room=cap==null?gross:Math.max(0,cap-coins);
  return {earned:Math.min(room,gross),reason:room<gross?'reserve':'paid'};
}
export function tierFor(highest: number, coins: number, last: number) {
  for (let i=REQUIREMENTS.length-1;i>0;i--) {
    const [stage,promote,demote]=REQUIREMENTS[i];
    if (highest>=stage && coins>=(last>=i?demote:promote)) return i;
  }
  return 0;
}
export interface Standing {
  id:string; highest:number; coins:number; tier:number; fc:number; reached:number;
}
export function rankPlayers<T extends Standing>(members: readonly T[]) {
  const order = members.map(m=>({...m,rating:m.highest*2000+m.coins,tier:tierFor(m.highest,m.coins,m.tier)}));
  // Apply the seat limit to all eligible contenders before the final sort.
  const compare = (a:typeof order[number],b:typeof order[number]) =>
    b.tier-a.tier || b.rating-a.rating || b.fc-a.fc || a.reached-b.reached || a.id.localeCompare(b.id);
  order.sort(compare);
  for (let i=100;i<order.length && order[i].tier===5;i++) order[i].tier=4;
  return order.sort(compare);
}
export type BeatGuard = {shield:number;streak:number;used:boolean};
export function beatGuard(g: BeatGuard, grade:string): 'shield'|'chance'|'death'|'restore'|'continue' {
  if (grade==='GREAT'||grade==='PERFECT') {
    if (!g.shield && ++g.streak>=30) { g.shield=1; g.streak=0; return 'restore'; }
  } else {
    g.streak=0;
    if (grade==='BAD'||grade==='MISS') {
      if (g.shield) { g.shield=0; return 'shield'; }
      if (!g.used) { g.used=true; return 'chance'; }
      return 'death';
    }
  }
  return 'continue';
}
