import type {OnlineRoom,OnlineTournament} from './online-types';
export const ONLINE_API=import.meta.env.VITE_ONLINE_API||(import.meta.env.DEV?'/api/chess':'https://naqlah-chess-lab.mohamed-2673.chatgpt.site/api/chess');
export function newOnlineToken(){return [...crypto.getRandomValues(new Uint8Array(32))].map(n=>n.toString(16).padStart(2,'0')).join('');}
export async function onlineRequest<T=OnlineRoom>(token:string,data:Record<string,unknown>,signal?:AbortSignal):Promise<T>{
 const response=await fetch(ONLINE_API,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(data),signal:signal??AbortSignal.timeout(12000),cache:'no-store'});
 let value;try{value=await response.json();}catch{throw new Error('خدمة اللعب مش متاحة مؤقتًا. جرّب تاني بعد لحظة.');}
 if(!response.ok)throw new Error(value.error||'تعذّر الاتصال بخدمة اللعب.');return value;
}
export function inviteUrl(id:string,tournament=false){const origin=(location.protocol==='https:'&&!location.hostname.includes('androidplatform')||['localhost','127.0.0.1'].includes(location.hostname))?location.origin:'https://naqla-beta.vercel.app';return `${origin}/#play/${tournament?'tournament':'online'}/${id}`;}
export type {OnlineRoom,OnlineTournament};
