import {Chess} from 'chess.js';
import corpus from '../data/explorer-games.json';
import indexJson from '../data/explorer-index.json?raw';
import {playUci} from './analysis';
export type ExplorerGame={id:string;headers:Record<string,string>;moves:string[]};
export type ExplorerMove={uci:string;san:string;white:number;draws:number;black:number};
export type ExplorerStats={white:number;draws:number;black:number;moves:ExplorerMove[];games:{id:string;white:string;black:string;result:string;year:string}[];at:number;source:'local'|'masters'};
export const explorerGames:ExplorerGame[]=corpus.games;
export const explorerAttribution=corpus.attribution;
export const positionKey=(fen:string)=>fen.split(' ').slice(0,4).join(' ');
export function explorerPosition(line:readonly string[]){const game=new Chess();line.forEach(m=>playUci(game,m));return game;}
export function gamePgn(game:ExplorerGame){const chess=explorerPosition(game.moves);for(const [key,value]of Object.entries(game.headers))chess.setHeader(key,value);return chess.pgn();}
const localIndex=JSON.parse(indexJson) as Record<string,{white:number;draws:number;black:number;moves:ExplorerMove[];gameIds:string[]}>;
const gamesById=new Map(explorerGames.map(game=>[game.id,game]));
export function localExplorer(fen:string):ExplorerStats{
 const entry=localIndex[positionKey(fen)];
 if(!entry)return{white:0,draws:0,black:0,moves:[],games:[],at:0,source:'local'};
 return{...entry,at:0,source:'local',games:entry.gameIds.map(id=>{const g=gamesById.get(id)!;return{id,white:g.headers.White,black:g.headers.Black,result:g.headers.Result,year:g.headers.Date.slice(0,4)};})};
}
const CACHE='naqlah:explorer:masters:v1',PGN_CACHE='naqlah:explorer:pgn:v1';
function readMap(key:string):Record<string,unknown>{try{const raw=localStorage.getItem(key);if(!raw||raw.length>2000000)return{};const value=JSON.parse(raw);return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return{};}}
function cache(key:string,id:string,value:unknown,limit:number){try{const entries=Object.entries(readMap(key)).filter(([k])=>k!==id);entries.push([id,value]);localStorage.setItem(key,JSON.stringify(Object.fromEntries(entries.slice(-limit))));return true;}catch{return false;}}
function validCounts(v:Record<string,unknown>){return ['white','draws','black'].every(k=>typeof v[k]==='number'&&Number.isSafeInteger(v[k])&&(v[k] as number)>=0);}
function normalize(raw:any,fen:string):ExplorerStats{
 if(!raw||!validCounts(raw)||!Array.isArray(raw.moves)||raw.moves.length>218||!Array.isArray(raw.topGames??raw.games))throw new Error('بيانات المستكشف غير مكتملة.');
 const moves:ExplorerMove[]=raw.moves.map((m:any)=>{if(!m||!validCounts(m)||typeof m.uci!=='string')throw new Error('بيانات النقلات غير صالحة.');return{uci:m.uci,san:playUci(new Chess(fen),m.uci).san,white:m.white,draws:m.draws,black:m.black};});
 const games=(raw.topGames??raw.games).slice(0,15).map((g:any)=>{const id=g.id;if(typeof id!=='string'||!/^[a-zA-Z0-9]{8}$/.test(id))throw new Error('رابط مباراة غير صالح.');const name=(v:any)=>String(typeof v==='string'?v:v?.name??'لاعب').slice(0,100);return{id,white:name(g.white),black:name(g.black),year:String(g.year??'').slice(0,4),result:g.result??(g.winner==='white'?'1-0':g.winner==='black'?'0-1':'1/2-1/2')};});
 return{white:raw.white,draws:raw.draws,black:raw.black,moves,games,at:typeof raw.at==='number'?raw.at:Date.now(),source:'masters'};
}
export function cachedMasters(fen:string):ExplorerStats|null{try{const value=readMap(CACHE)[positionKey(fen)];return value?normalize(value,fen):null;}catch{return null;}}
let retryAt=0;
export async function fetchMasters(line:string[],signal:AbortSignal):Promise<ExplorerStats>{
 if(Date.now()<retryAt)throw new Error('خدمة المصدر طلبت الانتظار دقيقة. المواقف المحفوظة والمكتبة المرفقة شغالين.');
 if(line.length>50)throw new Error('الإحصائيات عبر الإنترنت متاحة لأول ٥٠ نصف نقلة. تقدر تكمّل مراجعة المباراة على الرقعة.');
 const response=await fetch('https://explorer.lichess.ovh/masters?'+new URLSearchParams({play:line.join(','),moves:'20',topGames:'8'}),{signal});
 if(response.status===429){retryAt=Date.now()+60000;throw new Error('طلبات كتير على المصدر. جرّب بعد دقيقة، أو استخدم المكتبة المرفقة.');}
 if(!response.ok)throw new Error('قاعدة الأساتذة مش متاحة دلوقتي. استخدم المكتبة المرفقة أو موقفًا محفوظًا.');
 const fen=explorerPosition(line).fen(),stats=normalize(await response.json(),fen);cache(CACHE,positionKey(fen),stats,40);return stats;
}
export async function masterGame(id:string,signal:AbortSignal):Promise<ExplorerGame>{
 if(!/^[a-zA-Z0-9]{8}$/.test(id))throw new Error('رابط المباراة غير صالح.');
 let raw=readMap(PGN_CACHE)[id];
 if(typeof raw!=='string'){
  if(Date.now()<retryAt)throw new Error('استنى دقيقة قبل تحميل مباراة من المصدر.');
  const response=await fetch('https://explorer.lichess.ovh/masters/pgn/'+id,{signal});if(response.status===429)retryAt=Date.now()+60000;
  if(!response.ok)throw new Error('تعذّر تحميل المباراة. جرّب مباراة مرفقة أو أعد المحاولة.');raw=await response.text();if((raw as string).length>100000)throw new Error('ملف المباراة أكبر من المسموح.');
 }
 const game=new Chess();game.loadPgn(raw as string);cache(PGN_CACHE,id,raw,10);
 return{id,headers:game.getHeaders(),moves:game.history({verbose:true}).map(m=>m.from+m.to+(m.promotion??''))};
}
