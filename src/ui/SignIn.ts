import {noticeNeeded,showNotice,openSettings} from './AccessNotice';
import { pick } from '../i18n/i18n';
import { deviceRegion, type SocialAuthAdapter, type SocialProvider } from '../services/SocialAuthAdapter';
import { normalizeNickname } from '../services/IdentityRules';
import { profileChoices, titleMark } from './RecordArt';

export function authError(err:unknown) {
  switch((err as Error)?.message) {
    case 'invalid_nickname':return pick('글자나 숫자로 시작하고 공백과 . _ - 만 사용해 주세요.',
      'Start with a letter or number. Only spaces and . _ - are allowed as separators.','文字か数字で始め、記号は空白と . _ - のみ使えます。');
    case 'too_long':return pick('닉네임은 16자까지 입력할 수 있어요.','Use up to 16 characters.','16文字以内で入力してください。');
    case 'reserved':return pick('다른 닉네임을 입력해 주세요.','Choose a different nickname.','別のニックネームを入力してください。');
    case 'cancelled':return pick('로그인을 취소했어요.','Sign-in cancelled.','ログインをキャンセルしました。');
    case 'provider_not_configured':return pick('지금은 이 계정으로 로그인할 수 없어요.','This sign-in option is unavailable.','現在この方法ではログインできません。');
    case 'login_expired':case 'unauthorized':return pick('다시 로그인해 주세요.','Please sign in again.','もう一度ログインしてください。');
    default:return pick('계정을 확인하지 못했어요. 다시 시도해 주세요.','Couldn’t verify your account. Try again.','アカウントを確認できません。もう一度お試しください。');
  }
}

export const signOut=pick('로그아웃','Sign out','ログアウト');

