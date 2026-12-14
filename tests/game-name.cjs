const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {readFileSync}=require('node:fs');
const {registerHooks}=require('node:module');

if(process.argv[2]){
  const [language,resource,expected]=process.argv.slice(2);
  registerHooks({resolve(id,ctx,next){
    return next(id==='../i18n/i18n'?id+'.ts':id,ctx);
  }});
  global.window={location:{search:'?lang='+language}};
  const {GAME_NAME,LANG}=require('../src/i18n/i18n.ts');
  const {wordmark}=require('../src/ui/ConsoleControls.ts');
  assert.equal(LANG,language);
  assert.equal(GAME_NAME,expected);
  assert.equal(wordmark().replace(/<[^>]*>/g,''),'MADHAND');
  const xml=readFileSync('android/app/src/main/res/'+resource+'/strings.xml','utf8');
  assert.equal(xml.match(/<string name="app_name">([^<]*)<\/string>/)[1],expected);
  console.log(language,expected,'title and Android label, MADHAND in-game');
}else{
  for(const entry of [['ko','values-ko','미친손'],['en','values','MADHAND'],['ja','values-ja','MADHAND']]){
    const result=spawnSync(process.execPath,[__filename,...entry],{stdio:'inherit'});
    assert.equal(result.status,0);
  }
}
