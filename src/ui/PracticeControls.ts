import type { TrackSpec } from '../config/gameConfig';
import { recordedBeats } from '../modes/StageTourMode';
import { pick } from '../i18n/i18n';
import { icon } from './ConsoleControls';

const duration=(s:number)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');

export function practiceControls(track:TrackSpec,max:number) {
  const bins=Array.from({length:72},()=>({sum:0,count:0}));
  for(const [ms,strength] of recordedBeats(track.id)){
    const i=Math.min(bins.length-1,Math.floor(ms*bins.length/(1000*track.durationSec)));
    bins[i].sum+=strength;
    bins[i].count++;
  }
  const wave=bins.map(({sum,count},i)=>{
    const strength=sum/Math.max(count,1)/100;
    const height=Math.max(2,Math.round(34*strength*strength));
    return `<rect x="${i*4}" y="${18-height/2}" width="2.5" height="${height}" rx="1"/>`;
  }).join('');
  const end=Math.min(max,20);
  return `<div class="nb-practice-content">
    <div class="nb-loop-title"><strong>${track.title}</strong><span>${track.bpm} BPM</span></div>
    <div class="nb-wave">
      <svg viewBox="0 0 288 36" preserveAspectRatio="none" aria-hidden="true">
        <defs><clipPath id="nb-selection"><rect height="36" width="0"/></clipPath></defs>
        <g id="nb-bars">${wave}</g><use href="#nb-bars" clip-path="url(#nb-selection)" fill="currentColor"/>
      </svg>
      <input type="range" id="nb-loop-left" min="0" max="${max}" value="0" aria-label="${pick('시작 위치','Loop start','開始位置')}">
      <input type="range" id="nb-loop-right" min="0" max="${max}" value="${end}" aria-label="${pick('종료 위치','Loop end','終了位置')}">
    </div>
    <div class="nb-loop-scale"><span>0:00</span><output id="nb-loop-duration"></output><span>${duration(max)}</span></div>
    <div class="nb-practice">
      <label>${pick('시작 (초)','Start (s)','開始 (秒)')}<input id="nb-loop-a" type="number" inputmode="numeric" value="0" min="0" max="${max-3}"></label>
      <label>${pick('종료 (초)','End (s)','終了 (秒)')}<input id="nb-loop-b" type="number" inputmode="numeric" value="${end}" min="3" max="${max}"></label>
      <label>${pick('배속','Speed','速度')}<span class="nb-rate"><select id="nb-loop-rate">${[.7,.8,.9,1,1.1,1.2].map(r=>`<option ${r===1?'selected':''} value="${r}">${r.toFixed(1)}×</option>`).join('')}</select>${icon('next')}</span></label>
    </div>
    <button class="nb-btn nb-primary" id="nb-loop-start">${icon('play')}${pick('반복 연습 시작','Start loop','リピート練習')}</button>
    <small id="nb-practice-note" role="status">${pick('연습 중에는 기록과 코인이 바뀌지 않아요.','Practice leaves scores and coins unchanged.','練習では記録とコインは変わりません。')}</small>
  </div>`;
}

export function bindPractice(root:HTMLElement,max:number,begin:(loop:{start:number;end:number;rate:number})=>void) {
  const go=root.querySelector<HTMLButtonElement>('#nb-loop-start');
  if(!go)return;
  const get=(id:string)=>root.querySelector<HTMLInputElement>('#nb-loop-'+id)!;
  const left=get('left'),right=get('right'),a=get('a'),b=get('b'),rate=get('rate');
  const note=root.querySelector<HTMLElement>('#nb-practice-note')!;
  const hint=note.textContent;
  const wave=root.querySelector<HTMLElement>('.nb-wave')!;
  const selection=wave.querySelector('clipPath rect')!;
  const refresh=()=>{
    const start=a.valueAsNumber,end=b.valueAsNumber;
    const valid=a.validity.valid && b.validity.valid && end-start>=3 && start>=0 && end<=max;
    go.disabled=!valid;
    note.textContent=valid?hint:pick('3초 이상 선택하세요.','Select at least 3 seconds.','3秒以上選択してください。');
    if(!valid)return;
    left.value=String(start);right.value=String(end);
    left.setAttribute('aria-valuetext',duration(start));right.setAttribute('aria-valuetext',duration(end));
    selection.setAttribute('x',String(start/max*288));
    selection.setAttribute('width',String((end-start)/max*288));
    wave.style.setProperty('--from',100*start/max+'%');
    wave.style.setProperty('--to',100*end/max+'%');
    get('duration').textContent=duration(start)+' – '+duration(end);
  };
  left.oninput=()=>{a.value=String(Math.min(+left.value,+right.value-3));b.value=right.value;refresh();};
  right.oninput=()=>{a.value=left.value;b.value=String(Math.max(+right.value,+left.value+3));refresh();};
  a.oninput=b.oninput=refresh;
  refresh();
  go.onclick=()=>{if(!go.disabled)begin({start:+a.value,end:+b.value,rate:+rate.value});};
}
