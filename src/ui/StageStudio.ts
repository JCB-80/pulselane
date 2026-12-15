import { STAGE_DECORS, stageDecorFor, type StageDecorId, type StageDecorSpec, type RailEqId, type TrackSpec } from '../config/gameConfig';
import type { PlayerSaveData } from '../services/OfflineStorage';
import { pick, locDecor } from '../i18n/i18n';
import { STAIR_SCALE, drawRailEq, drawEqImpact } from '../render/StageRig';
import { paintVenue, venueArt } from '../render/StageSets';

import { productArt } from './Storefront';

const artIndex:Partial<Record<StageDecorId,number>> = {
  woofer_speaker:1, club_spotlights:2, side_equalizer:3, laser_grid:4,
  spark_fountains:5, crowd_glowsticks:6, floating_rings:7, star_warp:8,
};
const colors = ['#32deff', '#fc68bd','#ffbf44'];

/** A short reusable demo. It never starts an actual track, spends currency or awards points. */
export function previewRig(canvas: HTMLCanvasElement, eq: RailEqId, bpm: number, decor?: StageDecorId): void {
  const c=canvas.getContext('2d');
  if (!c) return;
  const still=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const start=performance.now();
  const bands=new Float32Array(8);
  if (decor && !venueArt().complete) {
    venueArt().addEventListener('load',()=>{
      if (canvas.isConnected) previewRig(canvas,eq,bpm,decor);
    }, {once:true});
  }
  const paint=(now:number) => {
    if(!canvas.isConnected || canvas.closest('.nb-hidden'))return;
    const age=still?3.18:Math.min(3.18, (now-start)*bpm/60000);
    const b=age%1;
    const lane=Math.floor(age)%3;
    for(let k=0;k<8;k++)bands[k]=.47+.28*Math.cos(k*1.35+age*5)+Math.exp(-b*4)*.4;
    const width=decor?130:225;
    const height=decor?12:40;
    const end=decor?140:113;
    c.setTransform(2,0,0,2,0,0);
    c.clearRect(0,0,360,146);
    c.fillStyle=decor?'#07091d44':'#070b20a6';c.fillRect(0,0,360,146);
    const plate = decor && paintVenue(c,decor,360,146,true);
    const horizon = plate ? plate.stairs : (decor ? 103 : 9);
    const startWidth = decor ? width*1.28*STAIR_SCALE : width;
    const widthAt = (pos:number) => startWidth + (width*1.28-startWidth)*pos/(end-horizon);
    const pulses=[0,0,0];
    const stroke=[.32,.32,.32];
    pulses[lane]=Math.max(0,1-4*b);
    stroke[lane]+=.68*pulses[lane]**2;
    const approach=Math.max(0, (b-.68)/.32);
    stroke[(lane+1)%3]+=.68*approach**2;
    drawRailEq(c,eq,180,horizon,startWidth,height,bands,stroke,age,still,widthAt(height),pulses);
    for(let i=0;i<3;i++){
      const dx=(i-1)*startWidth/3;
      const x=180+(i-1)*width*1.28/3;
      const col=colors[i];
      c.fillStyle=col+'26';
      c.beginPath();c.moveTo(180+dx-startWidth*.15,horizon);c.lineTo(180+dx+startWidth*.15,horizon);
      c.lineTo(x+width*.197,end);c.lineTo(x-width*.197,end);c.fill();
      c.fillStyle=col;c.fillRect(x-width*.19,end,width*.38,2);
      if(!decor && !still && i===(lane+2)%3)drawEqImpact(c,eq,x,end,width*.38,1-b,i);
      if(i!==lane)continue;
      const pos = height + (end-horizon-height)*(still ? .64 : b);
      const span=widthAt(pos);
      const w=span*.26, tx=180+(i-1)*span/3;
      c.beginPath();c.roundRect(tx-w/2,horizon+pos-3,w,6,2);c.fill();
      c.strokeStyle='#fff';c.lineWidth=1;c.stroke();
    }
    if(age<3.18)requestAnimationFrame(paint);
  };
  paint(start);
}

