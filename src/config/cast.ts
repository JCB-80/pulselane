export const CAST = [
  ['01_bear','브라운 베어','Bear'],['02_otter','수달','Otter'],['03_cat','턱시도 고양이','Cat'],
  ['04_panda','판다','Panda'],['05_fox','여우','Fox'],['06_penguin','펭귄','Penguin'],
  ['07_puppy','강아지','Puppy'],['08_tiger','호랑이','Tiger'],['09_koala','코알라','Koala'],
  ['10_red_panda','레서판다','Red panda'],['11_frog','개구리','Frog'],['12_lamb','양','Lamb'],
  ['13_raccoon','라쿤','Raccoon'],['14_rabbit','왕관 토끼','Royal rabbit'],
  ['15_bass_imp','베이스 임프','Bass imp'],['16_ember_drake','엠버 드레이크','Ember drake'],
  ['17_woofer','우퍼','Woofer'],['18_scanner','레이저 스캐너','Scanner'],['19_spotlight','스포트라이트','Spotlight'],
] as const;
// Cosmetic only. Tier indices are zero based, like the seasonal standings.
// Check the best rank already reached so that a demotion never removes a skin.
export const TIER_CAST=[1,2,4,5,8,14];
export const PASS_CAST=[3,6,7,9,10,11,12,13];
export function passLevel(id:number){return [1,2,2,3,3,4,4,5][PASS_CAST.indexOf(id)];}
export interface Lineup {hero:number;monster:number}
export const isHero=(id:unknown):id is number=>Number.isInteger(id)&&Number(id)>=1&&Number(id)<=14;
export const isGuest=(id:unknown):id is number=>id===15||id===16;
export function unlockedActors(tier:number,claims:readonly number[]){
  return [...TIER_CAST.slice(0,tier+1),...PASS_CAST.filter(n=>claims.includes(passLevel(n)))];
}
