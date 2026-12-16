// Run after building Web. Never connect to a real league or reuse a player's files.
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),http=require('node:http');
const pw=require(process.env.NEON_PLAYWRIGHT_MODULE||'playwright');
const out=process.env.NEON_QA_OUTPUT_ROOT||path.resolve('ios/DerivedData/QA');
const root=process.env.MADHAND_WEB||path.join(out,'Web');
const shots=path.join(out,'screens');
fs.mkdirSync(shots,{recursive:true});
const types={'.html':'text/html; charset=utf-8','.mp3':'audio/mpeg','.js':'text/javascript; charset=utf-8','.css':'text/css','.png':'image/png'};
const server=http.createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.resolve(root,'.'+pathname);
  if(!file.startsWith(root+path.sep)||!types[path.extname(file)]||!fs.existsSync(file)){
    res.writeHead(404);res.end();return;
  }
  res.setHeader('Content-Type',types[path.extname(file)]);
  fs.createReadStream(file).pipe(res);
});
const tracks=JSON.parse(fs.readFileSync(path.join(root,'tracks.json'),'utf8'));
assert.equal(tracks.length,25);
const isTrack=url=>url.pathname.startsWith('/music/')&&url.pathname.endsWith('.mp3');
for(const key of ['crazy','god']){
  const cue='sfx/'+key+'-hand.mp3';
  assert.deepEqual(fs.readFileSync(path.join(root,cue)),fs.readFileSync(path.join(__dirname,'../../public',cue)));
}
const wardrobe=fs.readdirSync(path.join(root,'art','cast')).filter(f=>f.endsWith('.js'));
assert.equal(wardrobe.length,19);
for(const name of wardrobe){
  const script=fs.readFileSync(path.join(root,'art','cast',name),'utf8');
  const model=JSON.parse(script.slice(script.indexOf('=')+1,-1));
  assert.deepEqual(Buffer.from(model,'base64'),fs.readFileSync(path.join(__dirname,'../../public/art/cast',name.replace(/\.js$/,'.glb'))));
}
for(const t of tracks){
  assert.match(t.path,/\.mp3$/);
  assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root,t.path))).digest('hex'),t.sha256);
}
async function run(engine,origin,legacy,gpu=false){
  const name=gpu?'webgl2':engine+(legacy?'-compact':'-duo');
  const options={headless:true};
  if(engine==='webkit') options.executablePath=process.env.NEON_WEBKIT_EXECUTABLE;
  if(engine==='chromium'){
    options.executablePath=process.env.NEON_CHROME_EXECUTABLE;
    options.args=['--disable-gpu','--disable-accelerated-2d-canvas'];
  }
  const browser=await pw[engine].launch(options);
  let page;
  const errors=[],music=[];
  try{
    page=await browser.newPage({viewport:gpu?{width:890,height:626}:{width:375,height:667},hasTouch:true,isMobile:true,locale:'ko-KR',deviceScaleFactor:1});
    page.setDefaultTimeout(gpu?40000:18000);
    page.on('pageerror',e=>{errors.push(e.message);console.log(name,'ERROR',e.message.slice(0,230))});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(isTrack(url))music.push(url.pathname);
      return url.origin===origin?route.continue():route.abort();
    });
    await page.addInitScript(legacy=>{
      if(legacy) {
        delete window.PointerEvent;
        delete window.WebGL2RenderingContext;
        delete Element.prototype.replaceChildren;
        delete CanvasRenderingContext2D.prototype.roundRect;
        delete Array.prototype.at;
        const original=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(id,...args){
          return id==='webgl2'?null:original.call(this,id,...args);
        };
      } else {
        localStorage.setItem('neon_bounce_overdrive_save_v1',JSON.stringify({
          clearedStages:Array.from({length:24},(_,i)=>i+1),
          equippedPerformancePack:'lumina_veil',unlockedPerformancePacks:['lumina_veil'],
          equippedHitEffect:'stellar_wings',unlockedHitEffects:['neon_ring','stellar_wings']
        }));
      }
    },legacy);
    const shot=async label=>{
      await page.screenshot({path:path.join(shots,name+'-'+label+'.png'),scale:'css',timeout:12000});
      console.log(name,label,await page.locator('#gl-canvas').getAttribute('data-stage-renderer'));
    };
    const click=sel=>page.locator(sel).tap();
    const shape=async(w,h,label)=>{
      await page.setViewportSize({width:w,height:h});
      await page.waitForFunction(([w,h])=>{
        const f=document.querySelector('#stage-frame').getBoundingClientRect();
        return Math.abs(f.height-h)<1.5&&Math.abs(f.left+f.right-w)<2 && f.left>=-1;
      },[w,h]);
      await shot(label);
      const clipped=await page.evaluate(()=>{
        const r=document.querySelector('#stage-frame').getBoundingClientRect();
        return [...document.querySelectorAll('#nb-play-btn,#nb-exit-btn,#nb-shop-btn,#nb-rank-btn,#nb-auth-btn,[data-auth=APPLE]')].filter(b=>{
          const f=b.getBoundingClientRect();
          return f.width&&(f.left<r.left-1||f.right>r.right+1||f.top<r.top-1||f.bottom>r.bottom+1||b.scrollWidth>b.clientWidth+3);
        }).map(b=>b.id);
      });
      if(clipped.length)errors.push(label+' clipped buttons '+clipped.join(','));
    };
    await page.addInitScript({path:path.join(__dirname,'login-fixture.js')});
    await page.goto(origin+'/index.html?lang=ko&autoplay=1',{waitUntil:'load'});
    if(legacy) await shape(375,667,'welcome');
    await signIn(page);
    assert.equal(await page.title(),'미친손');
    const audio=await page.evaluate(()=>!!(window.AudioContext||window.webkitAudioContext));
    if(gpu) {
      await click('[data-mode="HARDCORE"]');
      await click('#nb-play-btn');
      const canvas=page.locator('canvas[data-stage-renderer=webgl2][data-performance-pack=lumina_veil]');
      await canvas.waitFor();
      const frame=async count=>{
        await page.waitForFunction(n=>parseInt(document.querySelector('#nb-combo').textContent,10)>=n,count);
        const png=await canvas.evaluate(c=>c.toDataURL('image/png').split(',')[1]);
        fs.writeFileSync(path.join(shots,'stage25-webgl-'+count+'.png'),Buffer.from(png,'base64'));
        return png;
      };
      assert.notEqual(await frame(4),await frame(13));
      assert.deepEqual(errors,[]);
      console.log('Stage 25 WebGL 2 Lumina Veil and stellar wings rendered at two separate beats');
      return;
    }
    if(legacy) {
      await page.reload();
      await page.locator('#nb-play-btn').waitFor();
      assert.equal(await page.locator('[data-auth=APPLE]').isVisible(),false);
      await shape(320,568,'small');
      await shape(375,667,'lobby');
      await click('#nb-rank-btn');
      await shot('league');
      await click('#nb-modal-close');
      assert.match(await page.locator('#nb-play-btn').innerText(),/ST\.01/);
    } else {
      await shape(390,844,'tall');
      await click('[data-mode="HARDCORE"]');
      assert.match(await page.locator('#nb-play-btn').innerText(),/ST\.25/);
      await shape(466,678,'folded');
    }
    if (!audio && engine==='webkit' && process.platform==='win32') {
      // Windows Playwright WebKit is sometimes built without Web Audio.
      // Verify the unsupported state and record the missing coverage explicitly.
      if(!legacy)await shape(890,626,'open-menu');
      await click('#nb-play-btn');
      await page.locator('#mh-load-error[data-warning=unsupported]').waitFor();
      await click('#mh-load-error');
      assert.equal(music.length,0);
      assert.deepEqual(errors,[]);
      console.log(name,'menus and unsupported-audio state passed. SKIP playback: no AudioContext in Windows WebKit');
      return;
    }
    await click('#nb-play-btn');
    await page.waitForFunction(()=>document.documentElement.dataset.playing==='true'||document.querySelector('#mh-load-error'));
    assert.equal(await page.locator('#mh-load-error').count(),0,'MP3 decoding failed');
    await page.waitForFunction(()=>document.querySelector('#nb-score').textContent!=='0');
    const progress=()=>page.locator('#nb-prog-fill').evaluate(e=>parseFloat(e.style.width));
    const before=await progress();
    if(legacy) {
      await shape(375,667,'play');
      await shape(667,375,'rotation');
    }else{
      await shape(890,626,'open');
      assert.equal(await page.locator('#mh-title').isVisible(),true);
      assert.equal(await page.locator('#mh-tempo').textContent(),'222 BPM');
      assert.match(await page.locator('#mh-points').textContent(),/[1-9]/);
      await shape(626,890,'portrait');
      await shape(466,678,'closed');
    }
    await page.waitForFunction(before=>parseFloat(document.querySelector('#nb-prog-fill').style.width)>before,before);
    await page.evaluate(()=>{for(let i=0;i<2;i++)window.dispatchEvent(new Event('madhand-suspend'))});
    const at=await progress();
    await page.waitForTimeout(350);
    assert.equal(await progress(),at);
    assert.equal(await page.locator('#mh-resume').count(),1);
    await click('#mh-resume');
    await page.waitForFunction(at=>parseFloat(document.querySelector('#nb-prog-fill').style.width)>at,at);
    assert.deepEqual(music,[tracks[legacy?0:24].path.slice(1)]);
    assert.deepEqual(errors,[]);
    console.log(name,'passed',music[0],before,at,await progress());
  }catch(e){
    if(page)await page.screenshot({path:path.join(shots,name+'-error.png'),timeout:4000}).catch(()=>{});
    throw e;
  }finally{await browser.close()}
}
async function offlineTouch(origin,resize=false){
  const browser=await pw.chromium.launch({headless:true,executablePath:process.env.NEON_CHROME_EXECUTABLE,
    args:['--disable-gpu','--disable-accelerated-2d-canvas']});
  let page;
  try {
    page=await browser.newPage({viewport:{width:375,height:667},isMobile:true,hasTouch:true,locale:'ko-KR'});
    page.setDefaultTimeout(12000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    let attempts=0;
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin || url.pathname==='/api/league')return route.abort();
      if(isTrack(url) && ++attempts===1)return route.abort();
      return route.continue();
    });
    await page.addInitScript(resize=>{
      if(!resize)delete window.PointerEvent;
      delete window.WebGL2RenderingContext;
      const getContext=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(kind,...args) {
        return kind==='webgl2'?null:getContext.call(this,kind,...args);
      };
      // Aim for the output (audible) timestamp, not the future render buffer.
      // Do not change playback rate, calibration or judgment code.
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){
        if(this.buffer?.duration>60) {
          const base=args[0]||this.context.currentTime;
          window.recordingPosition=()=>{
            const stamp=this.context.getOutputTimestamp?.();
            const audible=stamp?.contextTime ? stamp.contextTime+(performance.now()-stamp.performanceTime)/1000 : this.context.currentTime;
            return (audible-base)*this.playbackRate.value;
          };
          window.taps=[];
          window.addEventListener('touchstart',()=>window.taps.push(window.recordingPosition()),{passive:true});
        }
        return start.apply(this,args);
      };
    },resize);
    await page.addInitScript({path:path.join(__dirname,'login-fixture.js')});
    await page.goto(origin+'/index.html?lang=ko');
    const tap=sel=>page.locator(sel).tap();
    await signIn(page);
    await tap('#nb-shop-btn');
    assert.equal(await page.locator('[data-buy-iap]').count(),0);
    await tap('#mh-open-studio');
    await tap('#nb-close-studio');
    await tap('#nb-play-btn');
    await tap('#mh-load-error'); // first request was deliberately aborted, no substitute recording
    await tap('#nb-play-btn');
    await page.locator('.nb-ingame:not(.nb-hidden)').waitFor();
    const {generateSekaiChartFromAudio}=require('../../src/gameplay/SekaiChart.ts');
    const grid=require('../../src/audio/songBeats.json').st01_funky_overdrive.grid;
    const notes=generateSekaiChartFromAudio({duration:tracks[0].seconds},'EASY',101,1,grid);
    const played=notes.slice(0,resize?12:3);
    for(const [index,note] of played.entries()){
      if(resize && index%4===0){
        const [width,height]=index===4?[890,626]:[466,678];
        await page.setViewportSize({width,height});
        await page.waitForFunction(({width,height})=>{
          const r=document.getElementById('stage-frame').getBoundingClientRect();
          return Math.abs(r.height-height)<1.5 && Math.abs(r.left+r.right-width)<2;
        },{width,height});
      }
      const rect=await page.locator('#stage-frame').boundingBox();
      assert.ok(rect);
      const x=Math.round(rect.x+rect.width*(note.lane+.5)/3);
      const y=Math.round(rect.y+rect.height*.81);
      await page.waitForFunction(sec=>window.recordingPosition()>=sec-.012,note.timeSec,{polling:5});
      await page.touchscreen.tap(x,y);
      if(resize && index%4===3){
        await page.waitForFunction(n=>document.querySelector('#nb-combo').textContent===n+' COMBO',
          index+1,{timeout:1050});
        console.log('WEB INPUT',index+1,'combo',page.viewportSize());
        await page.screenshot({path:path.join(shots,'input-'+(index+1)+'.png'),scale:'css'});
      }
    }
    const taps=await page.evaluate(()=>window.taps);
    assert.equal(taps.length,played.length);
    console.log('Input offsets (ms)',taps.map((t,i)=>Math.round((t-played[i].timeSec)*1000)));
    await page.waitForFunction(n=>document.querySelector('#nb-combo').textContent===n+' COMBO',
      played.length,{timeout:1050});
    await page.screenshot({path:path.join(shots,'touch-without-autoplay.png'),scale:'css'});
    await tap('#nb-exit-btn');
    await page.locator('#nb-play-btn').waitFor();
    assert.equal(attempts,2);
    assert.deepEqual(errors,[]);
    console.log('Isolated sign-in, shop, audio retry,',played.length,'browser touches without autoplay and exit passed');
  } catch(error) {
    if(page)await page.screenshot({path:path.join(shots,'touch-error.png'),timeout:4000}).catch(()=>{});
    throw error;
  } finally {await browser.close()}
}
// Same read-only probe as the simulator. This tests browser viewport changes only.
async function viewportPlayback(origin, stage){
  const browser=await pw.chromium.launch({headless:true,executablePath:process.env.NEON_CHROME_EXECUTABLE,
    args:['--disable-gpu','--disable-accelerated-2d-canvas']});
  const errors=[],music=[],frames=[];
  try{
    const page=await browser.newPage({viewport:{width:466,height:678},hasTouch:true,isMobile:true,
      locale:'ko-KR',deviceScaleFactor:1});
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(isTrack(url))music.push(url.pathname);
      return url.origin===origin?route.continue():route.abort();
    });
    const probe=fs.readFileSync(path.join(__dirname,'duo-probe.js'),'utf8');
    await page.addInitScript({content:`
      window.webkit={messageHandlers:{madhandPlayback:{postMessage:row=>window.sample=row}}};
      if (${stage}===25) localStorage.setItem('neon_bounce_overdrive_save_v1',JSON.stringify({
        clearedStages:Array.from({length:24},(_,i)=>i+1),
        unlockedPerformancePacks:['lumina_veil'],equippedPerformancePack:'lumina_veil',
        unlockedHitEffects:['stellar_wings'],equippedHitEffect:'stellar_wings'
      }));
      ${probe}`});
    await page.addInitScript({path:path.join(__dirname,'login-fixture.js')});
    await page.goto(origin+'/index.html?lang=ko&autoplay=1');
    await signIn(page);
    if(stage===25)await page.locator('[data-mode="HARDCORE"]').tap();
    assert.match(await page.locator('#nb-play-btn').innerText(),stage===25?/ST\.25/:/ST\.01/);
    await page.locator('#nb-play-btn').tap();
    for(const [w,h,label] of [[466,678,'before'],[890,626,'wide'],[466,678,'after']]){
      await page.setViewportSize({width:w,height:h});
      const last=frames.at(-1);
      await page.waitForFunction(({w,h,last})=>{
        const s=window.sample;
        return s && s.w===w && s.h===h && s.lanes && s.combo>=(last?.combo||0)+3 &&
          s.elapsed>=(last?.elapsed||0)+3;
      },{w,h,last},{timeout:35000});
      const frame=await page.evaluate(()=>window.sample);
      frames.push(frame);
      console.log('WEB VIEWPORT',stage,label,JSON.stringify(frame));
      await page.screenshot({path:path.join(shots,'web-'+stage+'-'+label+'.png'),scale:'css'});
    }
    fs.writeFileSync(path.join(out,'web-'+stage+'.json'),JSON.stringify(frames,null,2));
    assert.deepEqual(music,[tracks[stage-1].path.slice(1)]);
    const title=page.locator('.nb-result-title');
    await title.waitFor({timeout:Math.ceil(tracks[stage-1].seconds*2000)+20000});
    assert.equal((await title.innerText()).trim(),'ALL PERFECT');
    assert.deepEqual(music,[tracks[stage-1].path.slice(1)]);
    assert.deepEqual(errors,[]);
    // The results count up for 550 ms. Save the settled score, not a partial total.
    await page.waitForFunction(()=>Number(document.getElementById('nb-res-score-roll').textContent.replace(/\D/g,''))>=window.sample.score);
    const last=await page.evaluate(()=>window.sample);
    assert.equal(last.session,frames[0].session);
    assert.ok(last.progress>=98 && last.loads===1 && !last.interrupted && last.regressions===0);
    await page.screenshot({path:path.join(shots,'web-'+stage+'-result.png'),scale:'css'});
    console.log('WEB CLEAR',stage,await title.innerText(),JSON.stringify(await page.evaluate(()=>window.sample)));
  }finally{await browser.close()}
}