export function mountDecorStudio(root:HTMLElement, save:PlayerSaveData, track:TrackSpec,
  apply:(id:StageDecorId)=>string):void {
  const special=stageDecorFor(track.stageNo);
  const rows=[...(special?[special]:[]),...STAGE_DECORS.filter(d=>!d.stages)];
  const active=(s:StageDecorSpec)=>save.equippedDecors.includes(s.id);
  const owned=(s:StageDecorSpec)=>save.unlockedDecors.includes(s.id);
  const preview=pick('미리보기','Preview','プレビュー');
  root.innerHTML= `
    ${special?.stages?`<section class="nb-decor-hero">
      <div class="nb-fx-header"><strong>ST. ${String(special.stages[0]).padStart(2,'0')} – ${String(special.stages[1]).padStart(2,'0')} · ${pick('전용 무대','Stage set','専用演出')}</strong>
      <button class="nb-btn" data-decor-replay>↻ ${preview}</button></div>
      <div class="nb-fx-stage ${track.stageNo>20?'nb-beam-stage':''}" data-decor-scene></div>
      <section data-slot="${special.id}"></section>
    </section>`:''}
    <div class="nb-fx-header"><strong>${pick('모든 무대','All stages','全ステージ')} · 8</strong>
      <span>${pick('여러 개 동시 배치 가능','Mix and match','複数配置可')}</span></div>
    ${rows.filter(s=>!s.stages).map(d=>`<section data-slot="${d.id}"></section>`).join('')}`;
  const replay=()=>{
    const target=root.querySelector('[data-decor-scene]');
    if(!special || !target)return;
    const canvas=document.createElement('canvas');canvas.width=720;canvas.height=292;
    target.replaceChildren(canvas);
    previewRig(canvas,save.equippedRailEq,track.bpm,special.id);
  };
  root.querySelector<HTMLButtonElement>('[data-decor-replay]')?.addEventListener('click',replay);
  const refreshPrices=()=>{
    for(const item of rows){
      const button=root.querySelector<HTMLButtonElement>('[data-decor="'+item.id+'"]');
      button?.classList.toggle('mh-short',!owned(item)&&item.priceGems>save.gems);
    }
  };
  let pending:StageDecorSpec|undefined;
  const draw=(d:StageDecorSpec,msg='')=>{
    const slot=root.querySelector<HTMLElement>('[data-slot="'+d.id+'"]')!;
    const copy=locDecor(d.id,d.name,d.desc);
    const label=active(d) ? pick('해제','Remove','外す') : owned(d) ? pick('배치','Place','配置') :
      pick(d.priceGems+'젬 구매','Buy · '+d.priceGems,d.priceGems+'ジェム');
    const art=artIndex[d.id];
    slot.innerHTML=`<div class="nb-shop-row nb-decor-item ${active(d)?'vip':''}">
      ${art===undefined?'':productArt(art,true)}
      <div><strong>${active(d)?'✓ ':''}${copy.name}</strong><p>${copy.desc}</p></div>
      <button type="button" class="nb-btn nb-buy-pill ${active(d)?'gold':''}" data-decor="${d.id}">${label}</button></div>
      <div class="nb-fx-hint" role="status"></div>`;
    const hint=slot.querySelector<HTMLElement>('.nb-fx-hint')!;
    hint.textContent=msg;
    const key=slot.querySelector<HTMLButtonElement>('[data-decor]')!;
    key.classList.toggle('mh-short',!owned(d)&&d.priceGems>save.gems);
    key.setAttribute('aria-label',copy.name+' '+label);
    key.onclick=()=>{
      if(key.disabled)return;
      if(pending && pending!==d){draw(pending);pending=undefined;}
      if(!owned(d)){
        const short=d.priceGems-save.gems;
        if(short>0){
          hint.textContent=pick(short+'젬이 더 필요해요.',short+' more gems needed.', 'あと'+short+'ジェム必要です。');
          return;
        }
        if(pending!==d){
          pending=d;key.dataset.confirm='1';
          key.textContent=pick('구매 확정','Confirm','購入確定');
          key.setAttribute('aria-label',copy.name+' '+key.textContent);
          hint.textContent=pick(d.priceGems+'젬을 쓰고 배치할까요?','Spend '+d.priceGems+' gems?',d.priceGems+'ジェムで購入しますか？');
          const cancel=document.createElement('button');
          cancel.className='nb-btn';cancel.textContent=pick('취소','Cancel','キャンセル');
          cancel.onclick=()=>{pending=undefined;draw(d);};
          hint.append(cancel);
          return;
        }
      }
      pending=undefined;
      key.disabled=true;
      const wasActive=active(d);
      const result=apply(d.id);
      const balance=root.closest('.nb-studio')?.querySelector('[data-studio-balance]');
      if(balance)balance.textContent=save.gems.toLocaleString();
      draw(d,wasActive===active(d) ? result : active(d)
        ? pick('배치 완료','Placed','配置しました') : pick('배치 해제','Removed','外しました'));
      refreshPrices();
      if(d===special && active(d))replay();
    };
  };
  root.addEventListener('mh-wallet',()=>{
    for(const item of rows) if(item!==pending || owned(item)) draw(item);
    refreshPrices();
  });
  rows.forEach(d=>draw(d));
  replay();
}
