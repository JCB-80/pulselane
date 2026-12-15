const assert=require('node:assert/strict');
const {PerfectStreak}=require('../src/gameplay/PerfectStreak.ts');
const chain=new PerfectStreak();
const perfect=n=>Array.from({length:n},()=>chain.judge('PERFECT',false)).filter(Boolean);
assert.deepEqual(perfect(9),[]);
assert.equal(chain.judge('PERFECT',true),undefined,'successful hold release is not a second tap');
assert.equal(chain.judge('PERFECT',false),'crazy');
assert.deepEqual(perfect(19),[]);
assert.equal(chain.judge('PERFECT',false),'god');
assert.deepEqual(perfect(50),[]);
for(const grade of ['GREAT','GOOD','BAD','MISS']){
  assert.equal(chain.judge(grade,false),undefined);
  assert.deepEqual(perfect(30),['crazy','god']);
}
chain.reset();assert.deepEqual(perfect(9),[]);
chain.judge('MISS',true);assert.deepEqual(perfect(9),[]);
chain.reset();assert.deepEqual(perfect(1),[]);
console.log('Perfect streak thresholds 10/30, no retrigger, interrupted hold, non-perfects, shield miss and reset passed');

// Exercise preloading and bus ownership without constructing a real device.
const {HandVoices}=require('../src/audio/HandVoices.ts');
const requests=[],starts=[],stops=[],master={};
const originalXHR=globalThis.XMLHttpRequest;
const ctx={
  currentTime:4, state:'running',
  createGain(){return {
    connect(node){assert.equal(node,master)},
    gain:{events:[],cancelScheduledValues(){this.events=[]},setValueAtTime(v){this.events.push(v)},
      linearRampToValueAtTime(v){this.events.push(v)},setTargetAtTime(v){this.events.push(v)}}
  }},
  createBufferSource(){return {
    connect(){},disconnect(){},stop(){stops.push(this.buffer.id)},
    start(){starts.push(this.buffer.id)}
  }},
  decodeAudioData(data,ok){ok({duration:1.1,id:data.id})}
};
try{
  globalThis.XMLHttpRequest=class {
    open(method,url){assert.equal(method,'GET');this.url=url}
    send(){requests.push(this)}
    finish(){this.status=200;this.response={byteLength:10,id:this.url};this.onload()}
  };
  const voices=new HandVoices(ctx,master);
  voices.prepare();voices.prepare();
  assert.equal(requests.length,2);
  voices.play('crazy');assert.equal(starts.length,0);
  requests[0].ontimeout();requests[1].finish();
  voices.prepare();assert.equal(requests.length,3);
  requests[2].finish();assert.equal(starts.length,0,'late clip must not play against a different note');
  voices.play('crazy');voices.play('god');
  assert.deepEqual(starts,['./sfx/crazy-hand.mp3','./sfx/god-hand.mp3']);
  assert.deepEqual(stops,[starts[0]]);
  assert.deepEqual(voices.backing.gain.events.slice(-3),[1,.74,1]);
  voices.stop();voices.stop();
  assert.deepEqual(voices.backing.gain.events,[1]);
  assert.deepEqual(stops,starts);
  ctx.state='suspended';voices.play('crazy');assert.equal(starts.length,2);
  console.log('Voice cache, timeout recovery, no late playback, ducking and pause cleanup passed');
}finally{
  if(originalXHR)globalThis.XMLHttpRequest=originalXHR;
  else delete globalThis.XMLHttpRequest;
}
