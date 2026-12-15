import { pick } from './i18n';
import { TIERS } from '../gameplay/LeagueRules';

const english = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Master'];
const japanese = ['ブロンズ', 'シルバー', 'ゴールド', 'プラチナ', 'ダイヤ', 'マスター'];

export const tierName = (tier: number) => pick(TIERS[tier], english[tier], japanese[tier]);
export function place(n: number) {
  const value = n.toLocaleString();
  return pick(value + '위', '#' + value, value + '位');
}
export function stageName(n: number) {
  const value = String(n).padStart(2, '0');
  return pick(value + '단계', 'ST.' + value, 'ステージ' + value);
}
export const localBest = pick('개인 기록', 'Personal bests', '自己ベスト');
export const noClear = pick('첫 완주 전', 'No clears yet', '未クリア');
export const settling = pick('시즌 정산 중', 'Season closing', '集計中');
export const dailyLimit = pick('오늘 보상 종료', 'Daily limit reached', '本日の報酬終了');
