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
  const content=[local,online,seasonOffers(snapshot),seasonOffers(null),practiceControls(track,90),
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
