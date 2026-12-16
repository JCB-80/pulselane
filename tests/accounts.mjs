import {legacyPlayer} from './identity-fixture.cjs';
import assert from 'node:assert/strict';
import { League } from '../server/league.mjs';
import { leagueServer } from '../server/pulselane-rank-server.mjs';

const db=new League(':memory:');
const session=legacyPlayer(db,'Old');
const server=leagueServer(db,{env:{MADHAND_GOOGLE_ID:'test-client',MADHAND_GOOGLE_SECRET:'offline'},
  // The only simulated system is the upstream identity provider.
  exchange:async ({code})=>code==='valid'?'123456':code==='second'?'456789':null});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const root='http://127.0.0.1:'+server.address().port+'/api/league';
async function post(action,token,params={}) {
  const r=await fetch(root,{method:'POST',headers:{'Content-Type':'application/json',
    ...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({action,...params})});
  return r.json();
}
const open=(url,cookie='')=>fetch(url,{headers:{cookie},redirect:'manual'});
async function authorize(code='valid') {
  const begin=await post('auth.begin',null,{provider:'GOOGLE',platform:'mobile'});
  assert.ok(begin.ok,JSON.stringify(begin));
  const path=root+'/auth/open/'+begin.start;
  const redirected=await open(path);
  const auth=new URL(redirected.headers.get('location'));
  assert.equal(auth.hostname,'accounts.google.com');
  assert.equal(auth.searchParams.get('code_challenge_method'),'S256');
  assert.equal((await open(path)).status,400);
  const callback=root+'/auth/callback/google?code='+code+'&state='+auth.searchParams.get('state');
  assert.equal((await open(callback)).status,400);
  const cookie=redirected.headers.get('set-cookie').split(';')[0];
  const result=await open(callback,cookie);
  assert.equal((await open(callback,cookie)).status,400);
  const location=new URL(result.headers.get('location'));
  assert.equal(location.protocol,'com.haman.neonbounce.login:');
  const ticket=location.pathname.slice(1);
  const finish=proof=>post('auth.finish',proof,{ticket});
  assert.ok(!(await finish('a'.repeat(64))).ok);
  const login=await finish(begin.proof);
  assert.ok(!(await finish(begin.proof)).ok);
  return login;
}
try {
  for(const provider of ['GUEST','KAKAO','__proto__']) {
    assert.ok(!(await post('auth.begin',null,{provider,platform:'web'})).ok);
  }
  const first=await authorize();
  assert.ok(first.ok);
  assert.equal(first.nickname,'');
  assert.equal((await post('status',first.token)).error,'nickname_required');
  assert.equal((await post('start',first.token,{stage:1})).error,'nickname_required');
  for(const name of [' ','<test>','GUEST-1234','🎲','a'.repeat(17)]) {
    assert.equal((await post('auth.nickname',first.token,{name})).error,'invalid_nickname');
  }
  const named=await post('auth.nickname',first.token,{name:'  한  박자 ',legacy:session.token});
  assert.equal(named.nickname,'한 박자');
  assert.equal(named.userId,session.id);
  assert.equal((await post('status',first.token)).id,session.id);
  assert.equal((await post('status',first.token,{name:'hijack'})).error,'server_owned');
  assert.ok(!(await post('status',session.token)).ok);
  const next=await authorize();
  assert.equal(next.userId,named.userId);
  assert.equal(next.nickname,'한 박자');
  assert.equal((await post('auth.restore',first.token)).error,'unauthorized');
  assert.equal((await post('auth.nickname',next.token,{name:'리듬'})).nickname,'리듬');
  const other=await authorize('second');
  assert.notEqual((await post('auth.nickname',other.token,{name:'리듬',legacy:session.token})).userId,named.userId);
  assert.equal((await post('auth.restore',next.token)).nickname,'리듬');
  assert.ok((await post('auth.logout',next.token)).ok);
  assert.equal((await post('status',next.token)).error,'unauthorized');
  assert.ok(!(await authorize('invalid')).ok);
  console.log('OAuth redirect binding, replay protection, verified nickname, migration, rotation and logout passed');
} finally {server.close();db.close();}
