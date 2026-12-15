// No native session or browser needed. Model late and failed Web Audio unlocks.
const assert = require('node:assert/strict');
const {createResumeGate} = require('../Scripts/resume.ts');

async function verify(){
  let stopped=false, starts=0, blocked=false, view, unlock, fails=false;
  const gate=createResumeGate({
    pause:()=>{ if(stopped)return false; stopped=true;return true; },
    ready:()=>new Promise(resolve=>{unlock=resolve}),
    resume:()=>{ if(fails)throw Error('audio start failed'); starts++;stopped=false; },
    blocked:()=>blocked, paint:state=>{view=state}
  },30);
  gate.stop();gate.stop();
  assert.equal(view,'paused');
  const first=gate.attempt();
  const original=unlock;
  await gate.attempt();
  assert.equal(unlock,original,'ignore rapid taps');
  original(false);await first;
  assert.equal(view,'retry');assert.equal(starts,0);

  const late=gate.attempt();
  gate.stop();unlock(true);await late;
  assert.equal(view,'paused');assert.equal(starts,0);
  blocked=true;await gate.attempt();
  assert.equal(view,'paused');assert.equal(starts,0);
  blocked=false;
  await gate.attempt();
  assert.equal(view,'retry','unresponsive context must leave a retry path');
  fails=true;
  const failedStart=gate.attempt();unlock(true);await failedStart;
  assert.equal(view,'retry');assert.equal(starts,0);
  fails=false;
  const final=gate.attempt();unlock(true);await final;
  assert.equal(view,'idle');assert.equal(starts,1);
  await gate.attempt();assert.equal(starts,1);

  gate.stop();
  const stale=gate.attempt();gate.reset();unlock(true);await stale;
  assert.equal(view,'idle');assert.equal(starts,1,'leaving a song invalidates the previous resume');
  console.log('Audio resume gate: repeat, decline, background, timeout, retry, stale callbacks passed');
}
verify().catch(e=>{console.error(e);process.exitCode=1});
