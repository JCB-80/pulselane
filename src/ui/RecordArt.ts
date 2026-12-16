import { providersFor, type SocialProvider } from '../services/IdentityRules.ts';
import { GAME_NAME, LANG, pick } from '../i18n/i18n';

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
          <stop stop-color="#ffcb6e"/><stop offset=".45" stop-color="#ff7130"/><stop offset="1" stop-color="#f52931"/>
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
        <path fill="#ff5730" d="M254 86H451L446 91H249Z"/>
      </g>
    </svg>
    ${LANG==='en'?'':`<span class="mh-ko">${LANG==='ja'?'マッドハンド':GAME_NAME}</span>`}
  </div>`;
}

// All 25 covers share a single texture. Use the stable stage number, not the carousel index.
function coordinates(stage:number): string {
  const i = stage - 1;
  return `--x:${(i % 5)*25}%;--y:${Math.floor(i / 5)*25}%`;
}

export function jacket(stage:number, thumbnail=false): string {
  const name = thumbnail ? 'mh-thumb' : 'mh-sleeve';
  return `<span class="${name} mh-art" data-stage="${stage}" aria-hidden="true" style="${coordinates(stage)}"></span>`;
}

export function stageBackdrop(stage:number): string {
  return `<div class="mh-backdrop mh-art" aria-hidden="true" style="${coordinates(stage)}"></div>`;
}

export const providerNames:Record<SocialProvider,string>={
  GOOGLE:'Google', APPLE:'Apple', KAKAO:pick('카카오','Kakao','カカオ'), LINE:'LINE', TELEGRAM:'Telegram', DISCORD:'Discord'
};

const marks:Record<SocialProvider,string>={
  APPLE:'<path d="M17.1.6c.2 1.6-.6 3.2-1.5 4.2-1 1.1-2.3 1.8-3.8 1.7-.2-1.5.6-3 1.5-4A5.9 5.9 0 0 1 17.1.6ZM21.6 17c-.4 1.4-1 2.6-1.9 3.9-1 1.5-2 2.9-3.6 2.9-1.4 0-1.9-.9-3.8-.9s-2.5.9-3.9.9c-1.6 0-2.8-1.6-3.8-3.1C2.2 17.1 1 11.4 3.5 8.4a5.7 5.7 0 0 1 4.4-2c1.6 0 3 1 4.1 1s3-1.2 4.7-1.1c.8 0 3.1.3 4.6 2.5-3.8 2-3.7 6.4.3 8.2Z"/>',
  GOOGLE:'<path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.4a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.6-5.2 3.6-8.8Z"/><path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.9-3a7 7 0 0 1-10.7-3.8h-4v3.1A12 12 0 0 0 12 24Z"/><path fill="#FBBC05" d="M5.3 14.3a7 7 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8Z"/><path fill="#EA4335" d="M12 4.8a6.6 6.6 0 0 1 4.6 1.8l3.5-3.4A11.6 11.6 0 0 0 12 0 12 12 0 0 0 1.3 6.6l4 3.1A7.1 7.1 0 0 1 12 4.8Z"/>',
  KAKAO:'<path d="M12 2C5.7 2 .8 6 .8 10.8c0 3.1 2.1 5.8 5.4 7.4l-1.1 4c-.1.5.3.7.7.4l4.8-3.2 1.4.1c6.2 0 11.2-3.9 11.2-8.7S18.2 2 12 2Z"/>',
  LINE:'<path d="M23.5 10.4c0-5-5.1-9.1-11.5-9.1S.5 5.4.5 10.4c0 4.5 4.1 8.3 9.7 9 .9.2 1.1.5.9 1.6l-.2 1.4c-.1.7.5.8 1.3.4 3.7-1.8 11.3-7.1 11.3-12.4Z"/><path fill="none" stroke="#00783c" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" d="M4 8.4v4.2h2.5m2-4.2v4.2m2 0V8.4l3.3 4.2V8.4m5.5 0h-3v4.2h3m-3-2.1h3"/>',
  TELEGRAM:'<path d="M2 10.5 21 3q2.5-1 2 1.6L20 20c-.2 1.4-1 1.9-2.5 1l-7.2-5.4q-1-.8.2-2L18 6.9c.4-.4.1-.8-.5-.4l-10 6.6q-.8.6-1.9.1L2 12q-2-.7 0-1.5Z"/>',
  DISCORD:'<path fill-rule="evenodd" d="M5 4q3-1.5 5-1.5l.5 1.3h3l.5-1.3q3 .3 5 1.5 4 5 4.5 14-2.5 2-6 3l-1.2-2 2-1.2-1-.5q-5.3 2.5-10.6 0l-1 .5 2 1.2-1.2 2q-3.5-1-6-3Q1 9 5 4Zm3.4 11a2 2.4 0 1 0 0-4.8 2 2.4 0 1 0 0 4.8Zm7.2 0a2 2.4 0 1 0 0-4.8 2 2.4 0 1 0 0 4.8Z"/>'
};

export function profileChoices(region:string): string {
  return providersFor(region).map(provider=>{
    const name=providerNames[provider];
    const label=pick(name+(provider==='TELEGRAM'||provider==='LINE'?'으로':'로')+' 로그인',
      'Sign in with '+name,name+'でログイン');
    return `<button type="button" class="nb-btn mh-signin" data-auth="${provider}">
      <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">${marks[provider]}</svg><span>${label}</span>
    </button>`;
  }).join('');
}
