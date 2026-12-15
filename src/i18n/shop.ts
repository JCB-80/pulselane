import type { SeasonPassTier } from '../config/gameConfig.ts';
import { pick } from './i18n.ts';

export const missingItem = pick('상품을 찾을 수 없어요.', 'Item not found.', '商品が見つかりません。');
export const priceChanged = pick('상품과 가격을 다시 확인하세요.', 'Check the item and price.', '商品と価格をご確認ください。');
export const saveFailed = pick('저장 실패 · 잔액과 보유품은 그대로예요.', 'Save failed. Balance and items unchanged.', '保存できません。残高とアイテムは変わりません。');
export const equipped = (owned: boolean) => owned
  ? pick('장착 완료', 'Equipped', '装備しました')
  : pick('구매 후 장착 완료', 'Purchased and equipped', '購入して装備しました');
export const claimed = pick('수령 완료', 'Claimed', '受取済み');
export const premium = pick('프리미엄', 'Premium', 'プレミアム');
export const free = pick('무료', 'Free', '無料');
export function premiumReward(tier: SeasonPassTier) {
  const item = tier.premUnlock;
  if (!item) return tier.premLabel;
  switch (item.id) {
    case 'crowd_glowsticks': return pick('응원봉', 'Glow sticks', 'ペンライト');
    case 'taiko_drum': return pick('타이코 북', 'Taiko drum', '太鼓');
    case 'holo_rainbow': return pick('홀로 노트', 'Holo notes', 'ホロノーツ');
    default: return tier.premLabel;
  }
}
