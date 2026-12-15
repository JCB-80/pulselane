import { icon } from './ConsoleControls';
import { menuHead, insignia } from './MenuChrome';
import { practiceControls, bindPractice } from './PracticeControls';
import { BUILTIN_TRACKS, type TrackSpec } from '../config/gameConfig';
import { LANG, pick } from '../i18n/i18n';
import { dailyLimit, localBest, noClear, place, settling, stageName, tierName } from '../i18n/league';
import { DAILY_STARTER, DAILY_STANDARD, REVIVE_SPEND, SKILL_RATES,
  settleCoins, starterLimit } from '../gameplay/LeagueRules';
import type { PracticeLoop, ServerRankSnapshot } from '../services/ServerRankClient';

const number=(n:number)=>n.toLocaleString(LANG);
const level=(stage:number)=>String(stage).padStart(2,'0');
const labels=[pick('크리스털','Crystal','クリスタル'),pick('펄스 웨이브','Pulse wave','パルス'),pick('유성우','Meteors','流星群'),pick('솔라 플레어','Solar flare','フレア')];
const tickets=(n:number)=>pick('티켓 '+n+'장',n+' ticket'+(n===1?'':'s'),'チケット'+n+'枚');
const coinUnit=pick(' 코인',' coins','コイン');
const items=['eq_crystal','eq_pulse','eq_comet','eq_solar'];
const prices=[4,7,10,13];
const actionRow=(symbol:Parameters<typeof icon>[0],label:string,meta='')=>
  `<summary class="nb-btn">${icon(symbol)}<span>${label}</span><small>${meta}</small>${icon('next')}</summary>`;
const accuracyTiers=[...SKILL_RATES].reverse().map(([min,rate])=>min+pick('% 이상 → ','%+ → ','%以上 → ')+rate+'%').join(' · ');
const spendingTiers=[...REVIVE_SPEND].reverse().map(([min,rate])=>
  (min===1?pick('첫 결제','First purchase','初回購入'):number(min)+pick('원 이상',' KRW+','ウォン以上'))+' '+rate+'%').join(' · ');

function nextReward(s:ServerRankSnapshot,stage:number) {
  if(s.locked)return pick('정산 중 · 보상 없음','Rewards paused','集計中・報酬なし');
  if(stage>s.highest+1)return pick('시즌 ','Clear ','次は')+stageName(s.highest+1)+pick('부터 완주','','から');
  const count=s.clears[stage]??0;
  const best=settleCoins(stage,count+1,'ap',s.picks.includes(stage),100,s.coins,false);
  if(best.reason==='daily')return dailyLimit;
  if(!best.earned)return pick('잔액 한도 ','Cap ','上限 ')+starterLimit(stage)+coinUnit;
  return pick('다음 최대 +','Up to +','次は最大 +')+number(best.earned)+coinUnit;
}