async function main(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  try{
    if(process.argv.includes('--rail-webgl'))return await run('chromium',origin,false,true);
    if(process.argv.includes('--duo-input'))return await offlineTouch(origin,true);
    if(process.argv.includes('--duo-viewport')){
      for(const stage of [25,1]){
        try{await viewportPlayback(origin,stage)}
        catch(e){console.log('WEB FAIL',stage,e.stack.slice(0,750));process.exitCode=1}
      }
      return;
    }
    for(const [engine,legacy] of [['chromium',true],['chromium',false],['webkit',true],['webkit',false]]){
      try{await run(engine,origin,legacy)}
      catch(e){console.log(engine,legacy,e.stack.slice(0,900));process.exitCode=1}
    }
    try{await offlineTouch(origin)}
    catch(e){console.log('offlineTouch',e.stack.slice(0,900));process.exitCode=1}
    try{await run('chromium',origin,false,true)}
    catch(e){console.log('webgl2',e.stack.slice(0,900));process.exitCode=1}
  }finally{server.close()}
}
main().catch(e=>{console.log(e.message);process.exitCode=1});

async function signIn(page) {
  await page.locator('#mh-access-continue').tap();
  await page.locator('[data-auth=APPLE]').tap();
  await page.locator('#nb-nick-input').waitFor();
  assert.equal(await page.locator('#nb-play-btn').count(),0);
  assert.equal(await page.locator('#nb-nick-save').isEnabled(),false);
  await page.locator('#nb-nick-input').fill('연주자');
  await page.locator('#nb-nick-save').tap();
  await page.locator('#nb-play-btn').waitFor();
}
