/* Naqlah: explicit offline preparation. No user progress is stored in these caches. */
const PREFIX='naqlah-offline-';
const MARKER='/__naqlah_offline_ready__';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
let preparing=null;
async function preparedCaches(){const names=(await caches.keys()).filter(n=>n.startsWith(PREFIX)).reverse();const good=[];for(const name of names){const cache=await caches.open(name);if(await cache.match(MARKER))good.push(cache);}return good;}
async function prepare(port){
  const response=await fetch('/offline-manifest.json',{cache:'no-store',credentials:'same-origin'});
  if(!response.ok)throw new Error('تعذّر قراءة قائمة ملفات الأوفلاين.');
  const manifest=await response.json();
  if(!/^[a-f0-9]{20}$/.test(manifest.version)||!Array.isArray(manifest.files)||manifest.files.length>250||!manifest.files.some(f=>f.url==='/engine/stockfish-19-lite-single.wasm'))throw new Error('قائمة الأوفلاين غير صالحة.');
  const name=PREFIX+manifest.version;const cache=await caches.open(name);const wasReady=!!await cache.match(MARKER);
  try {
    let done=0;
    for(const file of manifest.files){
      if(typeof file.url!=='string'||!/^\/(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+$/.test(file.url)||file.url.includes('..')||!Number.isSafeInteger(file.size)||file.size<0||file.size>15000000||!/^[a-f0-9]{64}$/.test(file.sha256))throw new Error('ملف غير صالح في قائمة الأوفلاين.');
      if(file.cacheAs!==undefined && ({'/offline-shell.bin':'/index.html','/offline-licenses.bin':'/licenses.html','/offline-pilot.bin':'/pilot.html'}[file.url]!==file.cacheAs))throw new Error('وجهة حفظ غير صالحة.');
      const result=await fetch(file.url,{cache:'no-store',credentials:'same-origin'});
      if(!result.ok||result.redirected)throw new Error('تعذّر تنزيل ملف. تأكد من الاتصال وتسجيل الدخول للموقع.');
      const bytes=await result.clone().arrayBuffer();
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
      if(bytes.byteLength!==file.size||digest!==file.sha256)throw new Error('الملف المنزّل غير مكتمل أو تغيّرت نسخته. حاول التجهيز تاني.');
      await cache.put(file.cacheAs||file.url,file.cacheAs?new Response(bytes,{headers:{'Content-Type':'text/html;charset=utf-8'}}):result);done++;port.postMessage({type:'progress',done,total:manifest.files.length});
    }
    await cache.put('/offline-manifest.json',new Response(JSON.stringify(manifest),{headers:{'Content-Type':'application/json'}}));
    await cache.put(MARKER,new Response(JSON.stringify({version:manifest.version,at:Date.now(),size:manifest.files.reduce((n,f)=>n+f.size,0)})));
    // Keep the prior complete package for pages still using its hashed lazy chunks.
    const names=(await caches.keys()).filter(n=>n.startsWith(PREFIX)&&n!==name);const complete=[];
    for(const old of names){const c=await caches.open(old);if(await c.match(MARKER))complete.push(old);else await caches.delete(old);}
    for(const old of complete.slice(0,-1))await caches.delete(old);
    port.postMessage({type:'done'});
  }catch(error){if(!wasReady)await caches.delete(name);throw error;}
}
self.addEventListener('message',event=>{
  if(!['prepare','remove'].includes(event.data?.type)||!event.ports[0])return;
  const port=event.ports[0];
  if(preparing){port.postMessage({type:'error',message:'فيه تنزيل شغال بالفعل. استنى اكتماله وراجع الحالة.'});return;}
  if(event.data.type==='remove'){event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith(PREFIX))await caches.delete(name);port.postMessage({type:'done'});port.close();})());return;}
  preparing=prepare(port).catch(error=>port.postMessage({type:'error',message:error.message||'تعذّر تجهيز الأوفلاين. راجع المساحة والاتصال وحاول تاني.'})).finally(()=>{preparing=null;port.close();});
  event.waitUntil(preparing);
});
self.addEventListener('fetch',event=>{
  const request=event.request;const url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/downloads/')||url.pathname==='/offline-manifest.json')return;
  event.respondWith((async()=>{
    const ready=await preparedCaches();
    if(request.mode==='navigate'){
      try{const result=await fetch(request);if(result.ok)return result;}catch{}
      for(const cache of ready){const aliases={'/':'/index.html','/index':'/index.html','/v1':'/index.html','/v2':'/index.html','/v3':'/index.html','/licenses':'/licenses.html','/pilot':'/pilot.html'};const path=url.pathname.replace(/\/$/,'')||'/';const match=await cache.match(aliases[path]||path);if(match)return match;}
      return new Response('افتح نقلة وأنت متصل وجهّز نسخة الأوفلاين أولًا.',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}});
    }
    for(const cache of ready){const match=await cache.match(url.pathname);if(match)return match;}
    return fetch(request);
  })());
});