export function leaguePanel(root:HTMLElement, s:ServerRankSnapshot|null, track:TrackSpec,
  scores:Record<string,number>,unlocked:boolean,owned:readonly string[],actions:{
    close:()=>void;refresh:()=>Promise<void>;redeem:(item:string)=>Promise<boolean>;practice:(loop:PracticeLoop)=>void;
  }) {
  const stage=track.stageNo;
  const max=Math.floor(track.durationSec/track.speedMult);
  const date=s?new Intl.DateTimeFormat(LANG,{month:'numeric',day:'numeric',timeZone:'Asia/Seoul'}).format(s.end-1):'';
  const practice=unlocked && (s?.practice || s?.locked || document.documentElement.dataset.edition==='practice');
  const local=BUILTIN_TRACKS.filter(t=>scores[t.id]).sort((a,b)=>scores[b.id]-scores[a.id]);
  const heading=s?pick('시즌 '+s.season+' 랭킹','Season '+s.season,'シーズン'+s.season):localBest;
  const reset=pick('새로고침','Refresh','更新');
  const starter=DAILY_STARTER.join('% → ')+'%', standard=DAILY_STANDARD.join('% → ')+'%';
  const caps=[1,2,3,4,5].map(starterLimit).join('·');
  root.innerHTML=`
    <div class="nb-glass nb-card nb-panel nb-league">
      ${menuHead('trophy',heading,`<button class="nb-btn nb-menu-key" id="nb-league-refresh" aria-label="${reset}" title="${reset}">${icon('reset')}</button>`)}
      <div class="nb-menu-body">
      ${s?`<section class="nb-league-hero">
        <div class="nb-rank-cover">${insignia(s.tier)}
          <div><small>${s.locked?settling:date+pick(' 23시 정산 (한국 시각)',' · Ends 23:00 KST',' 23時集計（韓国時間）')}</small>
          <strong>${tierName(s.tier)}</strong>
          <span>${s.highest?pick('최고 ','Best ','最高 ')+stageName(s.highest):noClear}${s.lastRank?pick(' · 지난 시즌 ',' · Last ',' · 前回 ')+place(s.lastRank):''}</span></div>
        </div>
        <div class="nb-rank-stats">
          <div><small>${pick('내 순위','Rank','順位')}</small><b>${s.highest?place(s.rank):'—'}</b></div>
          <div><small>${pick('랭킹 점수','Rating','スコア')}</small><b>${number(s.rating)}</b></div>
          <div><small>${pick('보유 코인','Coins','コイン')}</small><b>${icon('coin')}${number(s.coins)}</b></div>
        </div>
      </section>
      <section class="nb-daily">
        <div class="nb-league-brief">${icon('music')}<b>${pick('오늘의 추천','Picks','おすすめ')}</b><span>${s.picks.map(n=>level(n)).join(' / ')}</span><em>${pick('첫 완주','First clear','初回')} ×1.5</em></div>
        <div class="nb-league-brief"><span>${stageName(stage)} · ${pick('오늘 ','Today ','本日 ')}${s.clears[stage]??0}${pick('회','','回')}</span><strong>${nextReward(s,stage)}</strong></div>
      </section>
      <div class="nb-league-list">
        ${s.top.map((row,i)=>`<div class="${row.me?'me':''}"><b>${i+1}</b><span data-name="${i}"></span><small>${tierName(row.tier)}</small><strong>${number(row.rating)}</strong></div>`).join('')
          || '<p class="nb-league-empty">'+pick('첫 곡 완주 후 순위가 표시돼요.','Finish a track to join the rankings.','1曲クリアで順位が表示されます。')+'</p>'}
      </div>
      <details name="league">${actionRow('book',pick('순위와 보상 기준','Ranks and rewards','順位と報酬'))}<div class="nb-rules">
        <p>${pick('계급이 같으면 최고 단계 × 2,000에 보유 코인을 더해 순위를 정합니다. 동점이면 풀콤보 곡 수가 많은 순, 먼저 달성한 순입니다.','Within each tier, rating is the highest stage × 2,000 plus your coins. Ties favor more full combos, then the earlier score.','同じランクでは最高ステージ×2,000＋所持コインで順位を決めます。同点ならフルコンボ曲数、次に達成時刻で決まります。')}</p>
        <p>${pick('부활 없이 정확도 85% 이상으로 완주하면 코인을 받습니다. 부활해도 완주 기록과 단계 해금은 유지됩니다.','Earn coins with at least 85% accuracy and no revives. Reviving keeps your clear and unlocks.','復活なしで精度85%以上ならコイン獲得。復活してもクリア記録と解放は残ります。')}</p>
        <p>${pick('정확도별 지급률','Accuracy and payout','精度と支給率')} · ${accuracyTiers}</p>
        <p>${pick('풀콤보 +20%, 올 퍼펙트 +50%. 더 높은 보너스 하나만 받습니다.','Full combo +20%, all perfect +50%. Only the higher bonus applies.','フルコンボ＋20%、オールパーフェクト＋50%。高い方だけが適用されます。')}</p>
        <p>${pick('같은 곡의 당일 완주 순서별 지급률','Daily rewards per track','同じ曲の1日ごとの報酬率')}<br>ST.01–05 · ${starter}<br>ST.06–25 · ${standard}<br>
          ${pick('이후에는 기록만 남습니다. 매일 한국 시각 자정에 초기화됩니다.','Later clears count without coins. Resets at midnight KST.','以降は記録のみ。韓国時間の午前0時にリセットされます。')}</p>
        <p>${pick('1~5단계 잔액 한도','Coin caps for ST.01–05','ステージ1〜5の所持上限')} · ${caps}${coinUnit}. ${pick('6단계부터는 한도가 없습니다.','No cap from ST.06.','ステージ6からは上限なし。')}</p>
        <p>${pick('부활 비용은 기본 보상의 70% → 110% → 160%입니다. 실드와 라스트 찬스는 무료입니다.','Revives cost 70%, 110%, then 160% of the base reward. Shield and last chance are free.','復活費用は基本報酬の70%→110%→160%。シールドとラストチャンスは無料です。')}</p>
        <p>${pick('4주 차 일요일 23시에 정산합니다. 코인의 20%를 최대 20,000개까지 이월합니다. 단계와 꾸미기는 유지됩니다.','The season closes at 23:00 KST on the fourth Sunday. Keep your unlocks and 20% of your coins, up to 20,000.','4週目の日曜23時に集計。コインの20%を最大20,000枚まで繰り越します。解放済みの曲とアイテムは残ります。')}</p>
        <p>정확도별 지급률 · ${accuracyTiers}</p>
        <p>풀콤보는 20%, 올 퍼펙트는 50%를 추가합니다. 두 보너스는 중복되지 않습니다.</p>
        <p>곡별 당일 완주 순서에 따라 1~5단계는 ${DAILY_STARTER.join('% → ')}%, 6~25단계는 ${DAILY_STANDARD.join('% → ')}%를 지급합니다. ${DAILY_STARTER.length+1}회부터는 기록만 남고 한국 시각 자정에 초기화됩니다.</p>
        <p>1~5단계는 각각 잔액 ${[1,2,3,4,5].map(starterLimit).join('·')} 코인까지만 채웁니다. 6단계부터는 잔액 제한이 없습니다.</p>
        <p>일반 부활은 기본 보상의 70% → 110% → 160%가 차감됩니다. 실드와 라스트 찬스는 부활에 포함되지 않습니다.</p>
        <p>4주마다 마지막 일요일 23시에 정산합니다. 새 시즌에는 코인의 20%를 최대 20,000개까지 이월합니다. 단계와 꾸미기는 유지됩니다.</p>
      </div></details>
      <details name="league">${actionRow('mail',pick('주간 우편','Weekly mail','週間メール'),tickets(s.tickets))}<div class="nb-rules">
        ${s.mail.map(m=>`<p>${pick(m.week+'주차','Week '+m.week,m.week+'週目')} · ${tierName(m.tier)} · ${tickets(m.tickets)}</p>`).join('')||'<p>'+pick('매주 월요일 계급에 따라 1~6장을 받습니다.','Get 1–6 tickets every Monday based on your tier.','毎週月曜にランクに応じて1〜6枚獲得。')+'</p>'}
        ${items.map((id,i)=>`<button class="nb-btn nb-ticket" data-ticket="${id}" ${owned.includes(id)||prices[i]>s.tickets?'disabled':''}>${labels[i]} · ${owned.includes(id)?pick('보유 중','Owned','所持済み'):tickets(prices[i])}</button>`).join('')}
      </div></details>`:`<div class="nb-league-hero"><div class="nb-rank-cover">${insignia(1)}
         <div><strong>${pick('곡별 최고 점수','Best scores','曲別ベスト')}</strong><span>${pick('이 기기에 저장됨','On this device','この端末に保存')}</span></div></div></div>
         <div class="nb-league-list">${local.map(t=>`<div><b>${level(t.stageNo)}</b><span>${t.title}</span><small></small><strong>${number(scores[t.id])}</strong></div>`).join('')||'<p>'+pick('아직 기록이 없어요.','No scores yet.','まだ記録はありません。')+'</p>'}</div>`}
      ${practice?`<details name="league">${actionRow('loop',pick('구간 연습','Practice','区間練習'),stageName(stage))}
        ${practiceControls(track,max)}
      </details>`:''}
      </div>
    </div>`;
  root.querySelectorAll<HTMLElement>('[data-name]').forEach((node,i)=>node.textContent=s!.top[i].name);
  root.querySelector<HTMLButtonElement>('#nb-modal-close')!.onclick=actions.close;
  const refresh=root.querySelector<HTMLButtonElement>('#nb-league-refresh')!;
  refresh.onclick=async()=>{refresh.disabled=true; await actions.refresh();};
  root.querySelectorAll<HTMLButtonElement>('[data-ticket]').forEach(btn=>{
    btn.onclick=async()=>{
      if(!btn.dataset.confirm){btn.dataset.confirm='1';btn.textContent=pick('다시 눌러 교환','Tap to confirm','再度タップで交換');return;}
      btn.disabled=true;
      if(await actions.redeem(btn.dataset.ticket!)) await actions.refresh();
      else btn.textContent=pick('교환 실패 · 잔액 확인','Check balance','残高を確認');
    };
  });
  bindPractice(root,max,actions.practice);
  const body=root.querySelector<HTMLElement>('.nb-menu-body')!;
  for(const row of root.querySelectorAll('details')){
    row.ontoggle=()=>{
      if(!row.open || !row.isConnected)return;
      const r=row.getBoundingClientRect(), viewport=body.getBoundingClientRect();
      if(r.bottom>viewport.bottom-12 || r.top<viewport.top)
        body.scrollTop+=r.top-viewport.top-8;
    };
  }
}

