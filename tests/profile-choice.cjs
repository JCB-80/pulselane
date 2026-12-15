// An Android chooser may return after the profile sheet was closed.
const assert = require('node:assert/strict');
const {SocialAuthAdapter} = require('../src/services/SocialAuthAdapter.ts');

async function run() {
  let saved;
  global.localStorage = {getItem:()=>saved,setItem:(_,v)=>{saved=v;}};
  const events = new EventTarget();
  global.window = Object.assign(events, {AndroidAuth:{signIn:()=>true},setTimeout,clearTimeout});
  const reply = provider => events.dispatchEvent(new CustomEvent('pulse-auth-result',{
    detail:{ok:true,provider,nickname:'Player',userId:'local-test-id'}
  }));

  const auth = new SocialAuthAdapter();
  const guest = auth.continueAsGuest();
  const before = saved;
  let current = true;
  const stale = auth.signInWithProvider('GOOGLE',()=>current);
  current = false;
  reply('GOOGLE');
  assert.equal(await stale,null);
  assert.equal(saved,before);
  assert.deepEqual(new SocialAuthAdapter().getProfile(),guest);

  const active = auth.signInWithProvider('KAKAO',()=>true);
  reply('GOOGLE');
  reply('KAKAO');
  assert.equal((await active).provider,'KAKAO');
  assert.equal(new SocialAuthAdapter().getProfile().provider,'KAKAO');
  console.log('Closed profile, unrelated reply and selected profile persistence passed');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
