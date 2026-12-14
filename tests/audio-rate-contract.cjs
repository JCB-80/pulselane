/* Compare the same imported recording decoded at two device sample rates. */
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const { BUILTIN_TRACKS }=require('../src/config/gameConfig.ts');
const { generateSekaiChartFromAudio }=require('../src/gameplay/SekaiChart.ts');
const intro=BUILTIN_TRACKS[0];
const score=require('../src/audio/songBeats.json')[intro.id];
assert.equal(intro.bpm,72);
assert.equal(intro.title,'Hydro Drive');
assert(Math.abs(score.tempo*intro.speedMult-72)<.001);
if(intro.audioUrl.endsWith('.ogg')) assert.equal(intro.speedMult,1,'mastered intro plays at normal speed');
assert(!/^\s*\d/.test(intro.title));
function generate(rate,channels) {
  const raw=cp.execFileSync(process.env.NEON_FFMPEG || 'ffmpeg',['-v','error','-threads','1','-i','public/'+intro.audioUrl,
    '-ac',String(channels),'-ar',String(rate),'-f','s16le','pipe:1'],{maxBuffer:64000000});
  const samples=new Int16Array(raw.buffer,raw.byteOffset,raw.byteLength/2);
  const duration=samples.length/rate/channels;
  assert(Math.abs(duration-intro.durationSec)<.04);
  const chart=generateSekaiChartFromAudio({duration},intro.difficulty,intro.seed,1,score.grid,intro.speedMult);
  const beats=score.grid.filter(([ms,accent],i)=>i>=8 && i%4===0 && accent>=20 && ms/1000<=duration-.55);
  assert(chart.length>100,'complete song including last verse');
  assert.equal(chart.length,beats.length);
  const first=chart[0].timeSec/intro.speedMult;
  assert(first>=3.2 && first<5);
  for (const [i,n] of chart.entries()) {
    assert.equal(n.kind,'TAP');
    assert.equal(n.chordCount,1);
    assert.equal(n.timeSec,beats[i][0]/1000);
    if(i)assert((n.timeSec-chart[i-1].timeSec)/intro.speedMult>1.48);
    const start=Math.round(n.timeSec*rate);
    let peak=0;
    for(let offset=0;offset<rate*.09;offset+=2)peak=Math.max(peak,Math.abs(samples[(start+offset)*channels]));
    assert(peak>32,'no audio under note '+n.id);
  }
  return chart;
}
const at441=generate(44100,2), at480=generate(48000,1);
assert.deepEqual(at441,at480,'44.1 and 48 kHz must have identical bars and lanes');
console.log('Hydro Drive full chart passed',at441.length,'notes at 44.1 and 48 kHz');
