const assert = require('node:assert/strict');
const {BASE_COINS, beatGuard, reward, settleCoins, reviveCost, tierFor, rankPlayers, dailyPicks,
  seasonAt, accuracyPercent, skillRate, reviveDiscount, starterLimit} = require('../src/gameplay/LeagueRules.ts');
assert.equal(BASE_COINS.length,25);
assert.deepEqual([1,5,6,12,18,20,22,25].map(s=>[1,2,3].map(r=>reviveCost(s,r))),
 [[14,22,32],[42,66,96],[56,88,128],[231,363,528],[644,1012,1472],[896,1408,2048],[1330,2090,3040],[2870,4510,6560]]);
assert.equal(reviveCost(1,1,'ad'),4);
assert.throws(()=>reviveCost(1,4));
assert.throws(()=>reviveCost(26,1));
assert.throws(()=>reward(1,0,'clear',false));
assert.deepEqual([1,2,3,4,11].map(n=>reward(1,n,'clear',false)),[20,5,2,0,0]);
assert.deepEqual([1,2,3,4,11].map(n=>reward(25,n,'clear',false)),[4100,2050,1025,0,0]);
assert.equal(reward(25,1,'ap',true),9225);
assert.equal(reward(25,1,'fc',false),4920);
assert.equal(reward(25,2,'ap',true),3075,'daily pick cannot multiply a replay');
assert.equal(reward(25,11,'ap',true),0);
assert.deepEqual([0,84.9,85,89.9,90,94.9,95,97.9,98,100].map(skillRate),[0,0,20,20,50,50,80,80,100,100]);
assert.equal(accuracyPercent(8,1,1,11),82.7);
assert.deepEqual([0,1,9999,10000,29999,30000,999999].map(reviveDiscount),[0,2,2,4,4,6,6]);
assert.deepEqual([1,2,3,4,5,6].map(starterLimit),[60,120,200,300,400,null]);
for(let i=1;i<=25;i++){
 const base=BASE_COINS[i-1];
 if(i>1)assert(base>BASE_COINS[i-2]);
 for(const turn of [1,2,3]) {
   const full=reviveCost(i,turn);
   for(const discount of [0,2,4,6]){
     assert.equal(reviveCost(i,turn,'vip',discount),0);
     assert.equal(reviveCost(i,turn,'ad',discount),Math.ceil(full/4));
     assert.equal(reviveCost(i,turn,'coin',discount),full-Math.floor(full*discount/100));
   }
 }
 assert.equal(settleCoins(i,1,'clear',true,100,0,true).earned,0);
 assert.equal(settleCoins(i,1,'clear',true,84.9,0,false).earned,0);
 assert.equal(settleCoins(i,1,'clear',false,90,0,false).earned,base/2);
}
assert.throws(()=>reviveCost(1,1,'coin',100));
assert.equal(settleCoins(5,1,'ap',true,100,399,false).earned,1);
assert.equal(settleCoins(5,1,'ap',true,100,100000,false).earned,0);
assert.equal(settleCoins(6,1,'ap',true,100,100000,false).earned,180);
let wallet=0;
for(let day=0;day<28;day++){
 for(let i=1;i<=5;i++)for(let n=1;n<=11;n++){
   wallet+=settleCoins(i,n,'ap',n===1,100,wallet,false).earned;
 }
 assert(wallet<=400);
}
assert.equal(wallet,400,'even stacking daily bonuses never lets stages 1-5 fund Silver');
assert.equal(tierFor(11,100000,0),1);
assert.equal(tierFor(18,18500,3),3);
assert.equal(tierFor(18,18499,3),2);
assert.equal(tierFor(18,18500,2),2);
for (const [tier,stage,min,low] of [[1,6,1500,1350],[2,12,6000,5500],[3,18,20000,18500],[4,22,50000,47000],[5,25,100000,95000]]) {
 assert.equal(tierFor(stage-1,min,tier-1),tier-1);
 assert.equal(tierFor(stage,min,tier-1),tier);
 assert.equal(tierFor(stage,low,tier),tier);
 assert.equal(tierFor(stage,low-1,tier),tier-1);
}
const pool=Array.from({length:101},(_,i)=>({id:String(i),highest:25,coins:100000+i,tier:4,fc:0,reached:i}));
const top=rankPlayers(pool);
assert.equal(top.filter(p=>p.tier===5).length,100);
assert.equal(top[100].tier,4);
assert.equal(top[0].rating,150100);
assert.equal(top[0].id,'100');
const tied=[{...pool[0],id:'a',fc:3,reached:9},{...pool[0],id:'b',fc:3,reached:6},{...pool[0],id:'c',fc:2,reached:1}];
assert.deepEqual(rankPlayers(tied).map(p=>p.id),['b','a','c']);
assert.equal(seasonAt(Date.parse('2027-01-10T22:59:59+09:00')).locked,false);
assert.equal(seasonAt(Date.parse('2027-01-10T23:00:00+09:00')).locked,true);
assert.equal(seasonAt(Date.parse('2027-01-11T00:00:00+09:00')).season,2);
assert.deepEqual(dailyPicks(1,4),[1]);
assert.equal(new Set(dailyPicks(7,9)).size,2);
assert(dailyPicks(7,9).every(n=>n>=5 && n<=7));
let g={shield:1,streak:0,used:false};
assert.equal(beatGuard(g,'MISS'),'shield');
for(let i=0;i<29;i++)beatGuard(g,'GREAT');
assert.equal(g.shield,0);
assert.equal(beatGuard(g,'PERFECT'),'restore');
assert.equal(beatGuard(g,'MISS'),'shield');
assert.equal(beatGuard(g,'MISS'),'chance');
assert.equal(beatGuard(g,'MISS'),'death');
console.log('Economy, placement, KST season, rewards and beat guard passed');
