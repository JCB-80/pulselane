/* Production web client only. Isolated wallets, loopback and a temporary in-memory league. */
const {strict:assert}=require('node:assert');
const {chromium}=require(process.env.NEON_PLAYWRIGHT_MODULE);
const path=require('node:path'),fs=require('node:fs');
const out=process.env.NEON_QA_OUTPUT_ROOT;
const shots=path.join(out,'packs');
const key='neon_bounce_overdrive_save_v1';
fs.mkdirSync(shots,{recursive:true});
async function main(){
  const {localGame}=await import('../server/preview.mjs');
  const instance=await localGame(path.resolve(out,'build'),':memory:',0);
  const origin='http://127.0.0.1:'+instance.app.httpServer.address().port;
  const browser=await chromium.launch({headless:true,executablePath:process.env.NEON_CHROME_EXECUTABLE,
    args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl','--disable-accelerated-2d-canvas']});
  let page;
  const errors=[],issues=[];
  const shot=name=>page.screenshot({path:path.join(shots,name+'.png'),scale:'css'});
  const click=sel=>page.locator(sel).click();
  const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const open=async()=>{
    await click('#nb-skin-btn');await click('#nb-dtab-effects');
    await click('[data-fx-section="packs"]');
  };
  const ready=()=>page.locator('.nb-pack-panel canvas[data-ready=true]').waitFor();
  async function session(gems,disable=false){
    const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,locale:'ko-KR'});
    const tab=await ctx.newPage();
    tab.setDefaultTimeout(45000);
    tab.on('pageerror',e=>errors.push(e.message));
    tab.on('console',m=>{if(/shader error|VALIDATE_STATUS|GL_INVALID|WebGL.*error/i.test(m.text()))errors.push(m.text())});
    await tab.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await tab.addInitScript(({key,gems,disable})=>{
      if(disable) {
        const original=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(id,...args){
          return id==='webgl2'?null:original.call(this,id,...args);
        };
      }
      localStorage.setItem('neon_bounce_profile_v1',JSON.stringify({userId:'TEMP',nickname:'연주자',provider:'GUEST',loggedIn:true}));
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({gems,clearedStages:Array.from({length:24},(_,i)=>i+1),
        equippedHitEffect:'stellar_wings',unlockedHitEffects:['neon_ring','stellar_wings'],
        equippedDecors:['woofer_speaker','laser_grid','club_spotlights','eclipse_corona','crowd_glowsticks','floating_rings'],
        unlockedDecors:['woofer_speaker','laser_grid','club_spotlights','eclipse_corona','crowd_glowsticks','floating_rings']}));
    },{key,gems,disable});
    await tab.goto(origin+'/index.html?autoplay=1',{waitUntil:'networkidle'});
    return tab;
  }
  async function inspect(label){
    const found=await page.locator('.nb-studio').evaluate(el=>[...el.querySelectorAll('.nb-menu-body,.nb-btn,.nb-fx-panel,.nb-fx-offer,.nb-fx-hint,.nb-fx-options button')].filter(
      n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.className+' '+n.textContent.slice(0,25)));
    const covers=await page.locator('.nb-studio').evaluate(el=>{
      const rect=selector=>el.querySelector(selector).getBoundingClientRect();
      const nav=rect('.nb-fx-sections'),head=rect('.nb-studio-tabs'),body=rect('.nb-menu-body'),button=rect('[data-pack]');
      return nav.top<head.bottom-1||button.bottom>body.bottom+1||button.top<nav.bottom;
    });
    if(covers)found.push('clipped section or purchase button');
    if(found.length)issues.push([label,found]);
    await shot(label);
  }
  async function pose(name){
    await page.evaluate(()=>{
      window.initialPose=null;
      document.addEventListener('packframe',e=>{
        window.initialPose=e.target.toDataURL('image/png').split(',')[1];
      },{capture:true,once:true});
    });
    await click('[data-level="100"]');await ready();
    const data=await page.evaluate(()=>window.initialPose);
    assert(data,'no rendered preview');
    fs.writeFileSync(path.join(shots,name+'-pose.png'),Buffer.from(data,'base64'));
  }
  async function play(id){
    await click('#nb-close-studio');
    await click('[data-mode="HARDCORE"]');
    assert.match(await page.locator('#nb-play-btn').innerText(),/ST\.25/);
    await click('#nb-play-btn');
    await page.locator('canvas[data-stage-renderer=webgl2][data-performance-pack='+id+']').waitFor();
    // Read the actual composited stage at two separate instants. Synchronous
    // readback bounds outstanding work on a software WebGL implementation.
    async function frame(name){
      const data=await page.locator('canvas[data-stage-renderer=webgl2]').evaluate(c=>c.toDataURL('image/png').split(',')[1]);
      fs.writeFileSync(path.join(shots,id+'-'+name+'.png'),Buffer.from(data,'base64'));
      return data;
    }
    await page.waitForFunction(()=>parseInt(document.querySelector('#nb-combo')?.textContent,10)>=8);
    const first=await frame('play');
    await page.waitForFunction(()=>parseInt(document.querySelector('#nb-combo')?.textContent,10)>=23);
    const second=await frame('next');
    assert(first!==second,'same game frame at different combo levels');
    // A separate front buffer can leave just the HUD in a screenshot. Check
    // the center of the photographed arena, not just the score overlay.
    await page.waitForFunction(n=>parseInt(document.querySelector('#nb-combo')?.textContent,10)>=n,
      id==='lumina_veil'?450:175,{timeout:65000});
    const screen=await shot(id+'-combo');
    const lit=await page.evaluate(async encoded=>{
      const blob=new Blob([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],{type:'image/png'});
      const bitmap=await createImageBitmap(blob);
      const sample=document.createElement('canvas');
      sample.width=sample.height=48;
      const c=sample.getContext('2d');
      c.drawImage(bitmap,0,bitmap.height*.23,bitmap.width,bitmap.height*.5,0,0,48,48);
      bitmap.close();
      const data=c.getImageData(0,0,48,48).data;
      let lit=0;
      for(let n=0;n<data.length;n+=4)if(Math.max(data[n],data[n+1],data[n+2])>72)lit++;
      return lit;
    },screen.toString('base64'));
    if(lit<160)issues.push([id,'missing stage under HUD',lit]);
    console.log('In-game',id,await page.locator('#nb-combo').textContent(),errors.length,'errors');
    if(id==='lumina_veil'){
      await page.waitForFunction(()=>parseInt(document.querySelector('#nb-combo')?.textContent,10)>=535);
      await frame('finale');
    }
    await click('#nb-exit-btn');
    await page.reload({waitUntil:'networkidle'});
    assert.equal((await saved()).equippedPerformancePack,id);
  }
  try{
    await require('./performance-preview.cjs')(browser,out).catch(e=>errors.push(String(e.stack||e)));
    page=await session(2680);
    await open();await ready();
    await click('[data-fx-section="hits"]');
    await page.locator('.nb-fx-stage canvas[data-ready=true]').waitFor();
    await shot('starlight-wings');
    await click('[data-fx-section="packs"]');await ready();
    const pixels=()=>page.locator('.nb-pack-panel canvas').evaluate(c=>{
      const ctx=c.getContext('2d'),data=ctx.getImageData(0,0,c.width,c.height).data;
      let sample=[];
      for(let i=0;i<data.length;i+=412)sample.push(data[i]);
      return sample;
    });
    const a=await pixels();await page.waitForTimeout(235);const b=await pixels();
    const delta=b.filter((v,i)=>Math.abs(v-a[i])>16).length;
    assert(delta>60,'expected animation, delta '+delta);
    await pose('solar');
    await inspect('solar-390');assert.equal((await saved()).gems,2680);
    await click('[data-pack="solar_orbit"]');
    await inspect('confirm-390');
    await click('.nb-fx-hint button');await ready();
    assert.equal((await saved()).gems,2680);
    await click('[data-pack="solar_orbit"]');
    await click('[data-pack][data-confirm]');await ready();
    assert.equal((await saved()).gems,1900);
    assert.equal((await saved()).equippedPerformancePack,'solar_orbit');
    await page.reload({waitUntil:'networkidle'});
    await open();await ready();
    assert.match(await page.locator('[data-pack="solar_orbit"]').innerText(),/장착 해제/);
    await play('solar_orbit');
    await open();await click('[data-preview="polar_crown"]');await ready();
    await page.setViewportSize({width:320,height:568});
    await inspect('polar-320');
    await click('[data-pack="polar_crown"]');await inspect('confirm-320');
    await click('[data-pack][data-confirm]');await ready();
    assert.equal((await saved()).gems,1020);
    await click('[data-pack="polar_crown"]');await ready();
    assert.equal((await saved()).equippedPerformancePack,null);
    await click('[data-pack="polar_crown"]');await ready();
    assert.equal((await saved()).gems,1020);
    await page.setViewportSize({width:390,height:844});
    await pose('polar');
    await inspect('polar-390');
    await play('polar_crown');
    assert.equal((await saved()).gems,1020);
    await open();await click('[data-preview="lumina_veil"]');await ready();
    await page.setViewportSize({width:320,height:568});
    await inspect('veil-320');
    await click('[data-pack="lumina_veil"]');
    await click('[data-pack="lumina_veil"][data-confirm]');await ready();
    assert.equal((await saved()).gems,40);
    await page.setViewportSize({width:390,height:844});
    await pose('veil');await inspect('veil-390');
    await play('lumina_veil');
    assert.equal((await saved()).gems,40);
    await page.context().close();
    page=await session(45);
    await open();await ready();await click('[data-pack="solar_orbit"]');
    assert.match(await page.locator('.nb-fx-hint').innerText(),/735/);
    assert.equal((await saved()).gems,45);
    await page.context().close();
    page=await session(2680,true);
    await open();
    assert(await page.locator('[data-pack]').isDisabled());
    assert.match(await page.locator('.nb-fx-hint').innerText(),/3D/);
    await shot('unavailable');
    assert.equal((await saved()).gems,2680);
    assert.deepEqual(errors,[]);assert.deepEqual(issues,[]);
    console.log('PASS: preview motion',delta,'changed samples; cancel, purchases, reloads, free re-equip, insufficient gems, WebGL fallback and label checks.');
  } catch(e){
    if(page)await shot('failure').catch(()=>{});
    console.error(errors,issues);throw e;
  } finally {await browser.close();await instance.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
