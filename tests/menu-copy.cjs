// Run the actual menu string generators for each locale without network or player storage.
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {registerHooks} = require('node:module');
const language = process.argv[2];

if (!language) {
  for (const lang of ['ko','en','ja']) {
    const result = spawnSync(process.execPath,[__filename, lang],{stdio:'inherit'});
    assert.equal(result.status,0,lang);
  }
} else {
  registerHooks({load(url,ctx,next) {
    if (url.endsWith('.json')) return next(url,{...ctx,importAttributes:{type:'json'}});
    // StageTourMode uses a constructor parameter property, which Node cannot strip.
    if (!url.endsWith('/StageTourMode.ts')) return next(url,ctx);
    const ts=require('typescript');
    const source=require('node:fs').readFileSync(new URL(url),'utf8');
    return {shortCircuit:true,format:'module',source:ts.transpileModule(source,{
      compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
    }).outputText};
  },resolve(id,ctx,next){
    return next(id.startsWith('.') && ctx.parentURL?.endsWith('.ts') && !/\.\w+$/.test(id) ? id+'.ts' : id,ctx);
  }});
  global.window={location:{search:'?lang='+language}};
  global.document={documentElement:{dataset:{}}};
  const {leaguePanel,seasonOffers}=require('../src/ui/LeaguePanel.ts');
  const {practiceControls}=require('../src/ui/PracticeControls.ts');
  const {failureHint}=require('../src/gameplay/InputFeedback.ts');
  const {BUILTIN_TRACKS,SEASON_PASS_TIERS}=require('../src/config/gameConfig.ts');
  const {titleMark,jacket,profileChoices,stageBackdrop}=require('../src/ui/RecordArt.ts');
  const {catalog,departmentLinks}=require('../src/ui/Storefront.ts');
  const {IAP_PRODUCTS}=require('../src/config/gameConfig.ts');
  const fresh={firstGemPurchaseDone:false,adFreePass:false,seasonPassPremium:false};
  const packs=catalog('packs',fresh,true,false);
  const gems=catalog('gems',fresh,true,false);
  const studio=departmentLinks();
  assert.equal((studio.match(/data-department=/g)||[]).length,5);
  assert.match(studio,/id="mh-open-studio"/);
  assert.doesNotMatch(studio,/data-buy-iap|Google Play|₩/);
  assert.equal((packs.match(/data-buy-iap/g)||[]).length,2);
  assert.equal((gems.match(/data-buy-iap/g)||[]).length,4);
  assert.equal((gems.match(/mh-gem-event/g)||[]).length,1);
  assert.doesNotMatch(catalog('gems',{...fresh,firstGemPurchaseDone:true},true,false),/mh-gem-event/);
  for(const p of IAP_PRODUCTS) {
    const shelf=p.kind==='GEM_PACK'?'gems':'packs';
    const sku='data-buy-iap="'+p.sku+'"';
    assert.equal((packs+gems).split(sku).length,2);
    for(const [connected,pending] of [[false,false],[true,true],[true,false]]) {
      const row=catalog(shelf,fresh,connected,pending).split(sku)[1].split('>')[0];
      assert.equal(row.includes('disabled'),pending || !connected);
    }
    if(shelf==='gems')assert(gems.includes('+ '+p.gems.toLocaleString()));
  }
  assert.match(catalog('packs',{...fresh,adFreePass:true},true,false),/data-buy-iap="nb_remove_ads_forever"[^>]*disabled/);
  const covers=BUILTIN_TRACKS.map(t=>jacket(t.stageNo).match(/style="([^"]+)"/)[1]);
  assert.equal(new Set(covers).size,25);
  assert.equal(covers[0],'--x:0%;--y:0%');
  assert.equal(covers[24],'--x:100%;--y:100%');
  for (const track of BUILTIN_TRACKS) {
    const id=track.stageNo;
    assert.equal(stageBackdrop(id).match(/style="([^"]+)"/)[1],covers[id-1]);
    for(const thumb of [false,true]) assert.ok(jacket(id,thumb).includes('data-stage="'+id+'"'));
  }
  assert.match(profileChoices(true),/<summary class="nb-btn">/);
  assert.doesNotMatch(profileChoices(false),/<summary/);
  assert.match(titleMark(),/class="mh-logo"/);
  if(language==='ja')assert.match(titleMark(),/マッドハンド/);
  assert.equal((profileChoices(true).match(/data-first-login=/g)||[]).length,3);
  assert.match(studio,/class="mh-goods mh-prop"/);
  if(language==='en')assert.match(studio,/aria-label="Open studio"/);
  console.log(language,'25 jackets, 5 departments, 6 offers, ownership, bonus and pending states passed');
  const {premiumReward}=require('../src/i18n/shop.ts');
  const root={querySelector:q=>q==='#nb-loop-start'?null:{},querySelectorAll:()=>[]};
  const {setTrackLoading}=require('../src/ui/TrackLoading.ts');
  const menuDocument=global.document;
  let visible;
  global.document={
    getElementById:id=>visible?.id===id?visible:null,
    createElement:()=>({remove(){visible=undefined},setAttribute(k,v){this[k]=v}})
  };
  const stage={appendChild(el){assert(!visible);visible=el}};
  const label={ko:'곡 불러오는 중…',en:'Loading track…',ja:'曲を読み込み中…'};
  for(const track of BUILTIN_TRACKS){
    setTrackLoading(stage,true,track);
    setTrackLoading(stage,true,track);
    assert.equal(visible.role,'status');
    assert(visible.innerHTML.includes(label[language]));
    assert(visible.innerHTML.includes('ST.'+String(track.stageNo).padStart(2,'0')+' · '+track.bpm+' BPM'));
    assert(visible.innerHTML.includes(track.title.replaceAll('&','&amp;')));
    assert.equal((visible.innerHTML.match(/<i><\/i>/g)||[]).length,3);
    setTrackLoading(stage,false);
    assert.equal(visible,undefined);
  }
  global.document=menuDocument;
  console.log(language,'25 track loading states and dismissal passed');
  const track=BUILTIN_TRACKS[0];
  const snapshot={highest:1,total:1,season:1,locked:false,rank:1,coins:31,tier:0,rating:2031,
    end:Date.UTC(2027,0,11),top:[],picks:[1],clears:{1:1},tickets:3,mail:[{week:1,tier:0,tickets:3}],
    discount:2,vip:true,vipLeft:1,pass:true,seasonClears:5,practice:false};
  leaguePanel(root,null,track,{},true,[],{});
  const local=root.innerHTML;
  leaguePanel(root,snapshot,track,{},true,[],{});
  const online=root.innerHTML;
  const content=[packs,gems,studio,titleMark(),profileChoices(true),local,online,seasonOffers(snapshot),seasonOffers(null),practiceControls(track,90),
    ...SEASON_PASS_TIERS.map(premiumReward),...['UNPLAYED','FAST','LATE','HOLD_RELEASE'].map(failureHint)].join(' ');
  assert(!/undefined|NaN|\[object Object\]/.test(content));
  const rules={ko:'정확도별 지급률',en:'Accuracy and payout',ja:'精度と支給率'};
  assert.equal(online.split(rules[language]).length,2,'reward table must appear exactly once');
  if(language!=='ko') assert.doesNotMatch(content,/[가-힣]/);
  else {
    assert.match(online,/다음 최대 \+7 코인/);
    assert.match(online,/60·120·200·300·400 코인/);
    assert.doesNotMatch(local,/시즌 서버 미연결/);
  }
  console.log(language,'local records, seasons, practice, pass and miss labels passed');
}
