import { icon } from './ConsoleControls';
import { pick } from '../i18n/i18n';
import { noClear, place, tierName } from '../i18n/league';
import type { Payment } from '../gameplay/LeagueRules';
import type { ReviveQuote } from '../services/ServerRankClient';
import { failureHint, type FailureCause } from '../gameplay/InputFeedback';

export interface ReviveView {
  turn:number; progress:number; failure:FailureCause; tickets:number;
  preview?:Promise<ReviveQuote>;
  accept:(method:Payment|'ticket',quotedCost?:number)=>Promise<boolean>;
  finish:()=>void;
}

export function lastChance(root:HTMLElement,start:number,done:(delta:number)=>void) {
  root.innerHTML=`<div class="nb-chance">
    <strong>${pick('라스트 찬스','Last chance','ラストチャンス')}</strong><span>${pick('두 원이 겹치면 탭','Tap when the rings meet','円が重なったらタップ')}</span>
    <button class="nb-chance-key" aria-label="${pick('박자에 맞춰 부활','Tap to revive','タップで復活')}"><i></i>${pick('지금','Tap','今！')}</button>
  </div>`;
  const key=root.querySelector<HTMLButtonElement>('.nb-chance-key')!;
  const ring=key.querySelector('i')!;
  let settled=false;
  const judge=(stamp:number)=>{
    if (settled || !key.isConnected) return;
    settled=true;
    const error=Math.round(stamp-start-500);
    done(Math.abs(error)<=53 ? error : 1000);
  };
  key.onpointerdown=event=>{event.preventDefault();judge(event.timeStamp);};
  if (!window.PointerEvent) key.addEventListener('touchstart', event=>{event.preventDefault();judge(performance.now());}, {passive:false});
  key.onkeydown=event=>{if(!event.repeat && (event.code==='Space'||event.code==='Enter')) judge(event.timeStamp);};
  key.focus({preventScroll:true});
  const animate=()=>{
    if(settled || !key.isConnected) return;
    const dt=performance.now()-start;
    ring.style.transform='scale('+Math.max(.75,2.3-1.3*dt/500)+')';
    key.classList.toggle('on',Math.abs(dt-500)<=53);
    if(dt>553) judge(start+1000);
    else requestAnimationFrame(animate);
  };
  animate();
}

