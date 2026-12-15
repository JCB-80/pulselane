import type { EventBus } from '../core/EventBus';
import type { TrackSpec } from '../config/gameConfig';

export interface MobileHost {
  bind(bus:EventBus, current:()=>TrackSpec|undefined, pause:()=>boolean, resume:()=>void, ready:()=>Promise<boolean>):void;
  readAudio(ctx:AudioContext, url:string):Promise<AudioBuffer>;
  league?<T>(payload:Record<string,unknown>,token?:string):Promise<T>;
  loading(active:boolean, track?:TrackSpec):void;
  loadFailed(reason?:'unsupported'):void;
}

declare global {
  interface Window { madhandDevice?:MobileHost; }
}
