export function withDeadline<T>(work:Promise<T>,ms:number):Promise<T>{
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('timeout')),ms);
    work.then(value=>{clearTimeout(timer);resolve(value);},err=>{clearTimeout(timer);reject(err);});
  });
}

export async function readAsset(url:string,limit:number,ms=15000):Promise<ArrayBuffer>{
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),ms);
  try {
    const response=await fetch(url,{signal:controller.signal});
    if(!response.ok || Number(response.headers.get('content-length'))>limit) throw Error('Invalid asset');
    const data=await response.arrayBuffer();
    if(!data.byteLength || data.byteLength>limit) throw Error('Invalid asset size');
    return data;
  } finally {clearTimeout(timer);}
}
export const renderDensity=(width:number,height:number,dpr:number,light:boolean)=>
  Math.min(light?1:2,Math.max(1,dpr||1),Math.sqrt((light?1250000:3200000)/Math.max(1,width*height)));
