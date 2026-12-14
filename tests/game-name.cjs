const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {readFileSync}=require('node:fs');
const {registerHooks}=require('node:module');

if(process.argv[2]){
  const [language,resource,expected,logo]=process.argv.slice(2);
  registerHooks({resolve(id,ctx,next){
    return next(id==='../i18n/i18n'?id+'.ts':id,ctx);
  }});
  global.window={location:{search:'?lang='+language}};
  const {GAME_NAME,LANG,APP_TITLE}=require('../src/i18n/i18n.ts');
  const {wordmark}=require('../src/ui/ConsoleControls.ts');
  assert.equal(LANG,language);
  assert.equal(GAME_NAME,expected);
  assert.equal(APP_TITLE,expected);
  assert.equal(wordmark().replace(/<[^>]*>/g,''),logo);
  const strings=readFileSync('ios/App/'+language+'.lproj/InfoPlist.strings','utf8');
  assert.equal(strings.match(/"CFBundleDisplayName" = "([^"]+)";/)[1],expected);
  const xml=readFileSync('android/app/src/main/res/'+resource+'/strings.xml','utf8');
  assert.equal(xml.match(/<string name="app_name">([^<]*)<\/string>/)[1],expected);
  console.log(language,expected,'iOS and Android title, logo',logo);
}else{
  for(const entry of [['ko','values-ko','미친손','미친손'],['en','values','MADHAND','MADHAND'],['ja','values-ja','MADHAND','マッドハンド']]){
    const result=spawnSync(process.execPath,[__filename,...entry],{stdio:'inherit'});
    assert.equal(result.status,0);
  }
}
