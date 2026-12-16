// Inject a verified session only into a disposable test page or in-memory league.
async function useTestAccount(page,league,existing) {
  let token;
  if(league) {
    const {Accounts}=await import('../server/accounts.mjs');
    const {randomUUID}=require('node:crypto');
    const accounts=new Accounts(league);
    token=accounts.issue({provider:'APPLE',subject:randomUUID()}).token;
    accounts.handle(token,{action:'auth.nickname',name:'연주자',legacy:existing?.token});
    if(existing) existing.token=token;
  } else {
    token='e'.repeat(64);
    await page.route('**/api/league',route=>{
      const req=route.request();
      const restore=req.method()==='POST' && req.postDataJSON()?.action==='auth.restore';
      return route.fulfill({headers:{'Access-Control-Allow-Origin':'https://appassets.androidplatform.net',
        'Access-Control-Allow-Headers':'content-type,authorization','Access-Control-Allow-Methods':'POST,OPTIONS'},
        json:restore?{ok:true,userId:'qa',nickname:'연주자',provider:'APPLE'}:{ok:false,error:'unavailable'}});
    });
  }
  await page.addInitScript(value=>{
    localStorage.setItem('madhand.access.1','seen');
    localStorage.setItem('madhand.session.v2',value);
  },token);
}
// Seed pre-migration records directly without reintroducing a registration action.
function legacyPlayer(db,name,now=Date.now()) {
  const {randomBytes,createHash}=require('node:crypto');
  const token=randomBytes(32).toString('hex');
  db.tick(now);
  const id=db.createMember(name,now,createHash('sha256').update(token).digest('hex'));
  return {id,token};
}
module.exports={useTestAccount,legacyPlayer};