export function signInScreen(root:HTMLElement,auth:SocialAuthAdapter,enter:()=>void) {
  if(noticeNeeded()){
    showNotice(root,()=>signInScreenReady(root,auth,enter));
    return;
  }
  signInScreenReady(root,auth,enter);
}
function signInScreenReady(root:HTMLElement,auth:SocialAuthAdapter,enter:()=>void){
  window.AndroidAuth?.ready?.();
  const reset=()=>auth.logout().finally(()=>location.reload());
  const render=(message='',waiting=false)=>{
    if(auth.hasCompletedLogin()) {enter();return;}
    const naming=auth.needsNickname();
    const actions=naming?`
      <form class="mh-nickname">
        <label for="nb-nick-input">${pick('닉네임 설정','Choose a nickname','ニックネーム設定')}</label>
        <p id="mh-name-hint">${pick('랭킹에 표시할 이름을 입력해 주세요.','This name will appear on the leaderboard.','ランキングに表示する名前を入力してください。')}</p>
        <div><input id="nb-nick-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
          aria-describedby="mh-name-hint nb-login-status" enterkeyhint="done"
          placeholder="${pick('닉네임 입력','Nickname','ニックネーム')}" required><output>0 / 16</output></div>
        <button class="nb-btn nb-play-btn" type="submit" id="nb-nick-save" disabled>${pick('게임 시작','Start playing','ゲーム開始')}</button>
        <button class="nb-btn mh-secondary" type="button" id="mh-signout">${pick('다른 계정으로 로그인','Use a different account','別のアカウントでログイン')}</button>
      </form>`:`
      <div class="mh-logins" role="group" aria-label="${pick('로그인','Sign in','ログイン')}">
        ${profileChoices(deviceRegion())}
      </div>`;
    root.innerHTML=`<div class="nb-glass nb-card nb-welcome">
      ${titleMark()}
      <div id="nb-login-status" role="status" aria-live="polite"></div>
      ${waiting?'<button class="nb-btn mh-secondary" id="mh-cancel">'+pick('취소','Cancel','キャンセル')+'</button>':actions}
    </div>`;
    const status=root.querySelector<HTMLElement>('#nb-login-status')!;
    status.textContent=message;
    if(message && !waiting && !naming) {
      const recovery=document.createElement('div');
      recovery.className='mh-recovery';
      const retry=document.createElement('button');
      retry.className='nb-btn';
      retry.textContent=pick('다시 확인','Try again','再確認');
      retry.onclick=()=>signInScreenReady(root,auth,enter);
      recovery.appendChild(retry);
      if(window.AndroidAuth?.appSettings || location.protocol==='madhand:'){
        const settings=document.createElement('button');
        settings.className='nb-btn';
        settings.textContent=pick('앱 설정','App settings','アプリ設定');
        settings.onclick=openSettings;
        recovery.appendChild(settings);
      }
      status.appendChild(recovery);
    }
    if(waiting) {
      root.querySelector('#mh-cancel')!.addEventListener('click',()=>{auth.cancel();render();});
      return;
    }
    if(naming) {
      const input=root.querySelector<HTMLInputElement>('input')!;
      const submit=root.querySelector<HTMLButtonElement>('#nb-nick-save')!;
      const other=root.querySelector<HTMLButtonElement>('#mh-signout')!;
      // A mobile keyboard can cover the bottom of a fixed-height WebView.
      const viewport=window.visualViewport;
      const form=input.form!;
      const fitKeyboard=()=>{
        const box=root.getBoundingClientRect();
        if(!box.height || !viewport) return;
        const visible=viewport.offsetTop+viewport.height;
        const covered=Math.max(0,box.bottom-visible);
        const scale=root.clientHeight/box.height;
        const spare=visible-box.top;
        root.classList.toggle('mh-typing',covered>0 && spare*scale<420);
        form.style.marginBottom=Math.round(covered*scale)+'px';
        if(covered>0) input.scrollIntoView({block:'nearest'});
      };
      const finishTyping=()=>{
        viewport?.removeEventListener('resize',fitKeyboard);
        viewport?.removeEventListener('scroll',fitKeyboard);
        root.classList.remove('mh-typing');
        form.style.marginBottom='';
      };
      input.addEventListener('focus',()=>{
        viewport?.addEventListener('resize',fitKeyboard);
        viewport?.addEventListener('scroll',fitKeyboard);
        fitKeyboard();
      });
      // Defer adjustment until a tap on the elevated submit button completes.
      input.addEventListener('blur',()=>window.setTimeout(()=>{
        if(document.activeElement!==input) finishTyping();
      },200));
      input.addEventListener('input',()=>{
        const length=Array.from(input.value.trim().normalize('NFC')).length;
        root.querySelector('output')!.textContent=length+' / 16';
        submit.disabled=!normalizeNickname(input.value);
        const reason=length>16?'too_long':/^guest/i.test(input.value.trim())?'reserved':'invalid_nickname';
        status.textContent=submit.disabled && length?authError(new Error(reason)):'';
      });
      other.addEventListener('click',()=>{finishTyping();other.disabled=true;submit.disabled=true;void reset();});
      form.addEventListener('submit',async e=>{
        e.preventDefault();
        if(submit.disabled) return;
        finishTyping();
        input.disabled=submit.disabled=other.disabled=true;
        try {
          await auth.updateNickname(input.value);
          if(submit.isConnected) enter();
        } catch(err) {
          input.disabled=submit.disabled=other.disabled=false;
          status.textContent=authError(err);
        }
      });
      return;
    }
    root.querySelectorAll<HTMLButtonElement>('[data-auth]').forEach(btn=>btn.addEventListener('click',async()=>{
      render(pick('로그인을 마치면 게임으로 돌아옵니다.','Return to the game after signing in.','ログイン後にゲームに戻ります。'),true);
      const current=root.querySelector('#mh-cancel')!;
      try {
        await auth.signInWithProvider(btn.dataset.auth as SocialProvider);
        if(current.isConnected && (auth.needsNickname()||auth.hasCompletedLogin())) render();
      } catch(err) {if(current.isConnected) render(authError(err));}
    }));
  };
  render(pick('계정 확인 중…','Checking account…','アカウントを確認中…'),true);
  const current=root.querySelector('#mh-cancel')!;
  void auth.restore().then(()=>{if(current.isConnected)render();})
    .catch(err=>{if(current.isConnected)render(authError(err));});
}
