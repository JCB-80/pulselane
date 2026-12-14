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
  db.grantVerified(user.id,'test-sub','vip_monthly',Date.now()+86400000,Date.now(),5900);
  db.grantVerified(user.id,'test-ad','rewarded_ad');
  const origin='http://127.0.0.1:'+instance.app.httpServer.address().port;
  const browser=await chromium.launch({headless:true,executablePath:process.env.NEON_CHROME_EXECUTABLE});
  let page;
  const errors=[];
  const shot=async name=>{
    await page.waitForTimeout(100);
    await page.screenshot({path:path.join(shots,name+'.png'),scale: /-(320|390)$/.test(name)?'css':'device'});
  };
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
    const issues=[];
    async function checkPanel(name,scroll=false) {
      const panel=page.locator('.nb-panel:visible');
      await panel.waitFor();
      const faults=await panel.evaluate((panel,scroll)=>{
        const errors=[];
        const body=panel.querySelector('.nb-menu-body'),head=panel.querySelector('.nb-menu-head');
        const rect=node=>node.getBoundingClientRect();
        const outer=rect(panel),header=rect(head);
        if(scroll)body.scrollTop=body.scrollHeight;
        if(rect(head).top!==header.top || header.top<outer.top || outer.bottom>innerHeight ||
           outer.top<0 || header.bottom>rect(body).top+1)errors.push('header or panel clipping');
        for(const n of panel.querySelectorAll('.nb-menu-head, h3, .nb-menu-body, .nb-btn, .nb-practice label, .nb-shop-name, .nb-league-brief, .nb-fx-header')){
          if(!n.clientWidth)continue;
          if(n.scrollWidth>n.clientWidth+2)errors.push(n.id||n.className+' '+n.textContent.trim().slice(0,24));
        }
        if(document.querySelector('#hud-root > .nb-strike'))errors.push('orphaned light');
        return errors;
      },scroll);
      if(faults.length)issues.push([name,faults]);
      await shot(name);
    }
    for(const [w,h] of [[320,568],[390,844]]){
      await page.setViewportSize({width:w,height:h});
      for(const [key,id] of [['auth','auth'],['settings','settings'],['pass','pass'],['shop','shop'],['skin','skin'],['rank','rank']]){
        await click('#nb-'+id+'-btn');
        if(key==='skin')await click('#nb-dtab-decors');
        await checkPanel(key+'-'+w);
        if(key==='skin'){
          for(const tab of ['notes','effects','sounds']){
            await click('#nb-dtab-'+tab);
            await checkPanel(tab+'-'+w);
            if(tab==='notes') {
              assert.equal(await page.locator('canvas[data-sample]').count(),7);
              assert.equal(await page.locator('[data-nskin]:enabled').count(),6);
              await checkPanel('notes-end-'+w,true);
            }
          }
        }
        if(key==='rank'){
          await page.locator('.nb-league summary').nth(1).click();
          await checkPanel('mail-'+w,true);
          await page.locator('.nb-league summary').last().click();
          await page.locator('#nb-loop-b').fill('2');
          assert(await page.locator('#nb-loop-start').isDisabled());
          await page.locator('#nb-loop-b').fill('54');
          assert(await page.locator('#nb-loop-start').isEnabled());
          await page.locator('#nb-loop-rate').selectOption('1.2');
          await checkPanel('practice-controls-'+w,true);
        }
        if(key==='shop')await checkPanel('shop-end-'+w,true);
        await click(key==='skin'?'#nb-close-studio':'#nb-modal-close');
      }
    }
    console.log('Menu layout issues:',JSON.stringify(issues));
    await page.setViewportSize({width:360,height:780});
    await click('#nb-server-rank-banner');
    await page.locator('.nb-league-list .me').waitFor();
    assert.match(await page.locator('.nb-league-hero').innerText(),/브론즈/);
    assert.match(await page.locator('.nb-league-brief').last().innerText(),/다음 최대 \+7 코인/);
    await shot('standings');
    await page.locator('.nb-league summary').first().click();
    assert.match(await page.locator('.nb-league').innerText(),/정확도 85% 이상/);
    assert.match(await page.locator('.nb-league').innerText(),/60·120·200·300·400 코인/);
    await shot('rules');
    await click('#nb-modal-close');
    await live();
    await click('#nb-shop-btn');
    assert.match(await page.locator('.nb-offers').innerText(),/2% 적용 중/);
    await click('.nb-offers summary');
    assert.match(await page.locator('.nb-offers').innerText(),/30,000원 이상 6%/);
    await shot('shop');
    assert.equal(await page.locator('[data-buy-item]').count(),0);
    await click('#nb-modal-close');
    await click('#nb-play-btn');
    await page.waitForFunction(()=>document.querySelector('.nb-run-mode')?.textContent==='시즌 랭킹');
    await page.locator('.nb-chance-key').waitFor();
    await shot('chance');
    await page.locator('#nb-revive-coin:enabled').waitFor();
    assert.match(await page.locator('.nb-life-info').innerText(),/코인 보상은 0개/);
    assert.match(await page.locator('#nb-revive-coin').innerText(),/14 코인/);
    assert.match(await page.locator('#nb-revive-ad').innerText(),/4 코인/);
    assert.equal(await page.locator('#nb-revive-vip:enabled').count(),1);
    await shot('revive');
    await click('#nb-revive-coin');
    await page.locator('.nb-ingame:not(.nb-hidden)').waitFor();
    await page.reload({waitUntil:'networkidle'});
    await live();
    const balance=()=>db.handle(user.token,{action:'status'}).coins;
    assert.equal(balance(),receipt.coins-14);
    await page.setViewportSize({width:320,height:568});
    await click('#nb-rank-btn');
    await page.locator('.nb-league summary').last().click();
    await page.locator('#nb-loop-b').fill('4');
    await page.locator('#nb-loop-rate').selectOption('1.2');
    await page.locator('#nb-loop-start').scrollIntoViewIfNeeded();
    const gripGap=await page.locator('.nb-wave').evaluate(el=>{
      const [a,b]=el.querySelectorAll('input');
      const aBox=a.getBoundingClientRect(),bBox=b.getBoundingClientRect();
      return bBox.left+(bBox.width-16)*b.value/b.max-(aBox.left+16+(aBox.width-16)*a.value/a.max);
    });
    assert(gripGap>0,'short loop handles must not overlap');
    await shot('loop');
    await click('#nb-loop-start');
    await page.waitForFunction(()=>document.querySelector('.nb-run-mode')?.textContent.includes('구간 연습'));
    await page.waitForTimeout(4050);
    await shot('practice');
    assert(await page.locator('.nb-ingame').isVisible());
    await click('#nb-exit-btn');
    await live();
    assert.equal(balance(),receipt.coins-14);
    // Continue on the same isolated account. The test clock advances through the measured charts.
    let when=Date.now()-Math.ceil(1000*songs.slice(1,24).reduce((sum,s)=>sum+s.seconds,0))-5000;
    for(const song of songs.slice(1,24)){
      const run=db.handle(user.token,{action:'start',mode:song.stage>20?'HARDCORE':'STAGE_TOUR',
        stage:song.stage,track:song.id,notes:song.notes.length},when).run;
      when+=Math.ceil(1000*song.seconds);
      db.handle(user.token,{action:'finish',run,events:song.notes.flatMap(n=>[[n.id,n.id%19-8],
        ...(n.kind==='HOLD'?[[-n.id,0]]:[])])},when);
    }
    db.grantVerified(user.id,'sample-pack-1','nb_gems_5000',0,Date.now(),19000);
    db.grantVerified(user.id,'sample-pack-2','nb_gems_2000',0,Date.now(),8900);
    await page.evaluate(()=>localStorage.setItem('neon_bounce_overdrive_save_v1',JSON.stringify({
      clearedStages:Array.from({length:24},(_,i)=>i+1),gems:1030})));
    await page.reload({waitUntil:'networkidle'});
    await live();
    await click('[data-mode="HARDCORE"]');
    await click('#nb-rank-btn');
    await checkPanel('rank-25');
    await click('#nb-modal-close');
    await click('#nb-play-btn');
    await page.locator('#nb-revive-coin:enabled').waitFor();
    assert.match(await page.locator('#nb-revive-coin').innerText(),/2,698 코인/);
    assert.match(await page.locator('.nb-life-actions').innerText(),/6% 할인/);
    await shot('revive-25');
    await click('#nb-revive-stop');
    await page.locator('#nb-res-retry').waitFor();
    await page.waitForTimeout(900);
    await shot('result-25');
    assert.deepEqual(errors,[]);
    assert.deepEqual(issues,[]);
    console.log('Ranked entry, revival choices, debit persisted after reload and 1.2x practice without rewards passed');
  }catch(e){
    if(page)await shot('failure').catch(()=>{});
    console.error(errors);throw e;
  }finally{
    await browser.close();await instance.close();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
