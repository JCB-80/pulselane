import { IAP_PRODUCTS, type IapProductSpec } from '../config/gameConfig';
import { fmtPrice, locIap, pick } from '../i18n/i18n';
import type { PlayerSaveData } from '../services/OfflineStorage';
import { icon } from './ConsoleControls';

export type Shelf = 'packs' | 'gems';
export const departments = [
  ['DECORS', 0, pick('무대 꾸미기', 'Stage studio', 'ステージ設定'), pick('조명, 스피커와 레이저', 'Lights, speakers and lasers', '照明・スピーカー・レーザー')],
  ['NOTES', 6, pick('노트 디자인', 'Note styles', 'ノーツ'), pick('색상과 모양', 'Colors and shapes', '色と形')],
  ['EFFECTS', 7, pick('무대 이펙트', 'Stage effects', '演出'), pick('날개와 빛기둥', 'Wings and light pillars', '翼と光の柱')],
  ['CAST', 0, pick('출연진', 'Cast', 'キャスト'), pick('캐릭터와 동작', 'Characters and moves', 'キャラとモーション')],
  ['SOUNDS', 8, pick('키음', 'Hit sounds', '打鍵音'), pick('노트를 누르는 소리', 'Sounds for each tap', 'タップの音')],
] as const;
export type Department = typeof departments[number][0];

export function productArt(index:number, props=false):string {
  return `<span aria-hidden="true" class="mh-product-art">
    <span class="mh-goods${props?' mh-prop':''}" style="--x:${(index%3)*50}%;--y:${Math.floor(index/3)*50}%"></span>
  </span>`;
}

function shortLabel(tab:Department):string {
  return {
    DECORS:pick('무대','Stage','ステージ'), NOTES:pick('노트','Notes','ノーツ'),
    EFFECTS:pick('이펙트','FX','演出'), CAST:pick('출연진','Cast','キャスト'), SOUNDS:pick('키음','Sound','打鍵音'),
  }[tab];
}

// Gem-priced items are bought in the existing studio, with its preview and ownership checks.
export function departmentLinks(compact=false): string {
  return `${compact ? `<h4 class="mh-use-gems">${pick('젬으로 꾸미기','Spend gems','ジェムでカスタマイズ')}</h4>` : ''}
    <div class="${compact ? 'mh-shortcuts' : 'mh-departments'}">${departments.map(([id,art,title,detail])=>
    `<button class="nb-btn mh-department" data-department="${id}" ${id==='DECORS'?`id="mh-open-studio" aria-label="${pick('무대 꾸미기','Open studio','ステージ設定')}"`:''}>
      ${productArt(art,id==='CAST')}<span><strong>${compact ? shortLabel(id) : title}</strong>${compact?'':`<small>${detail}</small>`}</span>${compact?'':icon('next')}
    </button>`).join('')}</div>`;
}

type Wallet = Pick<PlayerSaveData,'firstGemPurchaseDone'|'adFreePass'|'seasonPassPremium'>;

function item(p:IapProductSpec, save:Wallet, available:boolean, busy:boolean):string {
  const gem = p.kind === 'GEM_PACK';
  const owned = ((p.kind === 'VIP_PASS' || p.kind === 'REMOVE_ADS') && save.adFreePass)
    || (p.kind === 'SEASON_PASS' && save.seasonPassPremium);
  const copy = locIap(p.sku,p.title,p.desc,p.badge);
  const name = copy.title.replace(' (영구)','').replace(/^[^\p{L}\p{N}]+/u,'').replace(' (우퍼+조명+EQ)','').replace(/\s*\([\d,]+💎\)$/,'');
  const price = owned ? pick('보유 중','Owned','所持済') : available ? fmtPrice(p.priceLabel) : pick('앱 전용','In app','アプリ限定');
  const art = gem ? (p.gems>=5000 ? 5 : p.gems>=2000 ? 4 : p.gems>=750 ? 3 : 2) : p.kind==='CONCERT_PACK' ? 0 : 1;
  const badge = p.kind==='REMOVE_ADS' ? pick('영구','Permanent','永久') : copy.badge;
  const bonus = gem && !save.firstGemPurchaseDone;
  const amount = p.gems.toLocaleString();
  const units = pick('젬',' gems','ジェム');
  const gemLabel = amount+units+(bonus ? ' + '+amount+units : '');
  const included = `<span class="mh-included">${icon('gem')} ${amount}${units} ${pick('포함','included','付き')}</span>`;
  const details = p.kind==='CONCERT_PACK'
    ? pick('우퍼 · 조명 · 이퀄라이저<br>금빛 불꽃 효과','Woofers, stage lights, EQ and gold fireworks','ウーファー・照明・イコライザー・金色の花火') + included
    : p.kind==='REMOVE_ADS' ? included : copy.desc;
  return `<div class="nb-shop-row" data-kind="${p.kind}">
    ${productArt(art)}
    <div class="nb-shop-info">
      <div class="nb-shop-name"><span>${name}</span>${badge ? `<span class="nb-stage-tag">${badge}</span>` : ''}</div>
      <div class="nb-shop-desc">${gem ? `<strong>${icon('gem')} ${amount}</strong>${bonus ? ` <b>+ ${amount}</b>` : ''}` : details}</div>
    </div>
    <button class="nb-btn nb-buy-pill" data-buy-iap="${p.sku}" aria-label="${name} ${gem ? gemLabel : ''} ${price}"
      ${owned || !available || busy ? 'disabled' : ''}>${price}</button>
  </div>`;
}

export function catalog(shelf:Shelf,save:Wallet,available:boolean,busy:boolean): string {
  const products = IAP_PRODUCTS.filter(p => (p.kind==='GEM_PACK') === (shelf==='gems'));
  products.sort((a,b) => Number(b.kind==='CONCERT_PACK') - Number(a.kind==='CONCERT_PACK'));
  const bonus = shelf==='gems' && !save.firstGemPurchaseDone
    ? pick('첫 젬 팩 구매 시 한 번만 2배','Double gems on your first gem pack','ジェムパック初回購入時のみ2倍') : '';
  return `<div class="mh-shelf" role="group" aria-label="${pick('상품 종류','Products','商品カテゴリ')}">
    <button class="nb-btn" data-shelf="packs" aria-pressed="${shelf==='packs'}">${pick('패키지','Packs','パック')}</button>
    <button class="nb-btn" data-shelf="gems" aria-pressed="${shelf==='gems'}">${icon('gem')} ${pick('젬','Gems','ジェム')}</button>
  </div>
  ${bonus ? `<div class="mh-gem-event">${icon('gift')}${bonus}</div>` : ''}
  <div class="mh-collection" data-shelf-view="${shelf}">${products.map(p=>item(p,save,available,busy)).join('')}</div>`;
}
