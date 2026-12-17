import { isAndroidApp } from './platform';
export type OfflineStatus={ready:boolean;size:number;version:string;at:number};
const empty:OfflineStatus={ready:false,size:0,version:'',at:0};
export async function offlineStatus():Promise<OfflineStatus> {
  if(isAndroidApp())return{ready:true,size:0,version:'0.12.1',at:0};
  if(!('caches'in window)||!('serviceWorker'in navigator)||!(await navigator.serviceWorker.getRegistration('/'))?.active)return empty;
  for(const name of (await caches.keys()).filter(n=>n.startsWith('naqlah-offline-')).reverse()){
    const cache=await caches.open(name);const marker=await cache.match('/__naqlah_offline_ready__');
    if(marker){const value=await marker.json();const manifest=await cache.match('/offline-manifest.json');if(!manifest)continue;const {files}=await manifest.json();let complete=true;for(const file of files)if(!await cache.match(file.cacheAs||file.url)){complete=false;break;}if(complete)return{ready:true,...value};}
  }
  return empty;
}
export async function prepareOffline(progress:(done:number,total:number)=>void):Promise<void> {
  if(!('serviceWorker'in navigator)||!('caches'in window)||!window.isSecureContext)throw new Error('المتصفح ده لا يدعم حفظ نسخة أوفلاين. استخدم تطبيق أندرويد أو متصفحًا حديثًا.');
  await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});
  let readyTimer:ReturnType<typeof setTimeout>;
  const registration=await Promise.race([navigator.serviceWorker.ready,new Promise<never>((_,reject)=>{readyTimer=setTimeout(()=>reject(new Error('تعذّر تشغيل حفظ الأوفلاين. راجع الاتصال وأعد المحاولة.')),30000);})]).finally(()=>clearTimeout(readyTimer));
  await new Promise<void>((resolve,reject)=>{
    const channel=new MessageChannel();let timer:ReturnType<typeof setTimeout>;
    const reset=()=>{clearTimeout(timer);timer=setTimeout(()=>{channel.port1.close();reject(new Error('التنزيل أخد وقت طويل. راجع الاتصال والمساحة وحاول تاني.'));},120000);};
    channel.port1.onmessage=event=>{reset();const value=event.data;if(value.type==='progress')progress(value.done,value.total);else if(value.type==='done'){clearTimeout(timer);channel.port1.close();resolve();}else if(value.type==='error'){clearTimeout(timer);channel.port1.close();reject(new Error(value.message));}};
    reset();registration.active!.postMessage({type:'prepare'},[channel.port2]);
  });
  if(navigator.storage?.persist)await navigator.storage.persist().catch(()=>false);
}
export async function removeOffline():Promise<void> {
  const registration=await navigator.serviceWorker.getRegistration('/');
  if(registration?.active)await new Promise<void>((resolve,reject)=>{
    const channel=new MessageChannel();const timer=setTimeout(()=>{channel.port1.close();reject(new Error('تعذّر مسح التنزيل.'));},15000);
    channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();event.data.type==='done'?resolve():reject(new Error(event.data.message));};
    registration.active!.postMessage({type:'remove'},[channel.port2]);
  });
  else for(const name of await caches.keys())if(name.startsWith('naqlah-offline-'))await caches.delete(name);
}
