// Reuse the production scene for a portable visual check with no wallet, server or audio.
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const source=`
  import {BUILTIN_TRACKS,PERFORMANCE_PACKS} from './src/config/gameConfig';
  import {ConcertDeck} from './src/render/ConcertDeck';
  import {PerformancePreview} from './src/render/PerformancePreview';
  const canvas=document.querySelector('canvas'),status=document.querySelector('output');
  const deck=ConcertDeck.open();
  const st={equippedDecors:['club_spotlights','laser_grid','woofer_speaker','sunset_sails','golden_organ','eclipse_corona'],
    noteSkin:'classic_neon',heldLanes:[false,false,false],feverActive:false};
  const preview=deck && new PerformancePreview(deck);
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  function draw(){
    if(!preview || !deck.available){
      status.textContent='이 브라우저에서는 WebGL 2를 사용할 수 없어요.';
      return;
    }
    preview.paint(st,reduce.matches);
    requestAnimationFrame(draw);
  }
  function show(){
    const chosen=id=>document.querySelector('#'+id+' [aria-pressed=true]').value;
    const track=BUILTIN_TRACKS[Number(chosen('stage'))-1],pack=PERFORMANCE_PACKS[Number(chosen('pack'))];
    document.body.dataset.pack=pack.id;
    status.textContent=track.title+'  ·  '+track.bpm+' BPM';
    const combo=Number(chosen('level'));
    canvas.setAttribute('aria-label',document.querySelector('#pack [aria-pressed=true]').innerText+' '+combo+'콤보');
    delete canvas.dataset.ready;
    preview?.select(canvas,pack.id,track,combo);
  }
  document.querySelectorAll('button').forEach(button=>button.onclick=()=>{
    for(const b of button.parentNode.querySelectorAll('button'))b.setAttribute('aria-pressed',String(button===b));
    show();
  });
  show();draw();
`;
function group(id,name,options){
  return '<div role="group" aria-label="'+name+'" id="'+id+'">'+options.map(([val,text,active])=>
    '<button value="'+val+'" aria-pressed="'+!!active+'">'+text+'</button>').join('')+'</div>';
}
function build(out){
  const game=path.resolve(out,'build');
  const bundled=require('esbuild').buildSync({bundle:true,write:false,platform:'browser',format:'iife',
    stdin:{contents:source,loader:'ts',resolveDir:process.cwd()},minify:true,target:'es2022'});
  let script=bundled.outputFiles[0].text;
  for(const name of ['touring-stack','sunset-arena','eclipse-arena','concert-sets']){
    const asset='./art/'+name+'.png';
    assert(script.includes(asset),asset);
    script=script.replaceAll(asset,'data:image/png;base64,'+fs.readFileSync(path.join(game,asset)).toString('base64'));
  }
  const license=fs.readFileSync(path.join(process.cwd(),'node_modules/three/LICENSE'),'utf8');
  const file=path.join(out,'MADHAND-3D.html');
  const template=`<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<title>미친손 · 3D 공연 팩</title>
<style>
*{box-sizing:border-box}
body{margin:0;--accent:#ffd589;--lip:#ac6629;background:#070e1c;color:#eff6ff;font-family:system-ui,'Malgun Gothic',sans-serif;display:grid;min-height:100svh;place-items:center;word-break:keep-all}
body[data-pack=lumina_veil]{--accent:#71ffe4;--lip:#227375}
body[data-pack=polar_crown]{--accent:#ffb6e4;--lip:#964870}
main{width:min(100%,552px);padding:clamp(12px,4vw,24px);display:grid;gap:16px}
header{display:flex;align-items:center;justify-content:space-between;gap:6px}
b{font-style:italic;letter-spacing:-.7px;font-size:21px;font-weight:950}
b i{color:var(--accent);letter-spacing:-1px;padding-right:7px}
output{font-size:clamp(11px,3vw,14px);color:#d3e6ff;font-variant-numeric:tabular-nums;text-align:right}
canvas{width:100%;height:auto;display:block;border-radius:16px;box-shadow:0 0 0 1px #516486,0 6px 18px #010817}
div{display:flex;gap:6px}
button{min-width:0;flex:1;border:1px solid #486081;height:40px;color:#e4efff;border-radius:10px;cursor:pointer;font-weight:700;font-size:14px;white-space:nowrap;word-break:keep-all;padding:0 2px;background:linear-gradient(#394e6b,#1b2b48);box-shadow:0 3px #101932,0 5px #01040d,inset 0 1px #d6edff30}
button[aria-pressed=true]{background:linear-gradient(#fff9,var(--accent) 74%),var(--accent);color:#0c182e;border-color:var(--accent);box-shadow:0 3px var(--lip),0 5px #01040d}
button:active{transform:translateY(2px);box-shadow:inset 0 3px 8px #0004}
button:focus-visible{outline:2px solid white;outline-offset:4px}
#pack button{height:46px;font-size:clamp(11px,3.35vw,15px)}
#level button{font-size:12px}
#level button:first-child{flex:2}
p{margin:0;font-size:13px;color:#b0c3df;line-height:1.6}
@media(max-width:360px){main{gap:12px}b{font-size:16px}#level button{font-size:10px}}
</style><main><header><b><i>///</i>MADHAND</b><output></output></header>
${group('pack','3D 팩',[[0,'솔라 오빗',true],[1,'프리즘 피날레'],[2,'루미나 베일']])}
<canvas width="540" height="450"></canvas>
${group('level','콤보',[1,5,10,20,50,100].map(n=>[n,n===1?'PERFECT':n,n===100]))}
${group('stage','무대',[1,20,25].map(n=>[n,n+'단계',n===25]))}
<p>콤보 숫자를 눌러 빛기둥과 EQ를 비교해 보세요.<br>선택한 곡의 박자에 맞춘 무음 시연입니다.</p></main>
<!-- ${license} --><script>${script.replaceAll('</script','<'+String.fromCharCode(92)+'/script')}</script></html>`;
  fs.writeFileSync(file,template);
  return file;
}
module.exports=async function verify(browser,out){
  const file=build(out);
  const test=await browser.newPage({viewport:{width:440,height:836},locale:'ko-KR'});
  try {
    const faults=[];
    test.on('pageerror',e=>faults.push(e.message));
    test.on('console',m=>{if(m.type()==='error')faults.push(m.text())});
    await test.route(/^https?:/,r=>{faults.push('external request');return r.abort()});
    await test.goto(pathToFileURL(file).href);
    await test.locator('canvas[data-ready=true]').waitFor({timeout:10000});
    await test.waitForTimeout(500);
    await test.screenshot({path:path.join(out,'portable-solar.png')});
    await test.setViewportSize({width:320,height:660});
    await test.locator('#pack button').nth(1).click();
    await test.locator('#level button').first().click();
    for(const step of [1,20,25]){
      await test.locator('#stage button[value="'+step+'"]').click();
      await test.locator('canvas[data-ready=true]').waitFor({timeout:10000});
    }
    assert.equal(await test.locator('body').getAttribute('data-pack'),'polar_crown');
    assert(!(await test.evaluate(()=>[...document.querySelectorAll('button,body')].some(el=>el.scrollWidth>el.clientWidth+1))));
    await test.screenshot({path:path.join(out,'portable-polar.png')});
    await test.locator('#pack button').last().click();
    await test.locator('#level button').last().click();
    await test.locator('canvas[data-ready=true]').waitFor({timeout:10000});
    assert.equal(await test.locator('body').getAttribute('data-pack'),'lumina_veil');
    await test.screenshot({path:path.join(out,'portable-veil.png')});
    assert.deepEqual(faults,[]);
    console.log('Standalone production 3D preview passed offline at stages 1, 20, 25.');
  }finally{await test.close()}
};
