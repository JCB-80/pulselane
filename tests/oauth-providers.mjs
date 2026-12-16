// No network. Sign an in-memory ID token and exercise each provider's full
// redirect, token exchange and profile path with fixed upstream responses.
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { SocialOAuth } from '../server/social-oauth.mjs';
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'test',alg:'RS256'};
const enc=data=>Buffer.from(JSON.stringify(data)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const clients={
  GOOGLE:['accounts.google.com','oauth2.googleapis.com','www.googleapis.com','https://accounts.google.com'],
  APPLE:['appleid.apple.com','appleid.apple.com','appleid.apple.com','https://appleid.apple.com'],
  TELEGRAM:['oauth.telegram.org','oauth.telegram.org','oauth.telegram.org','https://oauth.telegram.org'],
  LINE:['access.line.me','api.line.me','api.line.me'],
  KAKAO:['kauth.kakao.com','kauth.kakao.com','kapi.kakao.com'],
  DISCORD:['discord.com','discord.com','discord.com']
};
const original=global.fetch;
async function trial(provider,damage='') {
  const [authorization,tokenHost,dataHost,issuer]=clients[provider];
  const oauth=new SocialOAuth({env:{['MADHAND_'+provider+'_ID']:'client',['MADHAND_'+provider+'_SECRET']:'test-only'}});
  const {start,proof}=oauth.begin({provider,platform:'web'});
  let cookie;
  const auth=new URL(oauth.open(start,{setHeader:(_,v)=>{cookie=v.split(';')[0];}}));
  const q=auth.searchParams;
  assert.equal(auth.hostname,authorization);
  assert.ok(!auth.href.includes(proof) && !auth.href.includes('test-only'));
  assert.equal(q.get('client_id'),'client');
  assert.equal(q.get('redirect_uri'),'https://programs.hamankorea.me/pulselane/api/league/auth/callback/'+provider.toLowerCase());
  const params=new URLSearchParams({state:q.get('state'),code:'one-time'});
  global.fetch=async (url,options)=>{
    assert.equal(options.redirect,'error');
    const host=new URL(url).hostname;
    if(options.method==='POST') {
      assert.equal(host,tokenHost);
      const b=options.body;
      assert.equal(b.get('redirect_uri'),q.get('redirect_uri'));
      assert.equal(b.get('code'),'one-time');
      if(q.has('code_challenge')) assert.equal(createHash('sha256').update(b.get('code_verifier')).digest('base64url'),q.get('code_challenge'));
      if(!issuer) return Response.json({access_token:'sample'});
      const claims={iss:issuer,sub:'subject',aud:'client',exp:now+120,iat:now,nonce:q.get('nonce')};
      if(damage==='expired')claims.exp=now-1;
      if(damage==='nonce')claims.nonce='old';
      if(damage==='audience')claims.aud='foreign';
      if(damage==='issuer')claims.iss='untrusted';
      let data=enc({kid:'test',alg:damage==='alg'?'none':'RS256'})+'.'+enc(claims);
      const signature=sign('sha256',Buffer.from(data),privateKey).toString('base64url');
      if(damage==='tamper')data=data.split('.')[0]+'.'+enc({...claims,sub:'changed'});
      return Response.json({id_token:data+'.'+signature});
    }
    assert.equal(host,dataHost);
    if(issuer) return Response.json({keys:[jwk]});
    assert.equal(options.headers.Authorization,'Bearer sample');
    return Response.json(provider==='LINE'?{userId:'U1'}:{id:provider==='KAKAO'?1000:'212345677777777777'});
  };
  await assert.rejects(oauth.callback('NOT-'+provider,params,cookie));
  const location=new URL(await oauth.callback(provider,params,cookie));
  assert.equal(location.origin,'https://programs.hamankorea.me');
  assert.equal(location.search,'');
  const ticket=location.hash.slice('#madhand-login='.length);
  if(damage) assert.equal(ticket,'error');
  else {
    const result=oauth.finish(proof,ticket);
    assert.equal(result.provider,provider);
    assert.match(result.subject,/^[a-f0-9]{64}$/);
  }
}
try {
  for(const provider of Object.keys(clients))await trial(provider);
  for(const damage of ['expired','nonce','issuer','audience','alg','tamper'])await trial('GOOGLE',damage);
  console.log('All six simulated provider exchanges and signed token rejection cases passed');
} finally { global.fetch=original; }
