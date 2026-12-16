import { post, webEndpoint } from './ServerRankClient.ts';
import { normalizeNickname, providers, type SocialProvider } from './IdentityRules.ts';
export type { SocialProvider } from './IdentityRules.ts';

export interface UserProfile {
  provider: SocialProvider;
  nickname: string;
  userId: string;
}

declare global {
  interface Window {
    AndroidAuth?: { ready?():void; appSettings?():void; lowMemory?():boolean; openLogin(start:string):void; takeTicket():string; region():string };
    madhandRegion?:string;
  }
}

const sessionKey='madhand.session.v2';
const pendingKey='madhand.signin.v2';
const hex=/^[a-f0-9]{64}$/;

export function deviceRegion():string {
  const native=window.AndroidAuth?.region?.() || window.madhandRegion;
  if(native && /^[a-z]{2}$/i.test(native)) return native.toUpperCase();
  const tag=navigator.language || navigator.languages?.[0] || '';
  return tag.match(/[-_]([a-z]{2})(?:$|-u-)/i)?.[1].toUpperCase() ||
    ({ko:'KR',ja:'JP',th:'TH'} as Record<string,string>)[tag] || '';
}

// The v1 profile is not an authentication credential. Migration is optional,
// only on first naming, and requires a still-unclaimed legacy server token.
function legacyToken() {
  try {
    if(localStorage.getItem('madhand.save.owner')) return;
    const {userId}=JSON.parse(localStorage.getItem('neon_bounce_profile_v1')||'{}');
    if(typeof userId!=='string' || !userId) return;
    const token=localStorage.getItem('pulse.league.1.'+userId);
    if(token && hex.test(token)) return token;
  } catch { return; }
}

export class SocialAuthAdapter {
  private profile?:UserProfile;
  private token='';
  private generation=0;

  hasCompletedLogin() { return !!(this.token && this.profile?.userId && this.profile.nickname); }
  needsNickname() { return !!this.token && !!this.profile && !this.profile.nickname; }
  getProfile() {
    if(!this.profile) throw new Error('unauthorized');
    return this.profile;
  }
  sessionFor(id:string) {
    return this.hasCompletedLogin() && this.profile?.userId===id ? this.token : undefined;
  }
  private ensureCurrent(id:number) {
    if(id!==this.generation) throw new Error('cancelled');
  }
  private accept(result:UserProfile,token:string,id:number) {
    this.ensureCurrent(id);
    const {userId,provider,nickname}=result;
    if(!hex.test(token) || !providers.includes(provider) || typeof userId!=='string' ||
      typeof nickname!=='string' || !!userId!==!!nickname || normalizeNickname(nickname)!==nickname) {
      throw new Error('unauthorized');
    }
    localStorage.setItem(sessionKey,token);
    this.profile={userId,provider,nickname};
    this.token=token;
  }
  private get pending() {return window.AndroidAuth?localStorage:sessionStorage;}
  cancel() {
    this.generation++;
    try {this.pending.removeItem(pendingKey);} catch { /* No persistent request. */ }
  }
  private async exchange(ticket:string,proof:string,id:number) {
    this.ensureCurrent(id);
    if(ticket==='cancel') throw new Error('cancelled');
    if(!hex.test(ticket) || !hex.test(proof)) throw new Error('login_expired');
    const result=await post<UserProfile & {token:string}>({action:'auth.finish',ticket},proof);
    this.accept(result,result.token,id);
  }
  async restore() {
    const id=++this.generation;
    this.token='';
    this.profile=undefined;
    const ticket=window.AndroidAuth?.takeTicket?.() || /^#madhand-login=([a-z0-9]+)$/.exec(location.hash)?.[1];
    if(ticket) {
      if(location.hash) history.replaceState(null,'',location.pathname+location.search);
      const pending=JSON.parse(this.pending.getItem(pendingKey)||'{}');
      this.pending.removeItem(pendingKey);
      if(pending.until>Date.now()) return this.exchange(ticket,pending.proof,id);
    }
    const token=localStorage.getItem(sessionKey);
    if(!token || !hex.test(token)) return;
    try {
      const result=await post<UserProfile>({action:'auth.restore'},token);
      this.ensureCurrent(id);
      if(localStorage.getItem(sessionKey)!==token) throw new Error('cancelled');
      this.accept(result,token,id);
    } catch(error) {
      if(id===this.generation && (error as Error).message==='unauthorized' &&
         localStorage.getItem(sessionKey)===token) localStorage.removeItem(sessionKey);
      throw error;
    }
  }

  async signInWithProvider(provider:SocialProvider) {
    const id=++this.generation;
    const android=window.AndroidAuth;
    const native=!!(android || window.madhandDevice?.league);
    const {start,proof}=await post<{start:string;proof:string}>({
      action:'auth.begin',provider,platform:native?'mobile':'web'
    });
    this.ensureCurrent(id);
    if(!hex.test(start) || !hex.test(proof)) throw new Error('unavailable');
    if(!android && native) {
      const {ticket}=await post<{ticket:string}>({action:'auth.browser',start});
      return this.exchange(ticket,proof,id);
    }
    const until=Date.now()+300000;
    this.pending.setItem(pendingKey,JSON.stringify({proof,until}));
    if(!android) {
      location.assign(webEndpoint()+'/auth/open/'+start);
      return;
    }
    android.openLogin(start);
    try {
      while(Date.now()<until) {
        this.ensureCurrent(id);
        const ticket=android.takeTicket();
        if(ticket) return await this.exchange(ticket,proof,id);
        await new Promise(resolve=>window.setTimeout(resolve,350));
      }
      throw new Error('login_expired');
    } finally {
      if(id===this.generation) this.pending.removeItem(pendingKey);
    }
  }
  async updateNickname(raw:string) {
    const name=normalizeNickname(raw);
    if(!name) throw new Error('invalid_nickname');
    const id=++this.generation;
    const token=this.token;
    if(!token) throw new Error('unauthorized');
    const result=await post<UserProfile>({action:'auth.nickname',name,
      ...(this.needsNickname()?{legacy:legacyToken()}:{})},token);
    this.accept(result,token,id);
  }
  async verifyPlay() {
    if(!this.hasCompletedLogin()) return false;
    const id=this.generation;
    const token=this.token;
    try {
      const result=await post<UserProfile>({action:'auth.restore'},token);
      if(id!==this.generation) return false;
      if(result.userId!==this.profile?.userId || !result.nickname || localStorage.getItem(sessionKey)!==token)
        throw new Error('unauthorized');
      this.accept(result,token,id);
      return true;
    } catch {
      if(id===this.generation) {this.token='';this.profile=undefined;}
      return false;
    }
  }
  async logout() {
    const token=this.token;
    this.cancel();
    this.profile=undefined;
    this.token='';
    try {if(localStorage.getItem(sessionKey)===token) localStorage.removeItem(sessionKey);}
    catch { /* Continue server revocation even if local storage is unavailable. */ }
    if(token) await post({action:'auth.logout'},token).catch(()=>{});
  }
}
