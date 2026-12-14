import { icon } from './ConsoleControls';
import { menuHead, insignia } from './MenuChrome';
import { practiceControls, bindPractice } from './PracticeControls';
import { BUILTIN_TRACKS, type TrackSpec } from '../config/gameConfig';
import { TIERS, DAILY_STARTER, DAILY_STANDARD, REVIVE_SPEND, SKILL_RATES,
  settleCoins, starterLimit } from '../gameplay/LeagueRules';
import type { PracticeLoop, ServerRankSnapshot } from '../services/ServerRankClient';

const number=(n:number)=>n.toLocaleString('ko-KR');
const level=(stage:number)=>String(stage).padStart(2,'0');
const labels=['크리스털','펄스 웨이브','유성우','솔라 플레어'];
const items=['eq_crystal','eq_pulse','eq_comet','eq_solar'];
const prices=[4,7,10,13];
const actionRow=(symbol:Parameters<typeof icon>[0],label:string,meta='')=>
  `<summary class="nb-btn">${icon(symbol)}<span>${label}</span><small>${meta}</small>${icon('next')}</summary>`;
const accuracyTiers=[...SKILL_RATES].reverse().map(([min,rate])=>min+'% 이상 → '+rate+'%').join(' · ');
const spendingTiers=[...REVIVE_SPEND].reverse().map(([min,rate])=>
  (min===1?'첫 결제':number(min)+'원 이상')+' '+rate+'%').join(' · ');

function nextReward(s:ServerRankSnapshot,stage:number) {
  if(s.locked)return '정산 중에는 코인 보상이 없습니다.';
  if(stage>s.highest+1)return '시즌 '+level(s.highest+1)+'단계부터 순서대로 완주하세요';
  const count=s.clears[stage]??0;
  const best=settleCoins(stage,count+1,'ap',s.picks.includes(stage),100,s.coins,false);
  if(best.reason==='daily')return '오늘 보상 종료';
  if(!best.earned)return '잔액 한도 '+starterLimit(stage)+' 코인 도달';
  return '다음 최대 +'+number(best.earned)+' 코인';
}

