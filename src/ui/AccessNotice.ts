import { pick } from '../i18n/i18n';
import { titleMark } from './RecordArt';

const key='madhand.access.1';
export function noticeNeeded() {
  try {return localStorage.getItem(key)!=='seen';} catch {return true;}
}
export function openSettings() {
  if(window.AndroidAuth?.appSettings) window.AndroidAuth.appSettings();
  else if(window.madhandDevice?.league) void window.madhandDevice.league({action:'app.settings'}).catch(()=>{});
}
export function showNotice(root:HTMLElement,next:()=>void) {
  const android=!!window.AndroidAuth;
  const rows=[
    [pick('인터넷 연결','Internet','インターネット接続'),
     pick('로그인과 연주 시작, 랭킹 저장에 필요해요.','Used to sign in, start a song and save rankings.','ログインや演奏開始、ランキングの保存に使います。')],
    [pick('기기 저장 공간','On this device','端末内の保存'),
     pick('로그인 상태와 기록, 설정을 앱 안에 저장해요.','Your session, scores and settings stay in the app.','ログイン状態や記録、設定をアプリ内に保存します。')]
  ];
  if(android)rows.push([pick('결제와 광고','Purchases and ads','購入と広告'),
    pick('Google Play에서 구매와 복원을 처리해요. 광고에는 광고 ID가 사용될 수 있어요.',
    'Google Play handles purchases and restores. Ads may use the advertising ID.',
    '購入と復元には Google Play を使用します。広告には広告 ID を使う場合があります。')]);
  root.innerHTML=`<div class="nb-glass nb-card nb-welcome">
    ${titleMark()}
    <section class="mh-access" aria-labelledby="mh-access-title">
      <h1 id="mh-access-title">${pick('앱 접근 안내','App access','アクセスについて')}</h1>
      <p>${pick('별도로 허용할 권한은 없어요.','No permission prompts are needed.','追加の権限は必要ありません。')}</p>
      <dl>${rows.map(([label,why])=>`<dt>${label}</dt><dd>${why}</dd>`).join('')}</dl>
      <button type="button" id="mh-access-continue" class="nb-btn nb-primary">${pick('계속','Continue','続ける')}</button>
    </section></div>`;
  root.querySelector('button')!.addEventListener('click',()=>{
    try {localStorage.setItem(key,'seen');} catch { /* Storage error is handled by sign-in. */ }
    next();
  },{once:true});
}
