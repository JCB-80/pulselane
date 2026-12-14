import { BUILTIN_TRACKS, type TrackSpec } from '../config/gameConfig';
import { TIERS, reward } from '../gameplay/LeagueRules';
import type { PracticeLoop, ServerRankSnapshot } from '../services/ServerRankClient';

const number=(n:number)=>n.toLocaleString('ko-KR');
const level=(stage:number)=>String(stage).padStart(2,'0');
const labels=['크리스털','펄스 웨이브','유성우','솔라 플레어'];
const items=['eq_crystal','eq_pulse','eq_comet','eq_solar'];
const prices=[4,7,10,13];

export function leaguePanel(root:HTMLElement, s:ServerRankSnapshot|null, track:TrackSpec,
  scores:Record<string,number>,unlocked:boolean,owned:readonly string[],actions:{
    close:()=>void;refresh:()=>Promise<void>;redeem:(item:string)=>Promise<boolean>;practice:(loop:PracticeLoop)=>void;
  }) {
  const stage=track.stageNo;
  const max=Math.floor(track.durationSec/track.speedMult);
  const date=s?new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',timeZone:'Asia/Seoul'}).format(s.end-1):'';
  const practice=unlocked && (s?.practice || s?.locked || document.documentElement.dataset.edition==='practice');
  const next=(s?.clears[stage]??0)+1;
  const featured=!!s && s.picks.includes(stage) && next===1;
  const local=BUILTIN_TRACKS.filter(t=>scores[t.id]).sort((a,b)=>scores[b.id]-scores[a.id]);
  const heading=s?'시즌 '+s.season+' 랭킹':'개인 기록';
  root.innerHTML=`
    <div class="nb-glass nb-card nb-league">
      <div class="nb-league-head"><h3>${heading}</h3><button class="nb-btn" id="nb-league-refresh">새로고침</button></div>
      ${s?`<section class="nb-league-hero">
        <div><small>${s.locked?'시즌 정산 중 · 연습만 가능':date+' 23시 정산 · 한국 시각'}</small>
        <strong>${TIERS[s.tier]} · ${s.highest?number(s.rank)+'위':'첫 완주 전'}</strong>
        <span>${s.highest?'최고 '+level(s.highest)+'단계':'최고 기록 없음'} · ${number(s.rating)}점${s.lastRank?' · 지난 순위 '+number(s.lastRank)+'위':''}</span></div>
        <div><strong>${number(s.coins)}</strong><small>보유 코인</small></div>
      </section>
      <div class="nb-league-brief">오늘의 추천 ${s.picks.map(n=>level(n)+'단계').join(' · ')} <b>첫 완주 ×1.5</b></div>
      <div class="nb-league-brief">${stage>s.highest+1?'시즌 '+level(s.highest+1)+'단계부터 순서대로 완주하세요':
        level(stage)+'단계 · 오늘 '+(next-1)+'회 완주 · 다음 기본 보상 '+number(reward(stage,next,'clear',featured))+' 코인'}</div>
      <div class="nb-league-list">
        ${s.top.map((row,i)=>`<div class="${row.me?'me':''}"><b>${i+1}</b><span data-name="${i}"></span><small>${TIERS[row.tier]}</small><strong>${number(row.rating)}</strong></div>`).join('')
          || '<p class="nb-league-empty">아직 랭킹 기록이 없습니다.<br>첫 랭커에 도전해 보세요!</p>'}
      </div>
      <details><summary>순위와 보상 기준</summary>
        <p>계급 순으로 정렬하고, 같은 계급에서는 최고 단계 × 2,000에 보유 코인을 더해 비교합니다. 동점이면 풀콤보 곡 수, 먼저 달성한 시각 순입니다.</p>
        <p>하루 3회까지 전액, 4~10회는 절반, 11회부터는 기록만 남습니다. 풀콤보는 20%, 올 퍼펙트는 50%를 추가합니다. 매일 자정에 갱신됩니다.</p>
        <p>4주마다 마지막 일요일 23시에 정산합니다. 새 시즌에는 코인의 20%를 최대 20,000개까지 이월합니다. 단계와 꾸미기는 유지됩니다.</p>
      </details>
      <details><summary>주간 우편 · 꾸미기 티켓 ${s.tickets}장</summary>
        ${s.mail.map(m=>`<p>${m.week}주차 · ${TIERS[m.tier]} 유지 보상 ${m.tickets}장 지급</p>`).join('')||'<p>월요일마다 계급에 따라 1~6장이 지급됩니다.</p>'}
        ${items.map((id,i)=>`<button class="nb-btn nb-ticket" data-ticket="${id}" ${owned.includes(id)||prices[i]>s.tickets?'disabled':''}>${labels[i]} · ${owned.includes(id)?'보유 중':prices[i]+'장 교환'}</button>`).join('')}
      </details>`:`<div class="nb-league-hero"><div><small>시즌 서버 미연결</small><strong>로컬 연주</strong>
         <span>기기의 곡별 최고 기록을 표시합니다.</span></div></div>
         <div class="nb-league-list">${local.map(t=>`<div><b>${level(t.stageNo)}</b><span>${t.title}</span><small></small><strong>${number(scores[t.id])}</strong></div>`).join('')||'<p>첫 연주를 마치면 여기에 기록이 남습니다.</p>'}</div>`}
      ${practice?`<details><summary>구간 연습 · ${level(stage)}단계</summary>
        <p>연습은 기록과 보상에 반영되지 않습니다. 3초 이상 선택하세요.</p>
        <div class="nb-practice"><label>시작 초<input id="nb-loop-a" type="number" value="0" min="0" max="${max-3}"></label>
        <label>종료 초<input id="nb-loop-b" type="number" value="${Math.min(max,20)}" min="3" max="${max}"></label>
        <label>배속<select id="nb-loop-rate">${[.7,.8,.9,1,1.1,1.2].map(r=>`<option ${r===1?'selected':''} value="${r}">${r.toFixed(1)}×</option>`).join('')}</select></label></div>
        <button class="nb-btn nb-sec-btn" id="nb-loop-start">반복 연습 시작</button>
      </details>`:''}
      <button class="nb-btn nb-sec-btn" id="nb-modal-close">닫기</button>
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
  const go=root.querySelector<HTMLButtonElement>('#nb-loop-start');
  if(go)go.onclick=()=>{
    const val=(id:string)=>Number(root.querySelector<HTMLInputElement>('#nb-loop-'+id)!.value);
    const start=val('a'),end=val('b'),rate=val('rate');
    if(!(start>=0 && end<=max && end-start>=3 && rate>=.7 && rate<=1.2)){
      go.textContent='입력 범위를 확인하세요';return;
    }
    actions.practice({start,end,rate});
  };
}

export function seasonOffers(s:ServerRankSnapshot|null):string {
  return `<div class="nb-offers"><strong>시즌 혜택</strong>
    <p>랭킹 코인은 연주로만 획득합니다. 젬과 꾸미기는 판정과 보상에 영향을 주지 않습니다.</p>
    <div><b>월간 VIP</b><span>${s?.vip?'오늘 무료 부활 '+s.vipLeft+'회 남음':'월 5,900원 · 준비 중'}</span></div>
    <p>배너 광고 제거 · 무료 부활 하루 3회 · 22~25단계는 판당 1회</p>
    <div><b>시즌 꾸미기 패스</b><span>${s?.pass?'이용 중':'4주 9,900원 · 준비 중'}</span></div>
    <p>${s?.pass?'이번 시즌 '+s.seasonClears+'회 완주 · ':''}완주 1회 타이코 북 · 5회 홀로 노트 · 10회 별빛 날개</p>
    <div><b>구간 연습실</b><span>${s?.practice?'랭킹에서 이용 가능':'영구 3,900원 · 준비 중'}</span></div>
    <p>원하는 구간을 0.7~1.2배속으로 반복 연습합니다.</p>
  </div>`;
}
