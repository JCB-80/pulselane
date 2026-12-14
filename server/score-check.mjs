import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { BUILTIN_TRACKS } from '../src/config/gameConfig.ts';
import { evaluateSekaiTiming, generateSekaiChartFromAudio } from '../src/gameplay/SekaiChart.ts';
import { accuracyPercent, beatGuard } from '../src/gameplay/LeagueRules.ts';
const require = createRequire(import.meta.url);
const maps = {...require('../src/audio/songBeats.json'),...require('../src/audio/hardcoreBeats.json')};
export function check(condition, code='invalid_input') {
  if (!condition) throw Object.assign(new Error(code), { code, clientError:true });
}
export const hash = value => createHash('sha256').update(value).digest('hex');
export const songs = BUILTIN_TRACKS.map(track=>{
  const {grid,sha256} = maps[track.id];
  const notes = generateSekaiChartFromAudio({duration:track.durationSec},track.difficulty,track.seed,
    track.stageNo,grid,track.speedMult);
  return {id:track.id,stage:track.stageNo,notes,speed:track.speedMult,seconds:track.durationSec/track.speedMult,
    version:hash(JSON.stringify([sha256,track.speedMult,notes]))};
});

// An event is [head ID, signed timing error in ms]. A negative ID is the end of a
// held note, zero is the one recovery tap. A missed note uses 1000 as a sentinel.
export function verifyPlay(run, events, now, finishing) {
  const song = songs[run.stage-1];
  check(song?.version===run.version,'song_changed');
  check(Array.isArray(events) && events.length>0 && events.length<=2*song.notes.length+1,'invalid_length');
  const elapsed=(now-run.start)/1000;
  check(elapsed<=song.seconds+600,'expired');
  if (finishing) check(elapsed>=song.seconds-Math.min(1,song.seconds*.01),'too_early');
  const guard={shield:1,streak:0,used:false};
  const seen=new Set(), tails=new Set(), offsets=new Set();
  let chance=false, lost=false, deaths=0, last=0, ap=true, fc=true, points=0;
  const counts={PERFECT:0,GREAT:0,GOOD:0,BAD:0,MISS:0};
  let judged=0;
  for (let i=0;i<events.length;i++) {
    const e=events[i];
    check(Array.isArray(e) && e.length===2 && e.every(Number.isSafeInteger),'invalid_event');
    const [id,delta]=e;
    check(!lost && !seen.has(id) && (Math.abs(delta)<=165 || delta===1000),'duplicate_or_invalid_note');
    seen.add(id);
    if (chance) {
      check(id===0,'chance_required');
      chance=false;
      lost=Math.abs(delta)>53;
    } else {
      const note=song.notes[Math.abs(id)-1];
      check(note,'unknown_note');
      let grade;
      if (id<0) {
        check(tails.delete(-id) && (delta===0 || delta===1000),'invalid_hold');
        grade=delta===0?'PERFECT':'MISS';
      } else {
        const target=note.timeSec/song.speed;
        check(target<=elapsed+.3 && target>=last-.4,'bad_timing');
        last=Math.max(last,target);
        offsets.add(delta);
        const judged=evaluateSekaiTiming(Math.abs(delta));
        grade=judged.grade;
        if (note.kind==='HOLD' && judged.keepsCombo) tails.add(id);
      }
      counts[grade]++;
      judged++;
      if (grade!=='PERFECT') ap=false;
      if (grade!=='PERFECT' && grade!=='GREAT') fc=false;
      points+=({PERFECT:1000,GREAT:700,GOOD:500,BAD:0,MISS:0})[grade];
      const action=beatGuard(guard,grade);
      chance=action==='chance';
      lost=action==='death';
    }
    if (lost) {
      const paid=run.debits[deaths++];
      if (paid) {
        // The same input prefix must be present after continuing. A retry cannot erase a miss.
        check(paid.proof===hash(JSON.stringify(events.slice(0,i+1))),'invalid_checkpoint');
        lost=false;
      }
    }
  }
  check(!chance && deaths===run.debits.length+(finishing?0:1) && lost!==finishing,'invalid_lives');
  if (finishing) {
    check(!tails.size && song.notes.every(n=>seen.has(n.id)),'incomplete_chart');
    check(offsets.size>1,'constant_timing');
  }
  const precision=accuracyPercent(counts.PERFECT,counts.GREAT,counts.GOOD,judged);
  return {accuracy:ap?'ap':fc?'fc':'clear',precision,points,proof:hash(JSON.stringify(events))};
}
