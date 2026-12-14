import { previewRig } from './StageStudio';
import { RAIL_EQS, type RailEqId } from '../config/gameConfig';
import { HIT_EFFECT_CATALOG, BEAM_SHAPE_CATALOG, type HitEffectId, type BeamShapeId } from '../config/gameConfig';
import { locHitEffect, locBeamShape, pick } from '../i18n/i18n';
import { drawCelebration } from '../render/StageCelebration';
import { BEAM_STEPS, beamTier, drawPillar, drawSideLights } from '../render/LightPillars';
import type { PlayerSaveData } from '../services/OfflineStorage';

const labels: Record<HitEffectId, string> = {
  neon_ring: pick('네온', 'Neon', 'ネオン'),
  diamond_shard: pick('결정', 'Ice', '結晶'),
  gold_fireworks: pick('불꽃', 'Gold', '花火'),
  holo_shockwave: pick('홀로', 'Holo', '虹'),
  stellar_wings: pick('날개', 'Wings', '翼'),
};

/** Audition the same lighting pass used on stage. No gameplay, audio, or account writes. */
function preview(canvas: HTMLCanvasElement, effect: HitEffectId): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const start = performance.now();
  function paint(now: number) {
    if (!ctx || !canvas.isConnected || canvas.closest('.nb-hidden')) return;
    // A single PERFECT, then hold a 10-combo pose. Replay only on request.
    const elapsed = reduced ? 1100 : Math.min(1100, now - start);
    const combo = elapsed >= 550;
    const progress = combo ? (elapsed - 550) / 1350 : Math.min(1, elapsed / 500);
    ctx.setTransform(2, 0, 0, 2, 360, 146);
    ctx.clearRect(-180, -73, 360, 146);
    drawCelebration(ctx, effect, combo ? 2 : 0, progress, reduced);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.shadowColor = '#09051c';
    ctx.shadowBlur = 7;
    ctx.fillStyle = '#fff6b6';
    ctx.font = '900 32px system-ui, sans-serif';
    ctx.fillText(combo ? '10' : '1', 0, 1);
    ctx.font = '900 11px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(combo ? 'COMBO' : 'PERFECT', 0, 17);
    ctx.restore();
    if (elapsed < 1100) requestAnimationFrame(paint);
  }
  paint(start);
}

const beamNames: Record<BeamShapeId, string> = {
  classic_beam: pick('네온','Neon','ネオン'),
  lightning_bolt: pick('번개','Volt','稲妻'),
  plasma_helix: pick('나선','Helix','螺旋'),
  cyber_prism: pick('프리즘','Prism','プリズム'),
  aurora_flame: pick('오로라','Aurora','オーロラ'),
};

function previewBeam(canvas: HTMLCanvasElement, id: BeamShapeId, combo: number): void {
  const c = canvas.getContext('2d');
  if (!c) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const started = performance.now();
  const level = beamTier(combo);
  const paint = (now: number) => {
    if (!canvas.isConnected || canvas.closest('.nb-hidden')) return;
    const age = still ? 1 : Math.min(1, (now - started) / 820);
    const energy = .8 + .17 * Math.sin(age * Math.PI);
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, 360, 146);
    const shade = c.createLinearGradient(0,0,0,146);
    shade.addColorStop(0,'#050c22cc');
    shade.addColorStop(.65,'#130922b8');
    shade.addColorStop(1,'#050b1df2');
    c.fillStyle = shade;
    c.fillRect(0,0,360,146);
    if (!still) drawSideLights(c,360,210,level,energy,'#ff6d8d',age*1.5);
    c.save();
    c.globalAlpha = .38;
    c.fillStyle = '#aadaff';
    c.fillRect(30,132,300,1);
    c.restore();
    // Reduced-motion previews show one static frame, with no timer or flashes.
    drawPillar(c,id,1,{cx:180,y:132},92,322,'60,205,255',energy*.61,energy,level,age*.37,false);
    c.fillStyle='#d9fcff';
    c.fillRect(144,131,72,2);
    c.shadowColor='#101329';
    c.shadowBlur=6;
    c.fillStyle='#fafcff';
    c.font='900 12px system-ui, sans-serif';
    c.fillText(combo===1 ? 'PERFECT' : combo+' COMBO',12,20);
    c.shadowBlur=0;
    if (age < 1) requestAnimationFrame(paint);
  };
  paint(started);
}

