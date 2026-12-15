// Exercise production iOS host wiring without WebKit, real storage or a device.
const assert = require('node:assert/strict');
const {registerHooks}=require('node:module');
registerHooks({resolve(id,ctx,next){return next(id.startsWith('.')&&ctx.parentURL?.endsWith('.ts')&&!/\.\w+$/.test(id)?id+'.ts':id,ctx)}});

const children=new Set();
class Element extends EventTarget {
  style={setProperty(k,v){this[k]=v}};
  dataset={};
  setAttribute(k,v){this[k]=v}
  insertAdjacentHTML(){}
  appendChild(child){children.add(child)}
  remove(){children.delete(this)}
  get isConnected(){return children.has(this)}
}
class CanvasRenderingContext2D {}
global.Element=Element;
global.CanvasRenderingContext2D=CanvasRenderingContext2D;
global.window=Object.assign(new EventTarget(),{location:{search:'?lang=en',protocol:'madhand:'}});
global.location=window.location;
const root=new Element(), stage=new Element(), shell=Object.assign(new Element(),{clientWidth:375,clientHeight:667});
const id=key=>[...children].find(item=>item.id===key);
global.document=Object.assign(new EventTarget(),{
  hidden:false,documentElement:root,createElement:()=>new Element(),
  getElementById:key=>key==='stage-frame'?stage:key==='app-shell'?shell:id(key)??new Element()
});
// Missing IDs must actually return null for the overlay collision checks.
const lookup=document.getElementById;
document.getElementById=k=>/^mh-(resume|loading|load-error)$/.test(k)?id(k)??null:lookup(k);
const {EventBus}=require('../../src/core/EventBus.ts');
require('../Scripts/device.ts');
const bus=new EventBus();
const host=window.madhandDevice;
const trigger=type=>window.dispatchEvent(new Event(type));
const change=to=>bus.emit('state:changed',{to});

async function run(){
  let playing=false,pauses=0,resumes=0,allow=false;
  host.bind(bus,()=>({title:'Example',stageNo:1}),()=>{
    if(!playing)return false;
    pauses++;playing=false;return true;
  },()=>{resumes++;playing=true},async()=>allow);
  assert.equal(root.dataset.nativeHost,'true');
  const track = {stageNo:25,bpm:222,title:'Finale <Test> & Friends'};
  host.loading(true,track);host.loading(true,track);assert.equal(children.size,1);
  const screen=id('mh-loading');
  assert.equal(screen.className,'mh-soundcheck');
  assert.equal(screen.role,'status');
  assert.match(screen.innerHTML,/ST\.25 · 222 BPM/);
  assert.match(screen.innerHTML,/Finale &lt;Test&gt; &amp; Friends/);
  assert.equal((screen.innerHTML.match(/<i><\/i>/g)||[]).length,3);
  assert.doesNotMatch(screen.innerHTML,/\d+%/);
  host.loadFailed('decode');host.loadFailed('decode');host.loading(false);
  assert.equal(children.size,1);assert.equal(id('mh-load-error').dataset.warning,'decode');
  assert(!id('mh-resume'));
  assert.equal(id('mh-load-error')['aria-label'],id('mh-load-error').textContent);
  id('mh-load-error').onclick();
  host.loading(true);
  trigger('madhand-inactive');
  playing=true;change('PLAYING');host.loading(false);
  assert.equal(children.size,1);assert.equal(pauses,1);
  assert.equal(id('mh-resume')['aria-label'],'Resume');
  trigger('madhand-suspend');
  id('mh-resume').onclick();
  assert.equal(resumes,0);
  trigger('madhand-active');
  assert.equal(resumes,0,'opening the app must not resume play');
  id('mh-resume').onclick();
  assert.equal(id('mh-resume')['aria-label'],'Connecting audio…');
  await new Promise(setImmediate);
  assert.equal(id('mh-resume').textContent,'Retry audio');
  assert.equal(id('mh-resume')['aria-label'],'Retry audio');
  assert.equal(resumes,0);
  allow=true;
  id('mh-resume').onclick();id('mh-resume').onclick();await new Promise(setImmediate);
  assert.equal(resumes,1);assert.equal(children.size,0);

  for(const [w,h] of [[320,568],[375,667],[667,375],[466,678],[890,626],[626,890],[466,678]]){
    shell.clientWidth=w;shell.clientHeight=h;trigger('resize');
    const scale=parseFloat(stage.style.transform.split('(')[1]);
    assert(parseFloat(root.style['--mh-touch'])*scale>=44);
    assert(parseFloat(stage.style.height)*scale<=h+.01);
    assert(parseFloat(stage.style.width)*scale<=w+.01);
  }
  assert.equal(pauses,1,'layout changes are not audio interruptions');
  trigger('pagehide');trigger('pageshow');assert.equal(pauses,2);
  id('mh-resume').onclick();change('LOBBY');await new Promise(setImmediate);
  assert.equal(children.size,0);assert.equal(resumes,1);
  console.log('iOS host: duplicate load/errors, inactive during decode, manual retry, frame scale, pagehide and stale callback passed');
}
run().catch(e=>{console.error(e);process.exitCode=1});
