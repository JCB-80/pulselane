import { league } from './league';
import type { MobileHost } from '../../src/platform/MobileHost';
import { pick } from '../../src/i18n/i18n';
import { mobileFrame } from '../../src/platform/mobileFrame';

// WKWebView on iOS 12 predates these DOM and Canvas APIs.
if (typeof globalThis === 'undefined') Object.defineProperty(window, 'globalThis', { value:window });
if (!Element.prototype.replaceChildren) {
  Element.prototype.replaceChildren = function(...items) {
    this.textContent = '';
    this.append(...items);
  };
}
if (!CanvasRenderingContext2D.prototype.roundRect) {
  // All game geometry uses one radius and positive dimensions.
  CanvasRenderingContext2D.prototype.roundRect = function(x,y,w,h,radius) {
    const r = Math.max(0, Math.min(w/2, h/2, Number(radius) || 0));
    this.moveTo(x+r, y);
    this.arcTo(x+w, y, x+w, y+h, r);
    this.arcTo(x+w, y+h, x, y+h, r);
    this.arcTo(x, y+h, x, y, r);
    this.arcTo(x, y, x+w, y, r);
    this.closePath();
  };
}

const shell = document.getElementById('app-shell')!;
const stage = document.getElementById('stage-frame')!;
const root = document.documentElement;
if (typeof WebGL2RenderingContext === 'undefined') root.dataset.light = 'true';
shell.insertAdjacentHTML('beforeend',
  '<aside class="mh-wing mh-track" aria-hidden="true"><small id="mh-stage"></small><strong id="mh-title"></strong><span id="mh-tempo"></span></aside>'+
  '<aside class="mh-wing mh-score" aria-hidden="true"><small>SCORE</small><strong id="mh-points"></strong><span id="mh-streak"></span></aside>');

let previous = '';
function fit() {
  const w = shell.clientWidth, h = shell.clientHeight;
  if (!w || !h || previous === w+'x'+h) return;
  previous = w+'x'+h;
  const frame = mobileFrame(w,h);
  stage.style.width = frame.width+'px';
  stage.style.height = frame.height+'px';
  stage.style.transform = 'scale('+frame.scale+')';
  root.style.setProperty('--wing', ((w-frame.width*frame.scale)/2)+'px');
  root.dataset.wide = String(frame.wide);
  window.dispatchEvent(new Event('madhand-layout'));
}
fit();
window.addEventListener('resize', fit);
if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(shell);
if (window.visualViewport) window.visualViewport.addEventListener('resize',fit);

function text(id:string, value:string) {
  const element = document.getElementById(id)!;
  if (element.textContent !== value) element.textContent = value;
}

const host:MobileHost = {
  league,
  bind(bus,current,pause,resume) {
    bus.on('state:changed', ({to}) => {
      const playing = to === 'PLAYING' || to === 'FEVER';
      root.dataset.playing = String(playing);
      const song = current();
      if (!playing || !song) return;
      text('mh-title',song.title);
      text('mh-stage','ST. '+String(song.stageNo).padStart(2,'0'));
    });
    bus.on('hud:update', ({bpm,score,combo}) => {
      if (root.dataset.wide !== 'true') return;
      text('mh-tempo',bpm+' BPM');
      text('mh-points',score.toLocaleString());
      text('mh-streak',combo+' COMBO');
    });
    const button = document.createElement('button');
    button.id = 'mh-resume';
    button.textContent = pick('이어서 연주','Resume','演奏を再開');
    const stop = () => {
      if (!button.isConnected && pause()) stage.appendChild(button);
    };
    button.onclick = () => {
      button.remove();
      resume();
    };
    window.addEventListener('madhand-suspend', stop);
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
    // A decode or a ranking request can finish while the app is in the background.
    bus.on('state:changed', () => { if (document.hidden) stop(); });
  },
  readAudio(ctx,url) {
    // WKWebView 12 supports XHR on registered schemes and callback-based decodeAudioData.
    return new Promise((resolve,reject) => {
      const request = new XMLHttpRequest();
      request.open('GET',url);
      request.responseType = 'arraybuffer';
      request.timeout = 20000;
      request.onerror = request.onabort = request.ontimeout = () => reject(new Error('Track unavailable'));
      request.onload = () => {
        if ((request.status !== 200 && request.status !== 0) || !request.response?.byteLength) {
          reject(new Error('Track unavailable'));
          return;
        }
        try { ctx.decodeAudioData(request.response, resolve, reject); }
        catch (e) { reject(e); }
      };
      request.send();
    });
  },
  loading(active) {
    if (!active) {
      document.getElementById('mh-loading')?.remove();
      return;
    }
    const notice = document.createElement('div');
    notice.id = 'mh-loading';
    notice.setAttribute('role','status');
    notice.textContent = pick('곡 불러오는 중…','Loading track…','読み込み中…');
    stage.appendChild(notice);
  },
  loadFailed(reason) {
    const notice = document.createElement('button');
    notice.id = 'mh-resume';
    notice.dataset.warning = reason || 'decode';
    notice.textContent = reason === 'unsupported'
      ? pick('오디오를 지원하지 않는 환경입니다', 'Web Audio unavailable', '音声再生に非対応です')
      : pick('곡을 열 수 없습니다. 돌아가기','Song unavailable. Go back','曲を開けません。戻る');
    notice.onclick = () => notice.remove();
    stage.appendChild(notice);
  },
};
window.madhandDevice = host;
