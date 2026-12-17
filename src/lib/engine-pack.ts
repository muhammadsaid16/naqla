import { isAndroidApp } from './platform';

export type EngineEdition='lite'|'full';
export const FULL_ENGINE={size:99169054,sha256:'991bede2f253ebb08ff01fcc48270f4b9c8e66b12d5bd5f8d6f52eb3e3b3a740',path:'/downloads/stockfish-19-full.wasm'} as const;
const CACHE='naqlah-engine-19-full-v1',KEY='/__stockfish_19_full__',PREFERENCE='naqlah:engine:v1';
export function enginePreference():EngineEdition{try{return localStorage.getItem(PREFERENCE)==='full'?'full':'lite';}catch{return 'lite';}}
export function saveEnginePreference(edition:EngineEdition){try{localStorage.setItem(PREFERENCE,edition);}catch{/* Session selection still works without persistent settings. */}}
export async function cachedFullEngine():Promise<Blob|null>{
  if(typeof caches==='undefined')return null;
  const response=await (await caches.open(CACHE)).match(KEY);
  if(!response||response.headers.get('X-Engine-SHA256')!==FULL_ENGINE.sha256)return null;
  const blob=await response.blob();return blob.size===FULL_ENGINE.size?blob:null;
}
export async function hasFullEngine(){if(typeof caches==='undefined')return false;const response=await(await caches.open(CACHE)).match(KEY);return response?.headers.get('X-Engine-SHA256')===FULL_ENGINE.sha256;}
let downloading=false;
export async function downloadFullEngine(progress:(done:number,total:number)=>void,signal:AbortSignal){
  if(downloading)throw new Error('فيه تنزيل للمحرك شغال بالفعل.');
  if(typeof caches==='undefined')throw new Error('المتصفح لا يدعم حفظ المحرك. جرّب متصفحًا حديثًا.');
  downloading=true;
  try{
    const estimate=await navigator.storage?.estimate();
    if(estimate?.quota&&estimate.usage!==undefined&&estimate.quota-estimate.usage<FULL_ENGINE.size*1.2)throw new Error('المساحة المتاحة مش كفاية. وفّر حوالي ١٢٠ ميجابايت وحاول تاني.');
    const url=isAndroidApp()?'https://naqla-beta.vercel.app'+FULL_ENGINE.path:FULL_ENGINE.path;
    const response=await fetch(url,{signal,cache:'no-store'});
    if(!response.ok||!response.body)throw new Error('تعذّر تنزيل المحرك الكامل. راجع الاتصال وحاول تاني.');
    const reader=response.body.getReader(),chunks:Uint8Array<ArrayBuffer>[]= [];let done=0;
    try{while(true){const result=await reader.read();if(result.done)break;done+=result.value.length;if(done>FULL_ENGINE.size)throw new Error('ملف المحرك بحجم غير متوقع.');chunks.push(new Uint8Array(result.value));progress(done,FULL_ENGINE.size);}}finally{await reader.cancel().catch(()=>{});}
    signal.throwIfAborted();
    const blob=new Blob(chunks,{type:'application/wasm'});chunks.length=0;
    const bytes=await blob.arrayBuffer();
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    if(blob.size!==FULL_ENGINE.size||digest!==FULL_ENGINE.sha256)throw new Error('التحقق من ملف المحرك فشل؛ مفيش نسخة ناقصة هتتفعّل. أعد التنزيل.');
    signal.throwIfAborted();
    await(await caches.open(CACHE)).put(KEY,new Response(blob,{headers:{'Content-Type':'application/wasm','X-Engine-SHA256':digest}}));
    await navigator.storage?.persist?.().catch(()=>false);
  }finally{downloading=false;}
}
export async function deleteFullEngine(){saveEnginePreference('lite');if(typeof caches!=='undefined')await caches.delete(CACHE);}