export function seasonOffers(s:ServerRankSnapshot|null):string {
  const discount=s?.discount?s.discount+pick('% 적용 중','% off','%割引'):pick('미적용','None','なし');
  const soon=pick('준비 중','Unavailable','準備中');
  const active=pick('이용 중','Active','利用中');
  return `<details class="nb-offers">
    <summary class="nb-btn">
      ${icon('pass')}<span><strong>${pick('시즌 혜택','Season perks','シーズン特典')}</strong><small>${pick('일반 부활비 할인','Revive discount','復活割引')} · ${discount}</small></span>${icon('next')}
    </summary>
    <section>
    <p>${pick('랭킹 코인은 연주로만 얻습니다. 결제해도 점수와 완주 보상은 같습니다.','Only play earns coins. Purchases never boost scores or clear rewards.','ランキングコインは演奏でのみ獲得。購入してもスコアやクリア報酬は増えません。')}</p>
    <p>${pick('시즌 누적 결제액','Season spending','シーズン購入額')} · ${spendingTiers}</p>
    <p>${pick('할인액은 1코인 단위로 내림합니다. 광고·VIP와 중복되지 않으며 새 시즌에 초기화됩니다.','Savings round down to whole coins. Discounts reset each season and do not stack with ads or VIP.','割引額の端数は切り捨て。広告やVIPとの併用不可。毎シーズンリセットされます。')}</p>
    <div><b>${pick('월간 VIP','Monthly VIP','月間VIP')}</b><span>${s?.vip?pick('오늘 무료 부활 '+s.vipLeft+'회 남음',s.vipLeft+' free revives left today','本日残り'+s.vipLeft+'回'):'₩5,900 · '+soon}</span></div>
    <p>${pick('배너 제거 · 무료 부활 하루 3회 · 22~25단계는 판당 1회','No banners. Three free revives per day, limited to one per run on ST.22–25.','バナー非表示。無料復活は1日3回。ステージ22〜25は1プレイ1回まで。')}</p>
    <div><b>${pick('시즌 꾸미기 패스','Style pass','着せ替えパス')}</b><span>${s?.pass?active:pick('4주','4 weeks','4週間')+' ₩9,900 · '+soon}</span></div>
    <p>${s?.pass?pick('이번 시즌 '+s.seasonClears+'회 완주',s.seasonClears+' clears','今季'+s.seasonClears+'回クリア')+' · ':''}${pick('완주 1회 타이코 북 · 5회 홀로 노트 · 10회 별빛 날개','Clear 1 song for the taiko drum, 5 for holo notes, 10 for star wings.','クリア1回で太鼓、5回でホロノーツ、10回で星の翼。')}</p>
    <div><b>${pick('구간 연습실','Practice room','区間練習')}</b><span>${s?.practice?active:pick('영구','One-time','買い切り')+' ₩3,900 · '+soon}</span></div>
    <p>${pick('원하는 구간을 0.7~1.2배속으로 반복합니다.','Loop a section at 0.7–1.2× speed.','好きな区間を0.7〜1.2倍速で繰り返します。')}</p>
    </section>
  </details>`;
}