const eqLabels: Record<RailEqId, [string,string,string]> = {
  eq_neon: [pick('기본','Base','基本'),pick('네온 EQ','Neon EQ','ネオンEQ'),pick('레일별 8밴드 LED · 무료','8-band LEDs · Free','8バンドLED · 無料')],
  eq_crystal: [pick('결정','Ice','結晶'),pick('크리스털 EQ','Crystal EQ','クリスタルEQ'),pick('수정 조각과 맑은 배음','Facets and glass chime','結晶の破片と澄んだ音')],
  eq_pulse: [pick('파동','Wave','波紋'),pick('펄스 웨이브 EQ','Pulse Wave EQ','パルスEQ'),pick('휘는 파형과 이중 충격파 · 저음','Twin rings with a bass hit','二重の波紋と低音')],
  eq_comet: [pick('유성','Comet','流星'),pick('유성우 EQ','Comet EQ','流星群EQ'),pick('금빛 유성과 짧은 활강음','Golden trails and pitch glide','金色の流星と滑降音')],
  eq_solar: [pick('태양','Solar','太陽'),pick('솔라 플레어 EQ','Solar Flare EQ','太陽フレアEQ'),pick('무지개 파장과 불꽃 · 옥타브 화음','Spectrum, sparks and octaves','虹の光と火花、オクターブ音')],
};

export function mountEffectStudio(
  root: HTMLElement,
  save: PlayerSaveData,
  apply: (id: HitEffectId) => string,
  equipBeam: (id: BeamShapeId) => string,
  equipEq: (id: RailEqId) => string,
  soundEq: (id: RailEqId, bpm: number) => void,
  bpm: number,
): void {
  let combo: number = 20;
  const effects = HIT_EFFECT_CATALOG.map(spec => ({
    ...spec, label: labels[spec.id], copy: locHitEffect(spec.id, spec.name, spec.desc),
    equipped: () => save.equippedHitEffect === spec.id,
    owned: () => save.unlockedHitEffects.includes(spec.id),
    equip: () => apply(spec.id),
    show: (canvas: HTMLCanvasElement) => preview(canvas, spec.id),
  }));
  const beams = BEAM_SHAPE_CATALOG.map(spec => ({
    ...spec, label: beamNames[spec.id], copy: locBeamShape(spec.id, spec.name, spec.desc),
    equipped: () => save.equippedBeamShape === spec.id,
    owned: () => save.unlockedBeamShapes.includes(spec.id),
    equip: () => equipBeam(spec.id),
    show: (canvas: HTMLCanvasElement) => previewBeam(canvas, spec.id, combo),
  }));
  const rails = RAIL_EQS.map(spec => ({
    ...spec, label:eqLabels[spec.id][0], copy:{name:eqLabels[spec.id][1],desc:eqLabels[spec.id][2]},
    equipped: () => save.equippedRailEq === spec.id,
    owned: () => save.unlockedRailEqs.includes(spec.id),
    equip: () => equipEq(spec.id),
    show: (canvas: HTMLCanvasElement) => previewRig(canvas,spec.id,bpm),
    audition: () => soundEq(spec.id,bpm),
  }));
  const heading = document.createElement('div');
  heading.className = 'nb-fx-sections';
  heading.innerHTML = `<button class="nb-btn nb-tab" data-fx-section="hits">${pick('판정 효과','Hits','判定')}</button>
    <button class="nb-btn nb-tab" data-fx-section="beams">${pick('빛기둥','Beams','光の柱')}</button>
    <button class="nb-btn nb-tab" data-fx-section="rail">${pick('레일 EQ','Rail EQ','レールEQ')}</button>`;
  const panel = document.createElement('section');
  panel.className = 'nb-fx-panel';
  root.replaceChildren(heading, panel);
  const controls = heading.querySelectorAll<HTMLButtonElement>('.nb-tab');
  const mount = (section: number) => {
    controls.forEach((el,i) => {
      const selected = i === section;
      el.classList.toggle('active', selected);
      el.setAttribute('aria-pressed',String(selected));
    });
    mountPanel(panel, save, section===2 ? rails : section===1 ? beams : effects, section===1, section===2, combo, n => { combo = n; });
  };
  controls.forEach((el,i) => { el.onclick = () => mount(i); });
  mount(0);
}

interface PreviewItem {
  id: HitEffectId | BeamShapeId | RailEqId;
  audition?: () => void;
  label: string;
  copy: { name: string; desc: string };
  priceGems: number;
  owned: () => boolean;
  equipped: () => boolean;
  equip: () => string;
  show: (canvas: HTMLCanvasElement) => void;
}

