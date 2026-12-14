import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID } from 'node:crypto';
import { IAP_PRODUCTS } from '../src/config/gameConfig.ts';
import { DAY, EPOCH, dailyPicks, rankPlayers, settleCoins, reviveCost, reviveDiscount, seasonAt } from '../src/gameplay/LeagueRules.ts';
import { check, hash, songs, verifyPlay } from './score-check.mjs';

const clean = text => String(text || 'PLAYER').replace(/[^\p{L}\p{M}\p{N} ._-]/gu,'').trim().slice(0,20) || 'PLAYER';
function daily(user, day) {
  if (user.daily?.day !== day) user.daily={day,clears:{},picks:dailyPicks(user.highest,day),ad:0,vip:0,proofs:0};
  return user.daily;
}
function passRewards(user,time) {
  if (user.pass!==time.season) return;
  for (const [count,item] of [[1,'taiko_drum'],[5,'holo_rainbow'],[10,'stellar_wings']]) {
    if(user.seasonClears>=count && !user.unlocks.includes(item)) user.unlocks.push(item);
  }
}
function view(p) {
  return {id:p.id,highest:p.highest,coins:p.coins,tier:p.tier,fc:p.fc,reached:p.reached,name:p.name};
}
function place(board,id) {
  const rank=board.findIndex(p=>p.id===id)+1;
  const row=board[rank-1];
  return {rank,tier:row.tier,coins:row.coins,rating:row.rating};
}

