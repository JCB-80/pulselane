import { installHost } from './NativeHost';
import styles from './android.css?raw';

declare global {
  interface Window {madhandBack?:()=>boolean}
}
if (location.hostname==='appassets.androidplatform.net' && window.AndroidAuth) {
  const style=document.createElement('style');
  style.textContent=styles;
  document.head.appendChild(style);
  document.documentElement.dataset.platform='android';
  if(window.AndroidAuth.lowMemory?.()) document.documentElement.dataset.light='true';
  installHost();
  window.madhandBack=()=>{
    const focused=document.activeElement;
    if(focused instanceof HTMLInputElement){focused.blur();return true;}
    const resume=document.getElementById('mh-resume');
    if(resume) return true;
    const close=document.querySelector<HTMLButtonElement>(
      '.nb-login:not(.nb-hidden) #mh-cancel,#mh-load-error,.nb-modal-bg:not(.nb-hidden) #nb-modal-close');
    if(close){close.click();return true;}
    if(document.querySelector('.nb-ingame:not(.nb-hidden)')){
      window.dispatchEvent(new Event('madhand-suspend'));
      return true;
    }
    return false;
  };
}
