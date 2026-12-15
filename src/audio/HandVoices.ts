import type { HandCall } from '../gameplay/PerfectStreak.ts';

// Keep the announcer on the existing master bus. The brief gain envelope is
// on the music branch alone, independent of the note punch and miss filter.
export class HandVoices {
  private clips=new Map<HandCall,AudioBuffer>();
  private loading=new Set<HandCall>();
  private source?:AudioBufferSourceNode;
  readonly backing:GainNode;
  private readonly volume:GainNode;
  private readonly ctx:AudioContext;

  constructor(ctx:AudioContext,master:GainNode){
    this.ctx=ctx;
    this.backing=ctx.createGain();this.backing.connect(master);
    this.volume=ctx.createGain();this.volume.connect(master);
  }

  prepare(){
    for(const key of ['crazy','god'] as const){
      if(this.clips.has(key)||this.loading.has(key))continue;
      this.loading.add(key);
      // Same-origin XHR works in the packaged madhand://app WKWebView too.
      const request=new XMLHttpRequest();
      const release=()=>this.loading.delete(key);
      request.onerror=request.ontimeout=request.onabort=release;
      request.onload=()=>{
        if((request.status!==0&&request.status!==200)||!request.response?.byteLength){release();return;}
        try{
          this.ctx.decodeAudioData(request.response,buffer=>{
            this.clips.set(key,buffer);release();
          },release);
        }catch{release();}
      };
      try{
        request.open('GET','./sfx/'+key+'-hand.mp3',true);
        request.responseType='arraybuffer';request.timeout=6000;request.send();
      }catch{release();}
    }
  }

  play(key:HandCall){
    const clip=this.clips.get(key);
    if(!clip||this.ctx.state!=='running')return;
    this.stop();
    const src=this.ctx.createBufferSource(),now=this.ctx.currentTime,level=this.backing.gain;
    src.buffer=clip;src.connect(this.volume);
    this.volume.gain.setValueAtTime(key==='crazy' ? .48 : .68,now);
    level.setValueAtTime(1,now);level.linearRampToValueAtTime(.74,now+.047);
    level.setTargetAtTime(1,now+Math.max(.1,clip.duration-.25),.066);
    src.onended=()=>{src.disconnect();if(this.source===src)this.source=undefined};
    this.source=src;
    src.start(now+.018);
  }

  stop(){
    if(this.source){
      this.source.onended=null;
      this.source.stop();this.source.disconnect();this.source=undefined;
    }
    const now=this.ctx.currentTime;
    this.backing.gain.cancelScheduledValues(now);
    this.backing.gain.setValueAtTime(1,now);
  }
}
