/// <reference types="vite/client" />
import { pick } from '../i18n/i18n';

// Small hand-drawn faces for the physical controls. All colors are local to each SVG.
const symbols = {
  pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor" stroke="none"/>',
  reset: '<path d="M20 7v5h-5M20 12a8 8 0 1 0-2.5 5.9"/><path d="m20 12-3-3"/>',
  book: '<path d="M5 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2m-2 16c0-1 .8-2 2-2h12M8.5 8h6m-6 4h4"/>',
  mail: '<rect x="2" y="5" width="20" height="15" rx="3"/><path d="m3 7 8 6q1 .8 2 0l8-6"/>',
  loop: '<path d="M4 11V9q0-3 3-3h13l-3.5-3.5M20 13v2q0 3-3 3H4l3.5 3.5M20 6l-3.5 3.5M4 18l3.5-3.5"/>',
  coin: '<circle cx="12" cy="12" r="10" fill="#e89636" stroke="#ffe0a2" stroke-width="1.2"/><circle cx="12" cy="12" r="7.3" fill="#ffcd63" stroke="#ad5717" stroke-width="1"/><path d="m7 15 3-7h3l-3 7zm5 0 3-7h2l-3 7z" fill="#a55421" stroke="none"/><path d="M5 8a8 8 0 0 1 8-4" stroke="#fff8c3" stroke-width="1.5"/>',
  music: '<path d="M9 17V6l11-3v12M9 10l11-3"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="17" cy="16" rx="3" ry="2.5"/>',
  star: '<path d="m12 2 3 6.5 7 1-5 5 1 7-6-3.4-6 3.4 1-7-5-5 7-1z" fill="currentColor" stroke-width="1"/>',
  home: '<path d="m3 10 9-7 9 7v10h-6v-7H9v7H3Z"/>',
  heart: '<path d="M12 21C-7 9 6 0 12 7c6-7 19 2 0 14z"/><path d="M6.8 13h3l1.6-3 1.8 6 1.7-3H18"/>',
  pulse: '<path fill="#70ecff" d="M0 14h4l5-12h4L6 20H0z"/><path fill="#ebf8ff" d="M8 20l7-18h4l-7 18z"/><path fill="#ff5677" d="M14 20l5-12h5l-5 12z"/>',
  play: '<path d="M5 3.9Q5 1.5 7.2 2.7l14 8Q23.5 12 21 13.4l-14 8Q5 22.5 5 20Z" fill="currentColor"/>',
  prev: '<path d="m14.8 5-7 7 7 7" stroke-width="3"/>',
  next: '<path d="m9.2 5 7 7-7 7" stroke-width="3"/>',
  close: '<path d="m6 6 12 12 M6 18 18 6" stroke-width="2.6"/>',
  check: '<path d="m4 12 5 5 11-11" stroke-width="2.6"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  bolt: '<path d="M14 1 3 14h7l-1 9 12-14h-8z" fill="#ffd786"/>',
  shield: '<path d="M12 2 3.5 5v6Q4 18 12 22q8-4 8.5-11V5z" fill="#7bcaff" stroke="#beefff" stroke-width="1.25"/><path d="M12 5v14q6-4 6-9V7z" fill="#3275df"/>',
  gem: '<path d="M2 9 7 3h10l5 6-10 12z" fill="#52c5ff" stroke="#acf3ff" stroke-width="1.1"/><path d="m2 9 10 12-4-12zm20 0L12 21l4-12" fill="#3475ea"/><path d="m8 9 4-6 4 6zM2 9l5-6 1 6" fill="#edffff"/><path d="M16 9h6l-5-6z" fill="#9aeaff"/>',
  user: '<circle cx="12" cy="7.4" r="4"/><path d="M4 20c0-9 16-9 16 0Z"/>',
  settings: '<path d="m10 2-.7 2.4-2.1 1.2L4.8 5 2.5 9l1.8 1.9v2.2L2.5 15l2.3 4 2.4-.6 2.1 1.2L10 22h4l.7-2.4 2.1-1.2 2.4.6 2.3-4-1.8-1.9v-2.2L21.5 9l-2.3-4-2.4.6-2.1-1.2L14 2Z"/><circle cx="12" cy="12" r="3.4"/>',
  pass: '<g transform="rotate(-12 12 12)"><path d="M2 5h20v5a2 2 0 0 0 0 4v5H2v-5a2 2 0 0 0 0-4Z" fill="#ffcc69" stroke="#fff4c9" stroke-width="1.2"/><path d="M16 6v2m0 3v2m0 3v2" stroke="#905329"/><path d="m9 8 1.2 2.7 3 .4-2.2 2 .5 3L9 14.6 6.3 16l.7-3-2.2-2 3-.3z" fill="#953d18" stroke="none"/></g>',
  trophy: '<path d="M6 5H2q0 8 8 8m8-8h4q0 8-8 8" stroke="#ffc46c" stroke-width="2.1"/><path d="M6 3h12v6q0 4-5 6v3l4 1v2H7v-2l4-1v-3Q6 13 6 9Z" fill="#ffc659" stroke="#fff2bb" stroke-width="1"/><path fill="#dd812c" d="M13 14q4-2 4-6V4h-3q2 4-1 10"/><path d="M9 5v4" stroke="#fffbdb" stroke-width="2.1"/>',
  sound: '<path d="M3 10v4M7.5 6v12M12 2v20m4.5-15v10m4.5-8v6"/>',
  studio: '<path d="M5 3v18m7-18v18m7-18v18" stroke="#64b7ff"/><g fill="#aeedff" stroke="#edfeff" stroke-width="1"><rect x="2.4" y="5" width="5.2" height="5" rx="1.2"/><rect x="9.4" y="14" width="5.2" height="5" rx="1.2"/><rect x="16.4" y="7" width="5.2" height="5" rx="1.2"/></g>',
  shop: '<path d="M4 8h16l1.1 11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" fill="#caa7ff" stroke="#f5ddff" stroke-width="1.4"/><path d="M8 10V6a4 4 0 0 1 8 0v4" stroke="#f4eaff"/><path d="m13 11-5 5h3l-1 4 6-6h-3z" fill="#673ea4" stroke="none"/>',
  gift: '<path d="M4 10h16v11H4z" fill="#eb5479" stroke="#ff99ab" stroke-width="1.2"/><path d="M2 7h20v5H2z" fill="#ff99a6" stroke="#ffe6dc" stroke-width="1"/><path d="M12 7C10-1 1 3 7 6.5L12 7C14-1 23 3 17 6.5Z" stroke="#ffe4a1"/><path d="M12 8v13" stroke="#fff2ae" stroke-width="3"/>',
};
export function icon(name: keyof typeof symbols): string {
  return `<svg class="nb-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="${['pulse','gem','play','bolt'].includes(name) ? 'none' : 'currentColor'}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${symbols[name]}</svg>`;
}

