import type { TrackSpec } from '../config/gameConfig';
import { pick } from '../i18n/i18n';
import { wordmark } from './ConsoleControls';

type TrackLabel = Pick<TrackSpec, 'stageNo' | 'bpm' | 'title'>;

// One overlay for the entire request. No simulated progress or minimum display time.
export function setTrackLoading(stage: HTMLElement, active: boolean, track?: TrackLabel): void {
  const current = document.getElementById('mh-loading');
  if (!active) {
    current?.remove();
    return;
  }
  if (current) return;
  const notice = document.createElement('div');
  notice.id = 'mh-loading';
  notice.className = 'mh-soundcheck';
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-live', 'polite');
  notice.setAttribute('aria-atomic', 'true');
  const title = (track?.title || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const info = track ? `ST.${String(track.stageNo).padStart(2, '0')} · ${track.bpm} BPM` : '';
  notice.innerHTML = `<div class="mh-loader-mark" aria-hidden="true">${wordmark()}</div>
    <div class="mh-loader-bars" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="mh-loader-title">${title}</div>
    <div class="mh-loader-info">${info}</div>
    <div class="mh-loader-status">${pick('곡 불러오는 중…','Loading track…','曲を読み込み中…')}</div>`;
  stage.appendChild(notice);
}
