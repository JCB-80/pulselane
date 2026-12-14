import type { GameModeId, TrackSpec } from '../config/gameConfig';
import type { Payment, PayoutReason } from '../gameplay/LeagueRules';

export interface Standing { rank:number; tier:number; coins:number; rating:number }
export interface ServerRankSnapshot extends Standing {
  discount:number;
  id:string; highest:number; total:number; season:number; locked:boolean; end:number; lastRank:number;
  top:Array<{name:string;tier:number;highest:number;rating:number;me:boolean}>;
  picks:number[]; clears:Record<number,number>; mail:Array<{week:number;tier:number;tickets:number}>;
  tickets:number; unlocks:string[]; seasonClears:number; vip:boolean; pass:boolean; practice:boolean; adLeft:number; vipLeft:number;
}
export interface ReviveQuote extends Standing {
  turn:number; discount:number;
  options: Record<Payment, Standing & {cost:number;saved:number;allowed:boolean}>;
}
export interface Receipt extends Standing {
  earned:number; reason:PayoutReason; precision:number; count:number; featured:boolean; highest:number;
}
export interface PracticeLoop { start:number; end:number; rate:number }
type Body = Record<string,unknown>;

async function post<T>(body:Body, token?:string):Promise<T> {
  if (window.madhandDevice?.league) return window.madhandDevice.league<T>(body,token);
  const abort=new AbortController();
  const timeout=window.setTimeout(()=>abort.abort(),2400);
  try {
    const url=location.hostname==='appassets.androidplatform.net'
      ?'https://programs.hamankorea.me/pulselane/api/league':'/api/league';
    const response=await fetch(url,{method:'POST',cache:'no-store',signal:abort.signal,
      headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
    const result=await response.json();
    if(!response.ok || !result.ok) throw new Error(result.error||'unavailable');
    return result as T;
  } finally { window.clearTimeout(timeout); }
}
export class RankedRun {
  readonly events: [number,number][]=[];
  readonly run:string;
  private readonly token:string;
  constructor(run:string, token:string) { this.run=run; this.token=token; }
  quote(turn:number) {
    return post<ReviveQuote>({action:'quote',run:this.run,turn,events:this.events},this.token);
  }
  async revive(turn:number, method:Payment, quotedCost:number) {
    const body={action:'revive',run:this.run,turn,method,quotedCost,events:this.events};
    // A lost response may follow a committed debit. A retry has exactly the same transaction key.
    try { return await post<Standing>(body,this.token); }
    catch { return await post<Standing>(body,this.token); }
  }
  async finish():Promise<Receipt|null> {
    const body={action:'finish',run:this.run,events:this.events};
    try { return await post<Receipt>(body,this.token); }
    catch {
      try { return await post<Receipt>(body,this.token); }
      catch { return null; }
    }
  }
}

export class ServerRankClient {
  private snapshot:ServerRankSnapshot|null=null;
  private identity='';
  private token='';
  private pending?:Promise<ServerRankSnapshot|null>;
  private generation=0;
  getCached() { return this.snapshot; }

  async fetchRank(_track:string, userId:string, nickname:string) {
    if(location.protocol==='file:' || document.documentElement.dataset.edition ||
       new URLSearchParams(location.search).get('autoplay')==='1') return null;
    if (this.identity===userId && this.pending) return this.pending;
    if (this.identity!==userId) { this.snapshot=null; this.token=''; this.identity=userId; }
    const generation=++this.generation;
    this.pending=(async()=>{
      try {
        const key='pulse.league.1.'+userId;
        let token=localStorage.getItem(key);
        if(!token) {
          const joined=await post<{token:string}>({action:'join',name:nickname});
          if(!/^[a-f0-9]{64}$/.test(joined.token)) return null;
          token=joined.token;
          localStorage.setItem(key,token);
        }
        const status=await post<ServerRankSnapshot>({action:'status',name:nickname},token);
        if (generation!==this.generation) return null;
        this.token=token;
        this.snapshot=status;
        return status;
      } catch {
        if(generation===this.generation) this.snapshot=null;
        return null;
      }
    })();
    try { return await this.pending; }
    finally { if(generation===this.generation) this.pending=undefined; }
  }
  async begin(track:TrackSpec,mode:GameModeId,notes:number,userId:string) {
    if (this.pending) await this.pending;
    if (userId!==this.identity || !this.snapshot || this.snapshot.locked ||
      this.snapshot.highest+1<track.stageNo || !['STAGE_TOUR','HARDCORE'].includes(mode)) return null;
    const token=this.token;
    try {
      const result=await post<{run:string}>({action:'start',stage:track.stageNo,track:track.id,notes,mode},token);
      return new RankedRun(result.run,token);
    } catch { return null; }
  }
  async redeem(item:string) {
    if (!this.snapshot) return false;
    const old=this.snapshot;
    try {
      const result=await post<{tickets:number;unlocks:string[]}>({action:'redeem',item},this.token);
      if (old!==this.snapshot) return false;
      old.tickets=result.tickets;old.unlocks=result.unlocks;
      return true;
    } catch { return false; }
  }
}