function mountPanel(root: HTMLElement, save: PlayerSaveData, options: PreviewItem[],
  pillars: boolean, rail: boolean, combo: number, setCombo: (n: number) => void): void {
  let current = options.find(e => e.equipped()) ?? options[0];
  const equip = pick('장착', 'Equip', '装備');
  const showing = pick('장착 중', 'Equipped', '装備中');
  const again = pick('다시 보기', 'Replay', '再生');
  root.innerHTML = `
    <div class="nb-fx-header"><strong>${rail ? 'RAIL EQ · PERFECT' : 'PERFECT · COMBO'}</strong>
      <button type="button" class="nb-btn" data-fx-replay>↻ ${again}</button>
    </div>
    <div class="nb-fx-stage ${pillars ? 'nb-beam-stage' : ''}"></div>
    ${pillars ? `<div class="nb-beam-levels" role="group" aria-label="${pick('콤보 미리보기','Combo preview','コンボ表示')}">
      ${BEAM_STEPS.map(n => `<button class="nb-btn" data-level="${n}" aria-pressed="${n === combo}">${n === 1 ? 'PERFECT' : n}</button>`).join('')}
    </div>` : ''}
    <div class="nb-fx-options" role="group" aria-label="${pick('미리보기', 'Preview', 'プレビュー')}">
      ${options.map(e => `<button type="button" class="nb-btn" data-preview="${e.id}">${e.label}</button>`).join('')}
    </div>
    <div class="nb-fx-offer"></div>
    <div class="nb-fx-hint" role="status"></div>`;
  const stage = root.querySelector<HTMLElement>('.nb-fx-stage')!;
  const offer = root.querySelector<HTMLElement>('.nb-fx-offer')!;
  const hint = root.querySelector<HTMLElement>('.nb-fx-hint')!;
  const tabs = root.querySelectorAll<HTMLButtonElement>('[data-preview]');
  const replay = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 292;
    stage.replaceChildren(canvas);
    current.show(canvas);
  };
  function select(spec: PreviewItem, message?: string) {
    current = spec;
    const active = spec.equipped();
    const name = spec.copy;
    tabs.forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.preview === spec.id)));
    const action = active ? showing : spec.owned() ? equip :
      pick(`${spec.priceGems}젬 구매`, `Buy · ${spec.priceGems} 💎`, `${spec.priceGems}ジェム`);
    offer.innerHTML = `
      <div><strong>${name.name}</strong><p>${name.desc}</p></div>
      <button type="button" class="nb-btn nb-buy-pill" ${rail ? 'data-eq' : pillars ? 'data-beam' : 'data-heffect'}="${spec.id}" ${active ? 'disabled' : ''}>${action}</button>`;
    hint.textContent = message ?? (rail
      ? pick('모양을 눌러 PERFECT 키음과 타격 효과를 체험하세요.', 'Select an EQ to audition its hit sound.', '選択でPERFECTの音と光を試せます。') : pillars
      ? pick('숫자를 눌러 콤보별 빛기둥을 확인하세요.', 'Choose a combo to see the lights.', '数字を選んで光の柱を確認。')
      : pick('퍼펙트마다 빛나고 5콤보, 이후 10콤보마다 커져요.',
      'Lights up on PERFECT, at 5 and every 10 combo.', 'PERFECT、5コンボと以降10コンボごとに発動。'));
    const button = offer.querySelector<HTMLButtonElement>('button')!;
    button.onclick = () => {
      if (active || current !== spec) return;
      if (!spec.owned()) {
        if (save.gems < spec.priceGems) {
          const cost = spec.priceGems - save.gems;
          hint.textContent = pick(`${cost}젬이 더 필요해요.`, `You need ${cost} more gems.`, `あと${cost}ジェム必要です。`);
          return;
        }
        if (!button.dataset.confirm) {
          button.dataset.confirm = '1';
          button.textContent = pick('구매 확정', 'Confirm', '購入する');
          hint.textContent = pick(`${spec.priceGems}젬을 쓰고 장착할까요?`, `Spend ${spec.priceGems} gems and equip?`, `${spec.priceGems}ジェムで購入しますか？`);
          const cancel = document.createElement('button');
          cancel.className = 'nb-btn';
          cancel.textContent = pick('취소', 'Cancel', 'キャンセル');
          cancel.onclick = () => select(spec);
          hint.append(cancel);
          return;
        }
      }
      button.disabled = true;
      const result = spec.equip();
      const balance = root.closest('.nb-studio')?.querySelector('[data-studio-balance]');
      if (balance) balance.textContent = save.gems.toLocaleString();
      select(spec, spec.equipped()
        ? pick(`${name.name} 장착 완료`, `${name.name} equipped`, `${name.name}を装備しました`) : result);
    };
    replay();
  }
  const levels = root.querySelectorAll<HTMLButtonElement>('[data-level]');
  levels.forEach(btn => {
    btn.onclick = () => {
      setCombo(Number(btn.dataset.level));
      levels.forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      select(current);
    };
  });
  tabs.forEach((btn, i) => { btn.onclick = () => { select(options[i]); options[i].audition?.(); }; });
  root.querySelector<HTMLButtonElement>('[data-fx-replay]')!.onclick = () => { replay(); current.audition?.(); };
  select(current);
}
