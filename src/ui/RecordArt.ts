import { GAME_NAME, LANG, pick } from '../i18n/i18n';
import { icon } from './ConsoleControls';

// Original letterforms. Keep the mark in one coordinate system from phone to wide displays.
export function titleMark(): string {
  const a = 'M0 80V18L18 0H60V80H39V55H21V80ZM21 37H39V18H28L21 25Z';
  const d = 'M0 0H46L61 15V62L43 80H0ZM22 19V61H34L40 55V25L34 19Z';
  return `<div class="nb-brand" role="img" aria-label="${GAME_NAME}">
    <svg class="mh-logo" aria-hidden="true" viewBox="0 0 500 104" fill-rule="evenodd">
      <defs>
        <linearGradient id="mh-white" x2="0" y2="1">
          <stop stop-color="#fff"/><stop offset=".44" stop-color="#effafe"/><stop offset="1" stop-color="#98c8e8"/>
        </linearGradient>
        <linearGradient id="mh-cherry" x2=".24" y2="1">
          <stop stop-color="#ff9174"/><stop offset=".45" stop-color="#ff5263"/><stop offset="1" stop-color="#ed1756"/>
        </linearGradient>
      </defs>
      <g transform="translate(24 8) skewX(-13)">
        <g fill="url(#mh-white)">
          <path d="M0 80V0H24L38 31 52 0H76V80H55V35L41 64H35L21 35V80Z"/>
          <path transform="translate(80)" d="${a}"/><path transform="translate(144)" d="${d}"/>
        </g>
        <g fill="url(#mh-cherry)">
          <path transform="translate(211)" d="M0 0H22V31H40V0H62V80H40V50H22V80H0Z"/>
          <path transform="translate(277)" d="${a}"/>
          <path transform="translate(341)" d="M0 80V0H21L43 40V0H64V80H43L21 40V80Z"/>
          <path transform="translate(409)" d="${d}"/>
        </g>
        <path fill="#51f0ff" d="M0 86H199L194 91H0ZM206 86H223L218 91H201ZM230 86H247L242 91H225Z"/>
        <path fill="#ff3667" d="M254 86H451L446 91H249Z"/>
      </g>
    </svg>
    ${LANG==='en'?'':`<span class="mh-ko">${LANG==='ja'?'マッドハンド':GAME_NAME}</span>`}
  </div>`;
}

// All 25 covers share a single texture. Use the stable stage number, not the carousel index.
export function jacket(stage:number, thumbnail=false): string {
  const i = stage - 1;
  const position = `--x:${(i % 5)*25}%;--y:${Math.floor(i / 5)*25}%`;
  if (thumbnail) return `<span class="mh-thumb mh-art" aria-hidden="true" style="${position}"></span>`;
  return `<div class="mh-sleeve" aria-hidden="true" style="${position}">
    <div class="mh-record">
      <div class="mh-vinyl"><i class="mh-art"></i></div>
      <div class="mh-cover mh-art"><span>${icon('pulse')}</span></div>
    </div>
  </div>`;
}

// These choose profiles on the device. A provider name alone does not verify an account.
export function profileChoices(first:boolean): string {
  const label = pick('이 기기의 프로필 선택','Choose a profile on this device','端末のプロフィールを選択');
  const providers = [['GOOGLE','Google'],['KAKAO',LANG==='ko' ? '카카오' : 'Kakao'],['APPLE','Apple']];
  return `<div class="mh-profiles" role="group" aria-label="${label}">
    <span>${label}</span>
    ${providers.map(([provider,name])=>`<button class="nb-btn" ${first?'data-first-login':'data-prov'}="${provider}">${name}</button>`).join('')}
  </div>`;
}
