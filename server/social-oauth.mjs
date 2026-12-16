import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';
import { check, hash } from './score-check.mjs';
import { providers } from '../src/services/IdentityRules.ts';

const origin='https://programs.hamankorea.me/pulselane/';
const config={
  APPLE:{auth:'https://appleid.apple.com/auth/authorize',token:'https://appleid.apple.com/auth/token',
    issuer:'https://appleid.apple.com',keys:'https://appleid.apple.com/auth/keys',nonce:true},
  GOOGLE:{auth:'https://accounts.google.com/o/oauth2/v2/auth',token:'https://oauth2.googleapis.com/token',
    scope:'openid',issuer:'https://accounts.google.com',keys:'https://www.googleapis.com/oauth2/v3/certs',pkce:true,nonce:true},
  KAKAO:{auth:'https://kauth.kakao.com/oauth/authorize',token:'https://kauth.kakao.com/oauth/token',
    info:'https://kapi.kakao.com/v2/user/me',key:'id'},
  LINE:{auth:'https://access.line.me/oauth2/v2.1/authorize',token:'https://api.line.me/oauth2/v2.1/token',
    scope:'profile',info:'https://api.line.me/v2/profile',key:'userId',pkce:true},
  TELEGRAM:{auth:'https://oauth.telegram.org/auth',token:'https://oauth.telegram.org/token',
    scope:'openid',issuer:'https://oauth.telegram.org',keys:'https://oauth.telegram.org/.well-known/jwks.json',pkce:true},
  DISCORD:{auth:'https://discord.com/oauth2/authorize',token:'https://discord.com/api/oauth2/token',
    scope:'identify',info:'https://discord.com/api/v10/users/@me',key:'id'},
};

const random=()=>randomBytes(32).toString('hex');
const callback=p=>origin+'api/league/auth/callback/'+p.toLowerCase();
const decode=s=>JSON.parse(Buffer.from(s,'base64url').toString());
async function json(url,options={}) {
  const res=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(7000)});
  check(res.ok,'provider_error');
  return res.json();
}

// Never accept a key URL or signing algorithm chosen by an ID token.
export function verifiedSubject(jwt,keys,provider,client,nonce) {
  const spec=config[provider];
  const parts=jwt.split('.');
  check(parts.length===3);
  const [h,p,s]=parts;
  const {kid,alg}=decode(h);
  check(typeof kid==='string' && kid && (alg==='RS256' ||
    (provider==='TELEGRAM' && (alg==='ES256' || alg==='EdDSA'))));
  const key=keys.find(k=>k.kid===kid && (!k.use || k.use==='sig') && (!k.alg || k.alg===alg));
  check(key && (alg==='RS256'?key.kty==='RSA':alg==='ES256'?key.crv==='P-256':key.crv==='Ed25519'));
  const publicKey=createPublicKey({key,format:'jwk'});
  check(verify(alg==='EdDSA'?null:'sha256',Buffer.from(h+'.'+p),
    {key:publicKey,dsaEncoding:'ieee-p1363'},Buffer.from(s,'base64url')));
  const claims=decode(p);
  const now=Date.now()/1000;
  check(claims.iss===spec.issuer || (provider==='GOOGLE' && claims.iss==='accounts.google.com'));
  check(claims.aud===client || (provider==='TELEGRAM' && Number.isSafeInteger(claims.aud) && String(claims.aud)===client));
  check(!claims.azp || claims.azp===client);
  check(Number.isFinite(claims.exp) && claims.exp>now && Number.isFinite(claims.iat) &&
    claims.iat<=now+60 && claims.iat>now-600 && (claims.nbf===undefined || claims.nbf<=now));
  if (spec.nonce) check(nonce && claims.nonce===nonce);
  check(typeof claims.sub==='string' || (provider==='TELEGRAM' && Number.isSafeInteger(claims.sub)));
  return String(claims.sub);
}

async function exchange({code,provider,client,secret,verifier,nonce}) {
  const spec=config[provider];
  const body=new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:callback(provider)});
  const headers={'Content-Type':'application/x-www-form-urlencoded'};
  if(provider==='TELEGRAM') headers.Authorization='Basic '+Buffer.from(client+':'+secret).toString('base64');
  else {body.set('client_id',client);body.set('client_secret',secret);}
  if(spec.pkce) body.set('code_verifier',verifier);
  const result=await json(spec.token,{method:'POST',headers,body});
  if(spec.keys) {
    check(typeof result.id_token==='string');
    return verifiedSubject(result.id_token,(await json(spec.keys)).keys,provider,client,nonce);
  }
  check(typeof result.access_token==='string' && result.access_token);
  const info=await json(spec.info,{headers:{Authorization:'Bearer '+result.access_token}});
  const sub=info[spec.key];
  check(typeof sub==='string' || Number.isSafeInteger(sub));
  return String(sub);
}