export function survivalPanel(root:HTMLElement,view:ReviveView) {
  const unit=pick('초','s','秒');
  const turn=view.turn>3 ? pick('부활 3회 소진','No revives left','復活回数の上限')
    : pick(view.turn+'차 부활','Revive '+view.turn+' of 3','復活 '+view.turn+'/3');
  root.innerHTML=`<div class="nb-glass nb-card nb-life">
    <div class="nb-life-title"><strong>${icon('heart')} ${pick('부활 선택','Revive','復活')}</strong><b>5${unit}</b></div>
    <div class="nb-life-meter"><i></i></div>
    <div class="nb-life-stage">${pick('진행','Progress','進行度')} ${Math.round(view.progress*100)}% · ${turn}</div>
    <div class="nb-failure-reason" id="nb-failure-reason">${failureHint(view.failure)}</div>
    <div class="nb-life-info" aria-live="polite"></div><div class="nb-life-actions"></div>
    <button class="nb-btn nb-sec-btn" id="nb-revive-stop">${pick('결과 보기','View results','結果を見る')}</button>
  </div>`;
  const box=root.querySelector<HTMLElement>('.nb-life')!;
  const stop=box.querySelector<HTMLButtonElement>('#nb-revive-stop')!;
  const info=box.querySelector<HTMLElement>('.nb-life-info')!;
  const actions=box.querySelector<HTMLElement>('.nb-life-actions')!;
  const counter=box.querySelector('b')!;
  const meter=box.querySelector('i')!;
  const deadline=performance.now()+5000;
  let busy=false,closed=false;
  const live=()=>!closed && box.isConnected;
  const finish=()=>{
    if(busy || !live()) return;
    closed=true;
    view.finish();
  };
  stop.onclick=finish;
  const countdown=()=>{
    if(!live() || busy) return;
    const left=Math.max(0,deadline-performance.now());
    counter.textContent=Math.ceil(left/1000)+unit;
    meter.style.transform='scaleX('+left/5000+')';
    if(!left)finish();
    else requestAnimationFrame(countdown);
  };
  countdown();
  const add=(method:Payment|'ticket',label:string,allowed:boolean,hint='',quotedCost?:number)=>{
    const row=document.createElement('div');
    row.className='nb-life-option';
    const btn=document.createElement('button');
    btn.className='nb-btn '+(method==='coin'||method==='ticket'?'nb-play-btn':'nb-sec-btn');
    btn.id='nb-revive-'+method;
    btn.disabled=!allowed;
    btn.textContent=label;
    btn.onclick=async()=>{
      if(busy || !live() || !allowed || performance.now()>=deadline)return;
      busy=true;
      box.querySelectorAll('button').forEach(b=>b.disabled=true);
      info.textContent=pick('부활 확인 중…','Checking revive…','復活を確認中…');
      const resumed=await view.accept(method,quotedCost).catch(()=>false);
      if(!live() || resumed) return;
      busy=false;
      stop.disabled=false;
      info.textContent=pick('부활을 확인하지 못했어요. 잔액을 확인하세요.','Revive unconfirmed. Check your balance.','復活を確認できません。残高をご確認ください。');
      countdown();
    };
    row.append(btn);
    if(hint){
      const small=document.createElement('small');
      small.textContent=hint;
      row.append(small);
    }
    actions.append(row);
  };
  if(view.turn>3){info.textContent=pick('더는 부활할 수 없어요.','No revives left this round.','この曲ではもう復活できません。');return;}
  if(!view.preview){
    info.textContent=pick('코인·순위 변동 없음','Coins and rank unchanged','コインと順位は変わりません');
    if(view.tickets) add('ticket',pick('부활하기 ('+view.tickets+'장 보유)','Revive ('+view.tickets+(view.tickets===1?' ticket':' tickets')+')','復活する（残り'+view.tickets+'枚）'),true);
    else info.textContent=pick('부활권 없음','No revive tickets','復活チケットなし')+' · '+info.textContent;
    return;
  }
  info.textContent=pick('순위와 잔액 확인 중…','Checking rank and balance…','順位と残高を確認中…');
  void view.preview.then(q=>{
    if(!live())return;
    info.textContent=tierName(q.tier)+' '+(q.rank?place(q.rank):noClear)+' · '+q.coins.toLocaleString()+pick(' 코인',' coins','コイン');
    const notice=document.createElement('small');
    notice.textContent=pick('부활 후 완주 기록은 유지, 코인 보상은 0개','Clears count. No coins after a revive.','クリア記録は残ります。復活後の報酬は0コインです。');
    info.append(document.createElement('br'),notice);
    for(const method of ['coin','ad','vip'] as const){
      const o=q.options[method];
      if(method!=='coin' && !o.allowed)continue;
      const change=o.tier<q.tier?' · '+pick(tierName(o.tier)+' 강등 예상','Drop to '+tierName(o.tier),tierName(o.tier)+'に降格'):'';
      const hint=o.allowed?pick('잔액 ','Balance ','残高 ')+o.coins.toLocaleString()+pick(' · 예상 ',' · Est. ',' · 予想 ')+place(o.rank)+change:pick('코인 부족','Not enough coins','コイン不足');
      const label=method==='vip'?pick('VIP 무료 부활','Free VIP revive','VIP無料復活'):
        (method==='ad'?pick('광고 할인 부활','Watch ad','広告で割引'):pick('코인 부활','Revive','復活'))+'  −'+o.cost.toLocaleString()+pick(' 코인',' coins','コイン');
      const saving=o.saved>0?' · '+q.discount+pick('% 할인','% off','%引き')+' (−'+o.saved+')':'';
      add(method,label,o.allowed,hint+saving,o.cost);
    }
  }).catch(()=>{if(live())info.textContent=pick('연결 실패 · 코인 차감 없음','Connection lost. No coins spent.','接続失敗。コインは消費されていません。');});
}
