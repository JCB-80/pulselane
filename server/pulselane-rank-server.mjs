import { createServer } from 'node:http';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
import { Accounts } from './accounts.mjs';
import { League } from './league.mjs';

const file = fileURLToPath(import.meta.url);
export function leagueServer(league,options) {
  const accounts=new Accounts(league,options);
  const counts=new Map();
  const server=createServer(async(req,res)=>{
    const send=(status,data)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff'});
      res.end(JSON.stringify(data));
    };
    if (req.headers.origin==='https://appassets.androidplatform.net') {
      res.setHeader('Access-Control-Allow-Origin',req.headers.origin);
      res.setHeader('Vary','Origin');
      res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
      if(req.method==='OPTIONS' && req.url==='/api/league')return send(204,{});
    }
    if ((req.url==='/health' || req.url==='/api/league/health') && req.method==='GET')
      return send(200,{ok:true,service:'pulselane-league'});
    if (req.url?.split('?')[0]==='/api/leaderboard') return send(410,{error:'retired'});
    if (req.url?.startsWith('/api/league/auth/')) return accounts.oauth.browser(req,res);
    if (req.url!=='/api/league') return send(404,{error:'not_found'});
    if (req.method!=='POST' || req.headers['content-type']?.split(';')[0]!=='application/json')
      return send(400,{error:'json_post_only'});
    const addr=req.socket.remoteAddress;
    const bucket=counts.get(addr)??{count:0,joins:0};
    counts.set(addr,bucket);
    if(++bucket.count>600) return send(429,{error:'rate_limit'});
    try {
      const chunks=[];
      let size=0;
      for await (const part of req) {
        size+=part.length;
        if(size>65536) return send(413,{error:'body_too_large'});
        chunks.push(part);
      }
      let body;
      try { body=JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return send(400,{error:'invalid_json'}); }
      if(body?.action==='auth.begin' && ++bucket.joins>30) return send(429,{error:'rate_limit'});
      const token=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1];
      send(200,{ok:true,...accounts.handle(token,body)});
    } catch(err) {
      if(!err.clientError) console.error('[league]',err.code||'storage_failure');
      send(err.clientError?(err.code==='unauthorized'?401:409):503,
        {error:err.clientError?err.code:'unavailable'});
    }
  });
  const timer=setInterval(()=>{
    counts.clear();
    try { league.tick(); } catch(err) { console.error('[league] calendar',err.code||'unavailable'); }
  },60000);
  timer.unref();
  server.on('close',()=>clearInterval(timer));
  return server;
}

if (process.argv[1] && resolve(process.argv[1])===file) {
  // Deliberately separate from both legacy JSON stores. A failed open never resets a wallet.
  const path=resolve(process.env.LEAGUE_DB||resolve(dirname(file),'data/league.sqlite'));
  mkdirSync(dirname(path),{recursive:true});
  const league=new League(path);
  league.tick();
  const server=leagueServer(league);
  server.on('close',()=>league.close());
  server.listen(Number(process.env.PORT||18890),process.env.HOST||'127.0.0.1',()=>{
    console.log('[MADHAND] League listening on port',server.address().port);
  });
}