// A browser receives a single-use ticket, never the game session. Only the
// initiating app holds the independent proof needed to exchange that ticket.
export class SocialOAuth {
  constructor({env=process.env,exchange:redeem=exchange}={}) {
    this.env=env;
    this.redeem=redeem;
    this.pending=new Map();
  }
  begin({provider,platform}) {
    check(providers.includes(provider) && ['web','mobile'].includes(platform));
    const client=this.env['MADHAND_'+provider+'_ID'];
    const secret=this.env['MADHAND_'+provider+'_SECRET'];
    check(client && secret,'provider_not_configured');
    for(const [id,x] of this.pending) if(x.expiry<=Date.now()) this.pending.delete(id);
    check(this.pending.size<2000,'rate_limit');
    const start=random(),proof=random();
    this.pending.set(start,{phase:'start',provider,client,secret,proof:hash(proof),platform,expiry:Date.now()+300000});
    return {start,proof};
  }
  get(id,phase) {
    const x=this.pending.get(id);
    check(x?.phase===phase && x.expiry>Date.now(),'login_expired');
    return x;
  }
  open(start,res) {
    const flow=this.get(start,'start');
    this.pending.delete(start);
    const state=random(),nonce=random(),verifier=random(),cookie=random();
    const {provider,client}=flow;
    const spec=config[provider];
    const url=new URL(spec.auth);
    url.search=new URLSearchParams({response_type:'code',client_id:client,redirect_uri:callback(provider),state});
    if(spec.scope) url.searchParams.set('scope',spec.scope);
    if(spec.nonce) url.searchParams.set('nonce',nonce);
    if(spec.pkce) {
      url.searchParams.set('code_challenge_method','S256');
      url.searchParams.set('code_challenge',createHash('sha256').update(verifier).digest('base64url'));
    }
    this.pending.set(state,{...flow,phase:'callback',verifier,nonce,cookie});
    res.setHeader('Set-Cookie','__Host-madhand='+cookie+'; Secure; HttpOnly; Path=/; Max-Age=300; SameSite=Lax');
    return url.href;
  }
  async callback(provider,params,cookies) {
    const state=params.get('state');
    const flow=this.get(state,'callback');
    check(flow.provider===provider && cookies.split(/; */).includes('__Host-madhand='+flow.cookie));
    this.pending.delete(state);
    const code=params.get('code');
    let ticket='cancel';
    if(code && !params.has('error')) {
      try {
        const sub=await this.redeem({...flow,code});
        check(typeof sub==='string' && sub.length>0 && sub.length<=512 && flow.expiry>Date.now());
        ticket=random();
        this.pending.set(ticket,{phase:'ticket',proof:flow.proof,provider,
          subject:hash(provider+':'+sub),expiry:Date.now()+60000});
      } catch { ticket='error'; }
    }
    return (flow.platform==='mobile'?'com.haman.neonbounce.login://callback/':origin+'#madhand-login=')+ticket;
  }
  finish(proof,ticket) {
    const x=this.get(ticket,'ticket');
    check(proof && x.proof===hash(proof),'unauthorized');
    this.pending.delete(ticket);
    return x;
  }
  async browser(req,res) {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    try {
      const {pathname,searchParams}=new URL(req.url,'https://localhost');
      const start=/^\/api\/league\/auth\/open\/([a-f0-9]{64})$/.exec(pathname);
      const cb=/^\/api\/league\/auth\/callback\/([a-z]+)$/.exec(pathname);
      check(req.method==='GET' && (start||cb));
      const location=start?this.open(start[1],res):await this.callback(cb[1].toUpperCase(),searchParams,req.headers.cookie||'');
      res.writeHead(302,{Location:location});
      res.end();
    } catch {
      res.writeHead(400,{'Content-Type':'text/plain; charset=utf-8'});
      res.end('MADHAND · 게임으로 돌아가 다시 로그인해 주세요. Please return to the game and try again.');
    }
  }
}
