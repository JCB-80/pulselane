/* Exercise the production bundle with an isolated in-memory server and a local QA wallet. */
const {strict:assert}=require('node:assert');
const {chromium}=require(process.env.NEON_PLAYWRIGHT_MODULE);
const path=require('node:path'),fs=require('node:fs');
const out=process.env.NEON_QA_OUTPUT_ROOT;
const shots=path.join(out,'league');
fs.mkdirSync(shots,{recursive:true});
async function main(){
  const {localGame}=await import('../server/preview.mjs');
  const {songs}=await import('../server/score-check.mjs');
  const instance=await localGame(path.resolve(out,'build'),':memory:',0);
  const db=instance.db;
  const song=songs[0], past=Date.now()-Math.ceil(song.seconds*1000)-1500;
  const user=db.handle('',{action:'join',name:'연주자'},past);
  const id=db.handle(user.token,{action:'start',stage:1,mode:'STAGE_TOUR',track:song.id,notes:song.notes.length},past).run;
  const receipt=db.handle(user.token,{action:'finish',run:id,events:song.notes.map(n=>[n.id,n.id%10-5])},past+Math.ceil(song.seconds*1000));
  db.grantVerified(user.id,'test-loop','practice');
  db.grantVerified(user.id,'test-sub','vip_monthly',Date.now()+86400000);
  db.grantVerified(user.id,'test-ad','rewarded_ad');
  const origin='http://127.0.0.1:'+instance.app.httpServer.address().port;
  const browser=await chromium.launch({headless:true,executablePath:process.env.NEON_CHROME_EXECUTABLE});
  let page;
  const errors=[];
  const shot=name=>page.screenshot({path:path.join(shots,name+'.png')});
  try {
    const ctx=await browser.newContext({viewport:{width:360,height:780},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ko-KR'});
    page=await ctx.newPage();
    page.setDefaultTimeout(16000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin!==origin)return r.abort();
      return r.continue();
    });
    await page.addInitScript(secret=>{
      localStorage.setItem('neon_bounce_profile_v1',JSON.stringify({userId:'TEMP',nickname:'연주자',provider:'GUEST',loggedIn:true}));
      localStorage.setItem('pulse.league.1.TEMP',secret);
    },user.token);
    const click=sel=>page.locator(sel).click();
    const live=()=>page.locator('[data-server-online]').waitFor({state:'visible'});
    await page.goto(origin+'/index.html',{waitUntil:'networkidle'});
    await live();
    await shot('lobby');
    await click('#nb-server-rank-banner');
    await page.locator('.nb-league-list .me').waitFor();
    assert.match(await page.locator('.nb-league-hero').innerText(),/브론즈/);
    await shot('standings');
    await click('#nb-modal-close');
    await live();
    await click('#nb-shop-btn');
    await shot('shop');
    assert.equal(await page.locator('[data-buy-item]').count(),0);
    await click('#nb-modal-close');
    await click('#nb-play-btn');
    await page.waitForFunction(()=>document.querySelector('.nb-run-mode')?.textContent==='시즌 랭킹');
    await page.locator('.nb-chance-key').waitFor();
    await shot('chance');
    await page.locator('#nb-revive-coin:enabled').waitFor();
    assert.match(await page.locator('#nb-revive-coin').innerText(),/30 코인/);
    assert.match(await page.locator('#nb-revive-ad').innerText(),/8 코인/);
    assert.equal(await page.locator('#nb-revive-vip:enabled').count(),1);
    await shot('revive');
    await click('#nb-revive-coin');
    await page.locator('.nb-ingame:not(.nb-hidden)').waitFor();
    await page.reload({waitUntil:'networkidle'});
    await live();
    const balance=()=>db.handle(user.token,{action:'status'}).coins;
    assert.equal(balance(),receipt.coins-30);
    await page.setViewportSize({width:320,height:568});
    await click('#nb-rank-btn');
    await page.locator('.nb-league summary').last().click();
    await page.locator('#nb-loop-b').fill('4');
    await page.locator('#nb-loop-rate').selectOption('1.2');
    await page.locator('#nb-loop-start').scrollIntoViewIfNeeded();
    await shot('loop');
    await click('#nb-loop-start');
    await page.waitForFunction(()=>document.querySelector('.nb-run-mode')?.textContent.includes('구간 연습'));
    await page.waitForTimeout(4050);
    await shot('practice');
    assert(await page.locator('.nb-ingame').isVisible());
    await click('#nb-exit-btn');
    await live();
    assert.equal(balance(),receipt.coins-30);
    assert.deepEqual(errors,[]);
    console.log('Ranked entry, revival choices, debit persisted after reload and 1.2x practice without rewards passed');
  }catch(e){
    if(page)await shot('failure').catch(()=>{});
    console.error(errors);throw e;
  }finally{
    await browser.close();await instance.close();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
