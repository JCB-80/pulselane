import assert from 'node:assert/strict';
import {League} from '../server/league.mjs';
import {songs} from '../server/score-check.mjs';
import {DAY,EPOCH} from '../src/gameplay/LeagueRules.ts';

let now=EPOCH+30000;
const db=new League(':memory:');
const player=db.handle('',{action:'join',name:'Balance'},now);
const bystander=db.handle('',{action:'join',name:'No clears'},now);
const send=body=>db.handle(player.token,body,now);
const status=()=>send({action:'status'});
const pay=(name,amount,owner=player)=>db.grantVerified(owner.id,name,'nb_gems_2000',0,now,amount);
function start(n) {
  const song=songs[n-1];
  return send({action:'start',mode:n<21?'STAGE_TOUR':'HARDCORE',stage:n,notes:song.notes.length,track:song.id}).run;
}
function finish(n,grade=0) {
  const run=start(n),song=songs[n-1];
  now+=Math.ceil(song.seconds*1000);
  const events=song.notes.flatMap(note=>[[note.id,grade+note.id%3],...(note.kind==='HOLD'?[[-note.id,0]]:[])]);
  return send({action:'finish',run,events});
}
try {
  const weak=finish(1,72); // all GREAT, combo alone does not grant accuracy
  assert.equal(weak.precision,70);
  assert.equal(weak.accuracy,'fc');
  assert.equal(weak.earned,0);
  assert.equal(weak.reason,'accuracy');
  assert.equal(weak.highest,1);
  now+=DAY;
  for(let stage=1;stage<=5;stage++)for(let i=0;i<5;i++)finish(stage);
  assert.equal(status().coins,400);
  now+=DAY;
  assert.equal(finish(5).earned,0);
  assert.equal(finish(1).coins,400);
  assert.equal(finish(6).earned,120);
  for(let stage=7;stage<=24;stage++)finish(stage);
  assert.equal(status().discount,0);
  const coins=status().coins;
  const run=start(25),events=[[1,1000],[2,1000],[0,1000]];
  now+=12000;
  const body={run,turn:1,events};
  const quote=()=>send({...body,action:'quote'});
  assert.equal(quote().options.coin.cost,2870);
  assert.throws(()=>send({action:'status',seasonKrw:99999}),/server_owned/);
  assert.throws(()=>send({...body,action:'quote',discount:6}),/server_owned/);
  assert.throws(()=>db.grantVerified(player.id,'ad-spend','rewarded_ad',0,now,10000));
  assert.throws(()=>pay('invalid',-1));
  assert.equal(pay('order1',8900),true);
  assert.equal(pay('order1',8900),false);
  assert.equal(status().discount,2);
  assert.equal(pay('order2',8900),true);
  assert.equal(status().discount,4);
  pay('order3',8900);pay('order4',8900);
  assert.equal(quote().discount,6);
  assert.equal(quote().options.coin.cost,2698);
  assert.equal(quote().options.coin.saved,172);
  assert.equal(quote().options.ad.cost,718);
  assert.equal(quote().options.vip.cost,0);
  assert.equal(status().coins,coins);
  assert.equal(db.refundVerifiedSpend(player.id,'order4',now),true);
  assert.equal(db.refundVerifiedSpend(player.id,'order4',now),false);
  assert.equal(status().discount,4);
  const debit={...body,action:'revive',method:'coin',quotedCost:2698};
  assert.throws(()=>send(debit),/price_changed/);
  assert.equal(status().coins,coins);
  debit.quotedCost=2756;
  const resumed=send(debit);
  assert.deepEqual(send(debit),resumed);
  assert.equal(status().coins,coins-2756);
  now+=Math.ceil(songs[24].seconds*1000);
  const rest=songs[24].notes.slice(2).flatMap(note=>[[note.id,note.id%3],...(note.kind==='HOLD'?[[-note.id,0]]:[])]);
  const cleared=send({action:'finish',run,events:[...events,...rest]});
  assert.equal(cleared.earned,0);
  assert.equal(cleared.reason,'revived');
  assert.equal(cleared.highest,25);
  assert.equal(finish(25).earned,3075,'same second daily AP payout regardless of spending');
  pay('no-clear',8900,bystander);
  now=EPOCH+28*DAY;
  assert.equal(status().discount,0);
  assert.equal(db.handle(bystander.token,{action:'status'},now).discount,0);
  pay('next-season',8900);
  db.refundVerifiedSpend(player.id,'order1',now);
  assert.equal(status().discount,2,'old refunds do not affect a new season');
  console.log('Verified accuracy, starter limits across days, progression, spend tiers, refunds, expiry and no duplicate debits.');
} finally {db.close();}

// Follow all 25 real charts in one day on a fresh account. Aim for the 90–94.9% band
// without a combo bonus. No replay income, VIP or ads are available in this route.
function campaign(reviveEvery) {
  const game=new League(':memory:');
  let time=EPOCH+60000;
  const account=game.handle('',{action:'join',name:'Tour'},time);
  const post=body=>game.handle(account.token,body,time);
  let fees=0,earned=0;
  try {
    for(const song of songs) {
      const stage=song.stage;
      const run=post({action:'start',stage,mode:stage>20?'HARDCORE':'STAGE_TOUR',
        track:song.id,notes:song.notes.length}).run;
      const useRevive=reviveEvery>0 && stage%reviveEvery===0;
      const events=[];
      if(useRevive){
        time+=10000;
        events.push([1,1000],[2,1000],[0,1000]);
        const body={run,events,turn:1};
        const offer=post({...body,action:'quote'}).options.coin;
        assert(offer.allowed,'Insufficient coins at stage '+stage);
        fees+=post({...body,action:'revive',method:'coin',quotedCost:offer.cost}).cost;
      }
      for(const note of song.notes.slice(useRevive?2:0)){
        const hold=note.kind==='HOLD';
        events.push([note.id,!hold && note.id%7===0 ? 101 : note.id%19-9]);
        if(hold)events.push([-note.id,0]);
      }
      time+=Math.ceil(song.seconds*1000);
      const result=post({action:'finish',run,events});
      assert.equal(result.highest,stage);
      assert.equal(result.accuracy,'clear');
      assert.equal(result.reason,useRevive?'revived':'paid');
      if(!useRevive)assert(result.precision>=90 && result.precision<95);
      earned+=result.earned;
      assert.equal(result.coins,earned-fees);
    }
    return [earned,fees,post({action:'status'}).coins];
  } finally {game.close();}
}
assert.deepEqual(campaign(0),[10380,0,10380]);
assert.deepEqual(campaign(3),[7000,4732,2268]);
console.log('Unpaid 25-stage campaign with zero and eight revivals passed.');
