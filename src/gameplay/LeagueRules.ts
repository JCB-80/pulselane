/** The client previews these rules. Balances, counters, rank and calendar belong to the server. */
export const BASE_COINS = [
  50,60,70,80,90, 150,170,190,210,230,250, 400,460,520,580,640,700,
  1000,1150,1300,1500, 2500,3000,3500, 5000,
] as const;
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
export function reviveCost(stage: number, turn: number, method: Payment='coin'): number {
  if (![1,2,3].includes(turn)) throw new RangeError('Invalid revive');
  const amount = base(stage)*[60,100,150][turn-1];
  return method==='vip' ? 0 : Math.ceil(amount/(method==='ad'?400:100));
}
export function reward(stage: number, turn: number, accuracy: Finish, featured: boolean): number {
  if (!Number.isSafeInteger(turn) || turn<1) throw new RangeError('Invalid reward');
  const daily = turn<=3 ? 2 : turn<=10 ? 1 : 0;
  const bonus = accuracy==='ap' ? 15 : accuracy==='fc' ? 12 : 10;
  return Math.floor(base(stage)*daily*bonus*(featured?3:2)/40);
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
