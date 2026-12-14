const assert=require('node:assert/strict');
const {registerHooks}=require('node:module');
registerHooks({resolve(id,ctx,next){return next(id.startsWith('.')&&ctx.parentURL?.endsWith('.ts')&&!/\.\w+$/.test(id)?id+'.ts':id,ctx)}});
const {MultiTouchLaneInput}=require('../../src/input/MultiTouchLaneInput.ts');
global.window=new EventTarget();
const el=new EventTarget();
el.closest=()=>null;
el.getBoundingClientRect=()=>({left:200,width:450});
const log=[];
const input=new MultiTouchLaneInput(el,{onLanePress:l=>log.push('+'+l),onLaneFlick:l=>log.push('>'+l),onLaneRelease:l=>log.push('-'+l)});
input.setEnabled(true);
function fire(type,ids,dy=0){
  const e=new Event('touch'+type,{cancelable:true});
  e.changedTouches=ids.map(id=>({identifier:id,clientX:275+(id%3)*150,clientY:502+dy,target:el}));
  el.dispatchEvent(e);
}
fire('start',[0,1,2]);fire('move',[1],-35);fire('move',[1],-51);
fire('start',[3]);fire('end',[0]);fire('cancel',[1,2]);fire('end',[3]);
assert.deepEqual(log,['+0','+1','+2','>1','+0','-1','-2','-0']);
assert.deepEqual(input.getHeldLanes(),[false,false,false]);
const {mobileFrame}=require('../../src/platform/mobileFrame.ts');
for(const [w,h] of [[320,568],[375,667],[375,812],[430,932],[466,678],[626,890],[890,626],[667,375],[980,430],[320,450]]){
  const f=mobileFrame(w,h);
  assert(f.width>=320&&f.height>=568);
  assert(f.scale<=1 && f.width*f.scale<=w+.01 && f.height*f.scale<=h+.01);
  assert(f.width/f.height<=.67);
  if(w>=800)assert(f.wide);
}
console.log('Multitouch chords / flick / cancel / overlapping fingers and compact-to-unfolded frames passed');

async function checkBridge() {
  // Simulate only the JS side of WKScriptMessageHandler. No network or credentials.
  const posts=[];
  window.webkit={messageHandlers:{madhandLeague:{postMessage:m=>posts.push(m)}}};
  const timers=new Map();
  let seq=0;
  window.setTimeout=f=>{timers.set(++seq,f);return seq};
  window.clearTimeout=key=>timers.delete(key);
  const {league}=require('../Scripts/league.ts');
  const send=(n,status,body)=>window.madhandReply({
    id:posts[n].id,status,body:Buffer.from(JSON.stringify(body),'utf8').toString('base64')
  });
  const first=league({action:'status'},'test');
  const second=league({action:'quote'});
  assert.notEqual(posts[0].id,posts[1].id);
  assert.equal(posts[0].token,'test');
  send(1,200,{ok:true,price:90});
  send(1,200,{ok:true,price:900});
  send(0,200,{ok:true,name:'미친손'});
  assert.equal((await first).name,'미친손');
  assert.equal((await second).price,90);
  const stale=league({action:'status'});
  timers.get(seq)();
  await assert.rejects(stale,/unavailable/);
  const retry=league({action:'status'});
  send(2,200,{ok:true,price:900});
  send(3,409,{ok:false,error:'conflict'});
  await assert.rejects(retry,/conflict/);
  assert.equal(timers.size,0);
  console.log('League callback ordering, Unicode, duplicates, late replies and timeout passed');
}
checkBridge().catch(error=>{console.error(error);process.exitCode=1});
