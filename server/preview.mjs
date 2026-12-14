/** Local PC edition. Bind the game and API to loopback, keep the wallet outside the public game. */
import { existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, preview } from 'vite';
import { League } from './league.mjs';
import { leagueServer } from './pulselane-rank-server.mjs';

export async function localGame(dir,file,port=8790) {
  const source=dir==='--source';
  const outDir=source?resolve('.'):resolve(dir);
  if(!existsSync(resolve(outDir,'index.html'))) throw new Error('Game build not found');
  if(file!==':memory:') {
    if(resolve(file).toLowerCase().startsWith(outDir.toLowerCase()))throw new Error('Wallet path cannot be public');
    mkdirSync(dirname(file),{recursive:true});
  }
  const db=new League(file);
  const api=leagueServer(db);
  let app;
  try{
    await new Promise((done,fail)=>{api.once('error',fail);api.listen(0,'127.0.0.1',done);});
    const proxy={'/api/league':'http://127.0.0.1:'+api.address().port};
    const common={open:false,host:'127.0.0.1',port,strictPort:true,cors:false,proxy};
    if(source){
      app=await createServer({configFile:false,root:outDir,base:'./',optimizeDeps:{noDiscovery:true,include:[]},
        server:{...common,preTransformRequests:false,hmr:false,watch:null,
          fs:{strict:true,deny:['.env','.env.*','*.{crt,pem,sqlite,sqlite-shm,sqlite-wal}','**/.git/**',
            '**/server/**','**/android/**','**/release-playstore/**']}}});
      await app.listen();
    }else{
      app=await preview({configFile:false,base:'./',build:{outDir},preview:common});
    }
  }catch(e){api.close();db.close();throw e;}
  return { app,db, async close(){ await app.close();api.close();db.close(); } };
}
const here=fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1])===here) {
  const instance=await localGame(process.argv[2]||'dist',process.argv[3]||resolve(dirname(here),'data/preview.sqlite'));
  instance.app.printUrls();
  let done=false;
  const stop=async()=>{ if(!done){done=true;await instance.close();} };
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
}
