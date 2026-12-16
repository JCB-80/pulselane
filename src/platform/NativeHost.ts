import { setTrackLoading } from '../ui/TrackLoading';
import { createResumeGate } from './resume';
import type { MobileHost } from '../platform/MobileHost';
import { pick } from '../i18n/i18n';
import { mobileFrame } from '../platform/mobileFrame';

export function installHost(league?:MobileHost["league"]) {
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
  root.dataset.nativeHost = String(location.protocol === 'madhand:' || !!window.AndroidAuth);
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
    root.dataset.compact = String(frame.scale < 1);
    root.style.setProperty('--mh-touch', Math.ceil(44/frame.scale)+'px');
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
    bind(bus,current,pause,resume,ready) {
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
        text('mh-streak',pick('콤보 ','Combo ','コンボ ')+combo);
      });
      const button = document.createElement('button');
      button.id = 'mh-resume';
      let inactive = false;
      let pageHidden = false;
      const blocked = () => inactive || pageHidden || document.hidden;
      const gate = createResumeGate({pause, ready, resume, blocked, paint(state) {
        if (state === 'idle') { button.remove(); return; }
        button.disabled = state === 'pending';
        button.textContent = state === 'pending' ? pick('소리 연결 중…','Connecting audio…','音声を接続中…')
          : state === 'retry' ? pick('소리 다시 연결','Retry audio','音声を再接続')
          : pick('이어서 연주','Resume','演奏を再開');
        // Keep the CSS play/ellipsis glyph out of the VoiceOver name.
        button.setAttribute('aria-label', button.textContent);
        if (!button.isConnected) stage.appendChild(button);
      }});
      button.onclick = () => { void gate.attempt(); };
      window.addEventListener('madhand-suspend', gate.stop);
      window.addEventListener('madhand-inactive', () => { inactive = true; gate.stop(); });
      window.addEventListener('madhand-active', () => { inactive = false; });
      window.addEventListener('pagehide', () => { pageHidden = true; gate.stop(); });
      window.addEventListener('pageshow', () => { pageHidden = false; });
      document.addEventListener('visibilitychange', () => { if (document.hidden) gate.stop(); });
      // Audio decoding and rank requests may finish after UIKit suspended the scene.
      bus.on('state:changed', ({to}) => {
        if (to !== 'PLAYING' && to !== 'FEVER') gate.reset();
        else if (blocked()) gate.stop();
      });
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
          if ((request.status !== 200 && request.status !== 0) || !request.response?.byteLength || request.response.byteLength>24*1024*1024) {
            reject(new Error('Track unavailable'));
            return;
          }
          try { ctx.decodeAudioData(request.response, resolve, reject); }
          catch (e) { reject(e); }
        };
        request.send();
      });
    },
    loading(active, track) {
      if (active) document.getElementById('mh-load-error')?.remove();
      setTrackLoading(stage, active, track);
    },
    loadFailed(reason) {
      document.getElementById('mh-loading')?.remove();
      document.getElementById('mh-load-error')?.remove();
      const notice = document.createElement('button');
      notice.id = 'mh-load-error';
      notice.dataset.warning = reason || 'decode';
      notice.textContent = reason === 'unsupported'
        ? pick('오디오를 지원하지 않는 환경입니다', 'Web Audio unavailable', '音声再生に非対応です')
        : pick('곡을 열 수 없습니다. 돌아가기','Song unavailable. Go back','曲を開けません。戻る');
      notice.setAttribute('aria-label', notice.textContent);
      notice.onclick = () => notice.remove();
      stage.appendChild(notice);
    },
  };
  window.madhandDevice = host;
}
