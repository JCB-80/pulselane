// Isolated simulator and browser tests only. No production league or real credentials.
(() => {
  let device;
  const token='a'.repeat(64);
  async function league(body,proof) {
    const profile={provider:'APPLE',userId:'',nickname:''};
    if(body.action==='auth.begin') return {proof:'b'.repeat(64),start:'c'.repeat(64)};
    if(body.action==='auth.browser') return {ticket:'d'.repeat(64)};
    if(body.action==='auth.finish' && proof==='b'.repeat(64)) return {...profile,token};
    if(proof!==token) throw new Error('unauthorized');
    if(body.action==='auth.nickname') localStorage.setItem('fixture.nickname',body.name);
    if(body.action==='auth.nickname'||body.action==='auth.restore') {
      const nickname=localStorage.getItem('fixture.nickname')||'';
      return {...profile,nickname,userId:nickname?'sim-player':''};
    }
    throw new Error('unavailable');
  }
  Object.defineProperty(window,'madhandDevice',{
    get(){return device;},set(host){device=host;host.league=league;}
  });
})();