export class League {
  constructor(file) {
    this.db=new DatabaseSync(file);
    this.db.exec(`
      PRAGMA busy_timeout=4000;
      PRAGMA journal_mode=WAL;
      PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, auth TEXT UNIQUE, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS clock(singleton INTEGER PRIMARY KEY CHECK(singleton=1), week INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS finals(season INTEGER PRIMARY KEY, board TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS ledger(tx TEXT PRIMARY KEY, owner TEXT, instant INTEGER, detail TEXT);
      CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, owner TEXT UNIQUE, data TEXT NOT NULL);
    `);
  }
  close() { this.db.close(); }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result=fn();
      this.db.exec('COMMIT');
      return result;
    } catch(e) { this.db.exec('ROLLBACK'); throw e; }
  }
  record(key,user,now,detail) {
    this.db.prepare('INSERT INTO ledger VALUES(?,?,?,?)').run(key,user.id,now,JSON.stringify(detail));
  }
  write(user) {
    this.db.prepare('UPDATE members SET data=? WHERE id=?').run(JSON.stringify(user),user.id);
  }
  board() {
    return this.db.prepare(`SELECT id,json_extract(data,'$.highest') highest,json_extract(data,'$.coins') coins,
      json_extract(data,'$.tier') tier,json_extract(data,'$.fc') fc,json_extract(data,'$.name') name,
      json_extract(data,'$.reached') reached FROM members WHERE json_extract(data,'$.highest')>0`).all();
  }
  updateBoard(user) {
    const rows=this.board().filter(row=>row.id!==user.id);
    const board=rankPlayers([...rows,view(user)]);
    const before=new Map(rows.map(r=>[r.id,r.tier]));
    for(const row of board) {
      if(row.id===user.id) user.tier=row.tier;
      else if (before.get(row.id)!==row.tier) this.db.prepare(
        "UPDATE members SET data=json_set(data,'$.tier',?) WHERE id=?").run(row.tier,row.id);
    }
    this.write(user);
    return board;
  }
  advance(now) {
    const time=seasonAt(now);
    const week=this.db.prepare('SELECT week FROM clock').get()?.week ?? time.week;
    check(time.week>=week,'clock_moved_back');
    const archive=season=>{
      if (!this.db.prepare('SELECT 1 FROM finals WHERE season=?').get(season)) {
        const rows=rankPlayers(this.board().filter(p=>Number.isSafeInteger(p.coins) && p.coins>=0 &&
          p.highest>=1 && p.highest<=25 && p.fc<=p.highest));
        this.db.prepare('INSERT INTO finals VALUES(?,?)').run(season,JSON.stringify(rows));
      }
    };
    for(let w=week+1;w<=time.week;w++) {
      const rollover=w%4===0;
      if (rollover) archive(w/4);
      const boundary=EPOCH+w*7*DAY;
      for (const row of this.db.prepare('SELECT data FROM members').all()) {
        const u=JSON.parse(row.data);
        if(rollover) u.seasonKrw=0;
        if(!u.highest) {
          if(rollover) this.write(u);
          continue;
        }
        const tickets=1+u.tier;
        u.tickets+=tickets;
        u.mail.unshift({week:w,tier:u.tier,tickets});
        u.mail.length=Math.min(u.mail.length,4);
        this.record('week:'+w+':'+u.id,u,boundary,{tickets});
        if (rollover) {
          const before=u.coins;
          u.coins=Math.min(20000,Math.floor(before/5));
          u.reached=boundary;
          u.tier=0;
          u.seasonClears=0;
          this.record('season:'+w+':'+u.id,u,boundary,{before,after:u.coins});
        }
        this.write(u);
      }
      if (rollover) {
        this.db.exec('DELETE FROM games');
        for(const p of rankPlayers(this.board())) this.db.prepare(
          "UPDATE members SET data=json_set(data,'$.tier',?) WHERE id=?").run(p.tier,p.id);
      }
    }
    if (time.week!==week || !this.db.prepare('SELECT 1 FROM clock').get())
      this.db.prepare('INSERT OR REPLACE INTO clock VALUES(1,?)').run(time.week);
    if(time.locked) archive(time.season);
    return time;
  }
  tick(now=Date.now()) { return this.transaction(()=>this.advance(now)); }

  // Private entry point for an authenticated billing/advertising backend. Never exposed via player HTTP.
  grantVerified(id, receipt, product, until=0, now=Date.now(), paidKrw=0) {
    return this.transaction(()=>{
      const time=this.advance(now);
      check(typeof receipt==='string' && receipt.length>0);
      const key='receipt:'+hash(receipt);
      if (this.db.prepare('SELECT 1 FROM ledger WHERE tx=?').get(key)) return false;
      const row=this.db.prepare('SELECT data FROM members WHERE id=?').get(id);
      check(row,'unknown_member');
      const u=JSON.parse(row.data);
      check(Number.isSafeInteger(paidKrw) && paidKrw>=0,'invalid_amount');
      const total=(u.seasonKrw??0)+paidKrw;
      check(Number.isSafeInteger(total),'invalid_amount');
      if (product==='vip_monthly') {
        check(Number.isSafeInteger(until) && until>now);
        u.vipUntil=Math.max(u.vipUntil,until);
      } else if(product==='practice') u.practice=true;
      else if(product==='season_cosmetic') { u.pass=time.season; passRewards(u,time); }
      else if(product==='rewarded_ad') {
        check(paidKrw===0,'invalid_amount');
        const d=daily(u,time.day);
        check(d.ad+d.proofs<3,'daily_limit');
        d.proofs++;
      } else {
        // Count verified purchases only. The storefront handles delivery of its own items.
        check(paidKrw>0 && IAP_PRODUCTS.some(p=>p.sku===product),'unknown_product');
      }
      u.seasonKrw=total;
      this.record(key,u,now,{product,until,paidKrw,season:time.season});
      this.write(u);
      return true;
    });
  }

  // Reverse the spending credit once. Subscription and item revocation belong to the store.
  refundVerifiedSpend(id,receipt,now=Date.now()) {
    return this.transaction(()=>{
      const time=this.advance(now);
      check(typeof receipt==='string' && receipt.length>0);
      const digest=hash(receipt);
      const original=this.db.prepare('SELECT detail FROM ledger WHERE tx=? AND owner=?').get('receipt:'+digest,id);
      check(original,'unknown_receipt');
      const key='refund:'+digest;
      if(this.db.prepare('SELECT 1 FROM ledger WHERE tx=?').get(key)) return false;
      const {paidKrw,season}=JSON.parse(original.detail);
      check(Number.isSafeInteger(paidKrw) && paidKrw>0,'invalid_amount');
      const row=this.db.prepare('SELECT data FROM members WHERE id=?').get(id);
      check(row,'unknown_member');
      const u=JSON.parse(row.data);
      if(time.season===season) {
        check(u.seasonKrw>=paidKrw,'invalid_amount');
        u.seasonKrw-=paidKrw;
      }
      this.record(key,u,now,{paidKrw,season});
      this.write(u);
      return true;
    });
  }

  handle(token,body,now=Date.now()) {
    const time=this.tick(now);
    return this.transaction(()=>{
      check(body && typeof body==='object' && !Array.isArray(body));
      for(const field of ['score','tier','coins','highest','userId','vip','gems','bonus','reward','duration','autoPlay',
        'discount','spend','paidKrw','seasonKrw','precision','revived','earned','accuracy','featured'])
        check(!(field in body),'server_owned');
      const action=body.action;
      if(action==='join') {
        const secret=randomBytes(32).toString('hex');
        const user={id:randomUUID(),name:clean(body.name),highest:0,fc:0,full:[],best:{},coins:0,tier:0,
          reached:now,tickets:0,mail:[],vipUntil:0,pass:0,practice:false,unlocks:[],seasonClears:0,seasonKrw:0};
        this.db.prepare('INSERT INTO members VALUES(?,?,?)').run(user.id,hash(secret),JSON.stringify(user));
        return {token:secret,id:user.id};
      }
      check(typeof token==='string' && /^[a-f0-9]{64}$/.test(token),'unauthorized');
      const row=this.db.prepare('SELECT data FROM members WHERE auth=?').get(hash(token));
      check(row,'unauthorized');
      const user=JSON.parse(row.data);
      const d=daily(user,time.day);
      const discount=reviveDiscount(user.seasonKrw??0);
      const id=user.id;
      if (action==='status') {
        if(body.name) user.name=clean(body.name);
        // Polling the lobby must never add a spectator to the live standings.
        if (row.data!==JSON.stringify(user)) this.write(user);
        const board=rankPlayers(this.board());
        const standing=user.highest ? place(board,id) : {rank:0,tier:0,coins:user.coins,rating:0};
        const last=this.db.prepare('SELECT board FROM finals WHERE season=?').get(time.locked?time.season:time.season-1);
        const lastRank=last ? JSON.parse(last.board).findIndex(p=>p.id===id)+1 : 0;
        return {id,...standing,discount,top:board.slice(0,10).map(({id:uid,name,tier,rating,highest,coins})=>
          ({name,tier,rating,highest,coins,me:uid===id})),total:board.length,highest:user.highest,
          picks:d.picks,clears:d.clears,season:time.season,locked:time.locked,end:time.end,lastRank,
          mail:user.mail,tickets:user.tickets,unlocks:user.unlocks,pass:user.pass===time.season,seasonClears:user.seasonClears,
          vip:user.vipUntil>now,practice:user.practice,adLeft:3-d.ad,vipLeft:user.vipUntil>now?3-d.vip:0};
      }
      if(action==='redeem') {
        const price={eq_crystal:4,eq_pulse:7,eq_comet:10,eq_solar:13}[body.item];
        check(Number.isInteger(price) && user.tickets>=price && !user.unlocks.includes(body.item),'not_available');
        user.tickets-=price;
        user.unlocks.push(body.item);
        this.write(user);
        this.record('skin:'+id+':'+body.item,user,now,{item:body.item,price});
        return {tickets:user.tickets,unlocks:user.unlocks};
      }
      check(!time.locked,'settling');
      if(action==='start') {
        const song=songs[body.stage-1];
        check(song && song.stage===body.stage && song.stage<=user.highest+1,'stage_locked');
        check(song.id===body.track && body.notes===song.notes.length,'different_chart');
        check(body.mode==='STAGE_TOUR' && song.stage<=20 || body.mode==='HARDCORE' && song.stage>20,'unranked_mode');
        const run={id:randomUUID(),stage:song.stage,version:song.version,start:now,season:time.season,debits:[]};
        this.db.prepare('INSERT OR REPLACE INTO games VALUES(?,?,?)').run(run.id,id,JSON.stringify(run));
        this.write(user);
        return {run:run.id,seconds:song.seconds};
      }
      check(['quote','revive','finish'].includes(action) && typeof body.run==='string','unknown_action');
      const tx=action==='finish'?'clear:'+body.run:'debit:'+body.run+':'+body.turn;
      if(action!=='quote') {
        const prior=this.db.prepare('SELECT detail FROM ledger WHERE tx=? AND owner=?').get(tx,id);
        if(prior) {
          const receipt=JSON.parse(prior.detail);
          check(receipt.request===hash(JSON.stringify(body)),'already_used');
          return receipt.result;
        }
      }
      const game=this.db.prepare('SELECT data FROM games WHERE id=? AND owner=?').get(body.run,id);
      check(game,'invalid_game');
      const run=JSON.parse(game.data);
      const stage=run.stage;
      check(run.season===time.season,'expired');
      const verified=verifyPlay(run,body.events,now,action==='finish');
      let result;
      if(action==='finish') {
        const count=(d.clears[stage]??0)+1;
        const featured=count===1 && d.picks.includes(stage);
        const revived=run.debits.length>0;
        const {earned,reason}=settleCoins(stage,count,verified.accuracy,featured,verified.precision,user.coins,revived);
        const maximum=settleCoins(stage,count,'ap',featured,100,user.coins,revived).earned;
        check(Number.isSafeInteger(earned) && earned>=0 && earned<=maximum,'reward_cap');
        d.clears[stage]=count;
        user.seasonClears=(user.seasonClears??0)+1;
        passRewards(user,time);
        if(user.highest<stage || earned>0) user.reached=now;
        user.coins+=earned;
        user.highest=Math.max(user.highest,stage);
        user.best[stage]=Math.max(user.best[stage]??0,verified.points);
        if(verified.accuracy!=='clear' && !user.full.includes(stage)) user.full.push(stage);
        user.fc=user.full.length;
        const board=this.updateBoard(user);
        this.db.prepare('DELETE FROM games WHERE id=?').run(run.id);
        result={...place(board,id),earned,reason,count,featured,accuracy:verified.accuracy,
          precision:verified.precision,highest:user.highest};
      } else {
        const turn=run.debits.length+1;
        check(body.turn===turn && turn<=3,'revive_limit');
        const options={};
        const others=this.board().filter(p=>p.id!==id);
        for (const method of ['coin','ad','vip']) {
          const cost=reviveCost(stage,turn,method,discount);
          const saved=reviveCost(stage,turn,method)-cost;
          const left=user.coins-cost;
          const allowed=left>=0 && (method!=='ad'||(d.ad<3 && d.proofs>0)) &&
            (method!=='vip'||(now<user.vipUntil && d.vip<3 && (stage<22 || !run.debits.some(r=>r.method==='vip'))));
          const next={...view(user),coins:Math.max(0,left),reached:cost?now:user.reached};
          options[method]={cost,saved,allowed,...place(rankPlayers([...others,next]),id)};
        }
        if(action==='quote') return {options,turn,discount,...place(rankPlayers([...others,view(user)]),id)};
        const method=body.method;
        check(['coin','ad','vip'].includes(method) && options[method].allowed,'not_available');
        const cost=options[method].cost;
        if(body.quotedCost!==undefined)check(body.quotedCost===cost,'price_changed');
        if(method==='ad') { d.ad++; d.proofs--; }
        if(method==='vip') d.vip++;
        run.debits.push({method,proof:verified.proof,cost});
        user.coins-=cost;
        if(cost) user.reached=now;
        const board=this.updateBoard(user);
        this.db.prepare('UPDATE games SET data=? WHERE id=?').run(JSON.stringify(run),run.id);
        result={...place(board,id),turn,cost,method};
      }
      this.record(tx,user,now,{request:hash(JSON.stringify(body)),stage,result});
      return result;
    });
  }
}
