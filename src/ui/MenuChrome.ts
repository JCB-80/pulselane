import { icon } from './ConsoleControls';
import { pick } from '../i18n/i18n';

export function menuHead(symbol:Parameters<typeof icon>[0], title:string, extra='', closeId='nb-modal-close') {
  const close=pick('닫기','Close','閉じる');
  return `<header class="nb-menu-head">
    <h3>${icon(symbol)}<span>${title}</span></h3>${extra}
    <button class="nb-btn nb-menu-key" id="${closeId}" aria-label="${close}" title="${close}">${icon('close')}</button>
  </header>`;
}

const metals=[
  ['#fff1ce','#ffb475','#c96b39','#603422'],
  ['#ffffff','#d6ebff','#8aa5c3','#3a4a73'],
  ['#fffbd5','#ffd968','#e99326','#8a4811'],
  ['#f3ffff','#83ffeb','#2db7b2','#19597b'],
  ['#ffffff','#85deff','#598dfa','#293aa3'],
  ['#fff4fc','#f4b7ff','#a170fa','#5f268c'],
];
// Separate gradient IDs allow the lobby badge and the larger season insignia to coexist.
export function insignia(tier:number, id='league') {
  const [lit,face,edge,shade]=metals[tier]??metals[0];
  const metal=`url(#${id}-alloy)`, rim=`url(#${id}-rim)`;
  return `<svg class="nb-insignia" viewBox="0 0 128 112" aria-hidden="true">
    <defs>
      <linearGradient id="${id}-alloy" x1=".15" x2=".86" y1="0" y2="1">
        <stop stop-color="${lit}"/><stop offset=".27" stop-color="${face}"/><stop offset=".49" stop-color="${edge}"/>
        <stop offset=".51" stop-color="${shade}"/><stop offset=".74" stop-color="${face}"/><stop offset="1" stop-color="${edge}"/>
      </linearGradient>
      <linearGradient id="${id}-rim" x2="0" y2="1">
        <stop stop-color="#fff"/><stop offset=".23" stop-color="${face}"/><stop offset=".64" stop-color="${edge}"/><stop offset="1" stop-color="${lit}"/>
      </linearGradient>
      <radialGradient id="${id}-core" cx=".36" cy=".18" r=".82">
        <stop stop-color="${shade}"/><stop offset=".7" stop-color="#141c2d"/><stop offset="1" stop-color="#040913"/>
      </radialGradient>
    </defs>
    ${['','translate(128) scale(-1 1)'].map(t=>`<g transform="${t}">
      <path fill="${shade}" d="M2 28 45 40 44 90 18 76 13 64 7 54 10 51Z"/>
      <path fill="${metal}" stroke="${rim}" d="M2 25 39 36 41 50 10 40ZM7 45 40 55 41 68 15 57ZM15 62 43 74 45 86 22 73Z"/>
      <path fill="${lit}" d="M2 25 39 36 40 39 4 27ZM7 45 40 55 41 58 9 47Z"/>
    </g>`).join('')}
    <path fill="${shade}" d="M64 6 107 26 99 76 64 109 29 76 21 26Z"/>
    <path fill="${metal}" stroke="${rim}" stroke-width="2" d="M64 3 106 24 97 73 64 104 31 73 22 24Z"/>
    <path fill="${rim}" d="M22 24 64 3 64 13 32 30ZM31 73 64 94 64 104Z"/>
    <path fill="url(#${id}-core)" stroke="${shade}" stroke-width="2" d="M64 12 97 29 90 69 64 93 38 69 31 29Z"/>
    <circle cx="64" cy="50" r="25" fill="none" stroke="${rim}" stroke-width="1.4"/>
    <path fill="#ffffff18" d="M36 32 64 17 91 31 40 60Z"/>
    <path fill="${shade}" transform="translate(0,3)" d="M45 61 55 38H63L53 61ZM56 61 66 38H74L64 61ZM67 61 74 45H82L75 61Z"/>
    <path fill="${rim}" d="M45 61 55 38H63L53 61ZM56 61 66 38H74L64 61ZM67 61 74 45H82L75 61Z"/>
    <path fill="${lit}" d="m64 77 4 5-4 5-4-5Z"/>
  </svg>`;
}