export function wordmark(): string {
  const brand = pick('미친<b>손</b>', 'MAD<b>HAND</b>', 'マッド<b>ハンド</b>');
  return `<div class="nb-brand">${icon('pulse')}<span>${brand}</span></div>`;
}

// Keep press feedback on its own key. A rebuilt panel must never inherit the old key's flash.
export function bindControls(root: HTMLElement, sound: (strong: boolean) => void): void {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const active = new Map<number, HTMLElement>();
  const find = (target: EventTarget | null) => target instanceof Element
    ? target.closest<HTMLElement>('button.nb-btn:enabled,summary.nb-btn') : null;
  const release = (id: number) => {
    const btn = active.get(id);
    active.delete(id);
    if (btn && ![...active.values()].includes(btn)) btn.classList.remove('nb-down');
  };
  root.addEventListener('pointerdown', e => {
    const key = find(e.target);
    if (!key || e.button !== 0) return;
    active.set(e.pointerId, key);
    key.classList.add('nb-down');
  }, true);
  window.addEventListener('pointermove', e => {
    const key = active.get(e.pointerId);
    if (!key) return;
    const r = key.getBoundingClientRect();
    if (e.clientX < r.left - 5 || e.clientX > r.right + 5 || e.clientY < r.top - 5 || e.clientY > r.bottom + 5)
      release(e.pointerId);
  }, {passive:true});
  for (const type of ['pointerup','pointercancel'] as const)
    window.addEventListener(type, e => release(e.pointerId), true);
  window.addEventListener('blur', () => { for (const id of active.keys()) release(id); });
  root.addEventListener('click', e => {
    const key = find(e.target);
    if (!key || key.id === 'nb-cal-tap') return;
    if (key.closest('.nb-lobby') && root.querySelector('.nb-login:not(.nb-hidden)')) return;
    const strong = key.classList.contains('nb-play-btn');
    sound(strong);
    if (motion.matches || !key.offsetWidth) return;
    const r = key.getBoundingClientRect();
    const glow = document.createElement('span');
    glow.className = 'nb-strike';
    glow.style.setProperty('--x', (e.detail ? e.clientX - r.left : r.width / 2) + 'px');
    glow.style.setProperty('--y', (e.detail ? e.clientY - r.top : r.height / 2) + 'px');
    key.querySelector('.nb-strike')?.remove();
    key.append(glow);
    setTimeout(() => glow.remove(), 340);
  }, true);
}
