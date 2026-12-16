// Keep credentials and payloads out of URLs. The host accepts only league
// requests from the main document, and posts to one fixed HTTPS endpoint.
type Channel = { postMessage:(payload:unknown)=>void };
interface Reply { id:string; status:number; body:string; }
interface BridgeWindow extends Window {
  webkit?:{messageHandlers?:{madhandLeague?:Channel}};
  madhandReply?:(reply:Reply)=>void;
}
const bridge = window as BridgeWindow;
const channel = bridge.webkit?.messageHandlers?.madhandLeague;
const pending = new Map<string,(reply:Reply)=>void>();
const prefix = Date.now().toString(36);
let sequence = 0;
bridge.madhandReply = reply => pending.get(reply.id)?.(reply);

function request<T>(payload:Record<string,unknown>,token?:string):Promise<T> {
  return new Promise((resolve,reject) => {
    const id = prefix+'-'+(++sequence);
    function finish() {
      pending.delete(id);
      window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      finish();
      reject(new Error('League unavailable'));
    }, payload.action==='auth.browser'?300000:2600);
    pending.set(id, reply => {
      finish();
      try {
        const utf8 = Uint8Array.from(atob(reply.body), c=>c.charCodeAt(0));
        const result = JSON.parse(new TextDecoder().decode(utf8));
        if (reply.status !== 200 || !result.ok) throw new Error(result.error || 'League unavailable');
        resolve(result);
      } catch (e) { reject(e); }
    });
    try { channel!.postMessage({id,payload,token:token || ''}); }
    catch (error) { finish(); reject(error); }
  });
}
export const league = channel ? request : undefined;