export function leaguePanel(root:HTMLElement, s:ServerRankSnapshot|null, track:TrackSpec,
  scores:Record<string,number>,unlocked:boolean,owned:readonly string[],actions:{
    close:()=>void;refresh:()=>Promise<void>;redeem:(item:string)=>Promise<boolean>;practice:(loop:PracticeLoop)=>void;
  }) {
  const stage=track.stageNo;
  const max=Math.floor(track.durationSec/track.speedMult);
  const date=s?new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',timeZone:'Asia/Seoul'}).format(s.end-1):'';
  const practice=unlocked && (s?.practice || s?.locked || document.documentElement.dataset.edition==='practice');
  const local=BUILTIN_TRACKS.filter(t=>scores[t.id]).sort((a,b)=>scores[b.id]-scores[a.id]);
  const heading=s?'시즌 '+s.season+' 랭킹':'개인 기록';
  root.innerHTML=`
    <div class="nb-glass nb-card nb-panel nb-league">
      ${menuHead('trophy',heading,`<button class="nb-btn nb-menu-key" id="nb-league-refresh" aria-label="새로고침" title="새로고침">${icon('reset')}</button>`)}
      <div class="nb-menu-body">
      ${s?`<section class="nb-league-hero">
        <div class="nb-rank-cover">${insignia(s.tier)}
          <div><small>${s.locked?'시즌 정산 중':date+' 23시 정산 (한국 시각)'}</small>
          <strong>${TIERS[s.tier]}</strong>
          <span>${s.highest?'최고 '+level(s.highest)+'단계':'첫 완주 전'}${s.lastRank?' · 지난 시즌 '+number(s.lastRank)+'위':''}</span></div>
        </div>
        <div class="nb-rank-stats">
          <div><small>내 순위</small><b>${s.highest?number(s.rank)+'위':'—'}</b></div>
          <div><small>랭킹 점수</small><b>${number(s.rating)}</b></div>
          <div><small>보유 코인</small><b>${icon('coin')}${number(s.coins)}</b></div>
        </div>
      </section>
      <section class="nb-daily">
        <div class="nb-league-brief">${icon('music')}<b>오늘의 추천</b><span>${s.picks.map(n=>level(n)+'단계').join(' / ')}</span><em>첫 완주 ×1.5</em></div>
        <div class="nb-league-brief"><span>${level(stage)}단계 · 오늘 ${s.clears[stage]??0}회</span><strong>${nextReward(s,stage)}</strong></div>
      </section>
      <div class="nb-league-list">
        ${s.top.map((row,i)=>`<div class="${row.me?'me':''}"><b>${i+1}</b><span data-name="${i}"></span><small>${TIERS[row.tier]}</small><strong>${number(row.rating)}</strong></div>`).join('')
          || '<p class="nb-league-empty">첫 곡을 완주하면 순위가 표시됩니다.</p>'}
      </div>
      <details name="league">${actionRow('book','순위와 보상 기준')}<div class="nb-rules">
        <p>계급 순으로 정렬하고, 같은 계급에서는 최고 단계 × 2,000에 보유 코인을 더해 비교합니다. 동점이면 풀콤보 곡 수, 먼저 달성한 시각 순입니다.</p>
        <p>부활 없이 정확도 85% 이상으로 완주해야 코인을 받습니다. 부활해도 완주 기록과 단계 해금은 유지됩니다.</p>
        <p>정확도별 지급률 · ${accuracyTiers}</p>
        <p>풀콤보는 20%, 올 퍼펙트는 50%를 추가합니다. 두 보너스는 중복되지 않습니다.</p>
        <p>곡별 당일 완주 순서에 따라 1~5단계는 ${DAILY_STARTER.join('% → ')}%, 6~25단계는 ${DAILY_STANDARD.join('% → ')}%를 지급합니다. ${DAILY_STARTER.length+1}회부터는 기록만 남고 한국 시각 자정에 초기화됩니다.</p>
        <p>1~5단계는 각각 잔액 ${[1,2,3,4,5].map(starterLimit).join('·')} 코인까지만 채웁니다. 6단계부터는 잔액 제한이 없습니다.</p>
        <p>일반 부활은 기본 보상의 70% → 110% → 160%가 차감됩니다. 실드와 라스트 찬스는 부활에 포함되지 않습니다.</p>
        <p>4주마다 마지막 일요일 23시에 정산합니다. 새 시즌에는 코인의 20%를 최대 20,000개까지 이월합니다. 단계와 꾸미기는 유지됩니다.</p>
      </div></details>
      <details name="league">${actionRow('mail','주간 우편','티켓 '+s.tickets+'장')}<div class="nb-rules">
        ${s.mail.map(m=>`<p>${m.week}주차 · ${TIERS[m.tier]} 유지 보상 ${m.tickets}장 지급</p>`).join('')||'<p>월요일마다 계급에 따라 1~6장이 지급됩니다.</p>'}
        ${items.map((id,i)=>`<button class="nb-btn nb-ticket" data-ticket="${id}" ${owned.includes(id)||prices[i]>s.tickets?'disabled':''}>${labels[i]} · ${owned.includes(id)?'보유 중':prices[i]+'장 교환'}</button>`).join('')}
      </div></details>`:`<div class="nb-league-hero"><div class="nb-rank-cover">${insignia(1)}
         <div><small>시즌 서버 미연결</small><strong>로컬 연주</strong><span>기기에 저장된 최고 기록</span></div></div></div>
         <div class="nb-league-list">${local.map(t=>`<div><b>${level(t.stageNo)}</b><span>${t.title}</span><small></small><strong>${number(scores[t.id])}</strong></div>`).join('')||'<p>첫 연주를 마치면 여기에 기록이 남습니다.</p>'}</div>`}
      ${practice?`<details name="league">${actionRow('loop','구간 연습',level(stage)+'단계')}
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
      if(!btn.dataset.confirm){btn.dataset.confirm='1';btn.textContent='한 번 더 눌러 교환 확정';return;}
      btn.disabled=true;
      if(await actions.redeem(btn.dataset.ticket!)) await actions.refresh();
      else btn.textContent='교환 실패 · 잔액 확인';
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
  return `<details class="nb-offers">
    <summary class="nb-btn">
      ${icon('pass')}<span><strong>시즌 혜택</strong><small>일반 부활비 할인 · ${s?.discount?s.discount+'% 적용 중':'결제 연동 준비 중'}</small></span>${icon('next')}
    </summary>
    <section>
    <p>랭킹 코인은 연주로만 획득합니다. 결제해도 점수와 완주 보상은 같습니다.</p>
    <p>시즌 누적 결제액 기준 · ${spendingTiers}</p>
    <p>할인액은 1코인 미만을 버립니다. 광고·VIP와 중복되지 않으며 새 시즌에 초기화됩니다.</p>
    <div><b>월간 VIP</b><span>${s?.vip?'오늘 무료 부활 '+s.vipLeft+'회 남음':'월 5,900원 · 준비 중'}</span></div>
    <p>배너 광고 제거 · 무료 부활 하루 3회 · 22~25단계는 판당 1회</p>
    <div><b>시즌 꾸미기 패스</b><span>${s?.pass?'이용 중':'4주 9,900원 · 준비 중'}</span></div>
    <p>${s?.pass?'이번 시즌 '+s.seasonClears+'회 완주 · ':''}완주 1회 타이코 북 · 5회 홀로 노트 · 10회 별빛 날개</p>
    <div><b>구간 연습실</b><span>${s?.practice?'랭킹에서 이용 가능':'영구 3,900원 · 준비 중'}</span></div>
    <p>원하는 구간을 0.7~1.2배속으로 반복 연습합니다.</p>
    </section>
  </details>`;
}
