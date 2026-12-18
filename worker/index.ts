import {ApiError} from './errors';
import {battleRequest} from './puzzle-battles';
import {Chess} from 'chess.js';
import type {D1Database} from '@cloudflare/workers-types';
import type {OnlinePlayer,OnlineRoom,OnlineTournament} from '../src/lib/online-types';
type Env={DB:D1Database;ASSETS:{fetch:(request:Request)=>Promise<Response>}};
type Player=OnlinePlayer&{id:string};
type Room={id:string;pgn:string;players:{w:Player|null;b:Player|null};state:OnlineRoom['state'];remaining:{w:number;b:number};time:number;activeAt:number|null;result:OnlineRoom['result'];drawOffer:'w'|'b'|null;ready:{w:boolean;b:boolean};tournamentId?:string;round?:number};
type Stored={id:string;state:string;revision:number;updated_at:number;rated:number};
type Tournament={id:string;name:string;host:string;players:Player[];started:boolean;time:number;startNonce?:string};
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const id=()=>crypto.randomUUID().replaceAll('-','').slice(0,16);
const allowedTime=(time:unknown)=>[180000,300000,600000].includes(Number(time))?Number(time):300000;
const cleanName=(value:unknown)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f<>]/g,'').trim().slice(0,30)||'لاعب نقلة':'لاعب نقلة';
const other=(side:'w'|'b')=>side==='w'?'b':'w';
async function hash(token:string){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))].map(n=>n.toString(16).padStart(2,'0')).join('');}
export function sideFor(room:Room,key:string):'w'|'b'{if(room.players.w?.id===key)return'w';if(room.players.b?.id===key)return'b';throw new ApiError('المباراة دي مش مرتبطة بملفك. افتح رابط الدعوة للانضمام.',403);}
export function settleClock(room:Room,now:number):Room {
 if(room.state!=='active'||room.result!=='*'||room.activeAt===null)return room;
 const game=new Chess();game.loadPgn(room.pgn);const side=game.turn(),remaining={...room.remaining,[side]:Math.max(0,room.remaining[side]-Math.max(0,now-room.activeAt))};
 if(remaining[side]>0)return room;
 // FIDE 6.9: if the flag winner has no possible mating material, award a draw.
 const opponent=other(side),pieces=game.board().flat().filter(p=>p?.color===opponent);
 const insufficient=pieces.every(p=>p?.type==='k')||game.isInsufficientMaterial();
 return {...room,remaining,activeAt:null,state:'finished',result:insufficient?'1/2-1/2':side==='w'?'0-1':'1-0'};
}
export function applyMove(room:Room,key:string,move:string,now:number):Room {
 const side=sideFor(room,key),current=settleClock(room,now);if(current.state!=='active'||current.result!=='*')throw new ApiError('المباراة مش متاحة للعب دلوقتي.',409);
 const game=new Chess();game.loadPgn(current.pgn);if(game.turn()!==side)throw new ApiError('استنى دورك.',409);
 if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move))throw new ApiError('النقلة غير صالحة.');
 try{game.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]});}catch{throw new ApiError('النقلة غير قانونية.');}
 const result=game.isCheckmate()?(side==='w'?'1-0':'0-1'):game.isDraw()?'1/2-1/2':'*';game.setHeader('Result',result);
 const remaining={...current.remaining,[side]:Math.max(0,current.remaining[side]-Math.max(0,now-(current.activeAt??now)))};
 return {...current,pgn:game.pgn(),remaining,activeAt:result==='*'?now:null,result,state:result==='*'?'active':'finished',drawOffer:null};
}
async function findRoom(db:D1Database,roomId:string){if(!/^[a-f0-9]{16}$/.test(roomId))throw new ApiError('رابط المباراة غير صالح.');const row=await db.prepare('SELECT * FROM online_rooms WHERE id=?').bind(roomId).first<Stored>();if(!row)throw new ApiError('المباراة مش موجودة أو الرابط انتهى.',404);return row;}
async function saveRoom(db:D1Database,row:Stored,room:Room,queueKey:string|null=null){const r=await db.prepare('UPDATE online_rooms SET state=?, revision=revision+1, updated_at=?, queue_key=? WHERE id=? AND revision=?').bind(JSON.stringify(room),Date.now(),queueKey,room.id,row.revision).run();if(!r.meta.changes)throw new ApiError('المباراة اتحدثت. بنحمّل آخر موقف؛ جرّب النقل تاني.',409);return row.revision+1;}
function viewRoom(room:Room,key:string,revision:number):OnlineRoom {
 const game=new Chess();game.loadPgn(room.pgn);game.setHeader('Result',room.result);
 const you=sideFor(room,key),player=(p:Player|null)=>p?{name:p.name,rating:p.rating}:null;
 return {...room,pgn:game.pgn(),players:{w:player(room.players.w),b:player(room.players.b)},you,serverNow:Date.now(),revision} as OnlineRoom;
}
async function insertRoom(db:D1Database,room:Room,queueKey:string|null=null){await db.prepare('INSERT INTO online_rooms (id,state,updated_at,queue_key,tournament_id) VALUES (?,?,?,?,?)').bind(room.id,JSON.stringify(room),Date.now(),queueKey,room.tournamentId??null).run();}
function makeRoom(player:Player,time:number,color:'w'|'b'='w'):Room {return{id:id(),pgn:new Chess().pgn(),players:{w:color==='w'?player:null,b:color==='b'?player:null},state:'waiting',remaining:{w:time,b:time},time,activeAt:null,result:'*',drawOffer:null,ready:{w:false,b:false}};}
async function profile(db:D1Database,key:string,name:unknown){await db.prepare('INSERT OR IGNORE INTO online_players (id,name,created_at) VALUES (?,?,?)').bind(key,cleanName(name),Date.now()).run();if(name!==undefined)await db.prepare('UPDATE online_players SET name=? WHERE id=?').bind(cleanName(name),key).run();return (await db.prepare('SELECT id,name,rating FROM online_players WHERE id=?').bind(key).first<Player>())!;}
async function creationLimit(db:D1Database,key:string){const r=await db.prepare('UPDATE online_players SET last_created=? WHERE id=? AND last_created<?').bind(Date.now(),key,Date.now()-2000).run();if(!r.meta.changes)throw new ApiError('استنى ثانيتين قبل إنشاء دعوة جديدة.',429);}
async function rateRoom(db:D1Database,room:Room){if(room.result==='*'||!room.players.w||!room.players.b)return;const w=room.players.w,b=room.players.b,score=room.result==='1-0'?1:room.result==='0-1'?0:.5,delta=Math.round(20*(score-1/(1+10**((b.rating-w.rating)/400))));
 await db.batch([
  db.prepare('UPDATE online_players SET rating=MAX(100,rating+?),games=games+1,wins=wins+? WHERE id=? AND EXISTS(SELECT 1 FROM online_rooms WHERE id=? AND rated=0)').bind(delta,Number(score===1),w.id,room.id),
  db.prepare('UPDATE online_players SET rating=MAX(100,rating+?),games=games+1,wins=wins+? WHERE id=? AND EXISTS(SELECT 1 FROM online_rooms WHERE id=? AND rated=0)').bind(-delta,Number(score===0),b.id,room.id),
  db.prepare('UPDATE online_rooms SET rated=1 WHERE id=? AND rated=0').bind(room.id),
 ]);
}
async function tournamentData(db:D1Database,tournamentId:string,key:string){
 if(!/^[a-f0-9]{16}$/.test(tournamentId))throw new ApiError('رابط البطولة غير صالح.');
 const row=await db.prepare('SELECT * FROM online_tournaments WHERE id=?').bind(tournamentId).first<Stored>();if(!row)throw new ApiError('البطولة مش موجودة.',404);
 const tournament=JSON.parse(row.state) as Tournament,rows=await db.prepare('SELECT * FROM online_rooms WHERE tournament_id=? ORDER BY id').bind(tournamentId).all<Stored>();
 const rooms=rows.results.map(r=>JSON.parse(r.state) as Room);let round=0;
 while(round<3&&rooms.some(r=>r.round===round)&&rooms.filter(r=>r.round===round).every(r=>r.result!=='*'))round++;
 const points=new Map(tournament.players.map(p=>[p.id,0]));for(const room of rooms)if(room.result!=='*'){const score=room.result==='1/2-1/2'?.5:room.result==='1-0'?1:0;points.set(room.players.w!.id,(points.get(room.players.w!.id)??0)+score);points.set(room.players.b!.id,(points.get(room.players.b!.id)??0)+1-score);}
 const view:OnlineTournament={id:tournament.id,name:tournament.name,host:tournament.host===key,joined:tournament.players.some(p=>p.id===key),status:!tournament.started?'waiting':round===3?'finished':'playing',round,players:tournament.players.map(p=>({name:p.name,rating:p.rating,points:points.get(p.id)??0,you:p.id===key})),matches:rooms.map(r=>({id:r.id,round:r.round!,white:r.players.w!.name,black:r.players.b!.name,result:r.result,mine:r.players.w!.id===key||r.players.b!.id===key}))};
 return{row,tournament,rooms,view};
}
async function api(request:Request,env:Env){
 if(request.method==='GET')return json({ready:!!env.DB,version:'0.10.1'});
 if(request.method!=='POST')throw new ApiError('الطلب غير مدعوم.',405);
 if(Number(request.headers.get('Content-Length')??0)>12000)throw new ApiError('الطلب أكبر من المسموح.',413);
 const raw=await request.text();if(raw.length>12000)throw new ApiError('الطلب أكبر من المسموح.',413);
 let data:Record<string,unknown>;try{data=JSON.parse(raw);}catch{throw new ApiError('بيانات الطلب غير صالحة.');}if(!data||typeof data!=='object')throw new ApiError('بيانات الطلب غير صالحة.');
 const token=request.headers.get('Authorization')?.replace(/^Bearer /,'')??'';if(!/^[a-f0-9]{64}$/.test(token))throw new ApiError('مفتاح اللعب غير صالح. افتح الخدمة من نقلة.',401);
 if(!env.DB)throw new ApiError('خدمة اللعب مش مجهزة على الاستضافة دي.',503);
 const key=await hash(token),player=await profile(env.DB,key,data.name),action=String(data.action??'');
 if(action.startsWith('battle-')){if(action==='battle-create')await creationLimit(env.DB,key);return json(await battleRequest(env.DB,key,player.name,data));}
 if(action==='profile')return json(await env.DB.prepare('SELECT name,rating,games,wins FROM online_players WHERE id=?').bind(key).first());
 if(action==='leaderboard'){const rows=await env.DB.prepare('SELECT name,rating,games,wins FROM online_players WHERE games>0 ORDER BY rating DESC, games DESC LIMIT 30').all();return json({players:rows.results});}
 if(action.startsWith('tournament')){
  if(action==='tournament-create'){await creationLimit(env.DB,key);const t:Tournament={id:id(),name:cleanName(data.title??'بطولة الأصدقاء'),host:key,players:[player],started:false,time:allowedTime(data.time)};await env.DB.prepare('INSERT INTO online_tournaments (id,state,updated_at) VALUES (?,?,?)').bind(t.id,JSON.stringify(t),Date.now()).run();return json((await tournamentData(env.DB,t.id,key)).view);}
  const {row,tournament:t,view}=await tournamentData(env.DB,String(data.id??''),key);
  if(action==='tournament-join'&&!view.joined){if(t.started||t.players.length>=4)throw new ApiError('البطولة بدأت أو اكتمل عدد اللاعبين.',409);t.players.push(player);const r=await env.DB.prepare('UPDATE online_tournaments SET state=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?').bind(JSON.stringify(t),Date.now(),t.id,row.revision).run();if(!r.meta.changes)throw new ApiError('البطولة اتحدثت. جرّب الانضمام تاني.',409);}
  if(action==='tournament-start'){if(!view.host)throw new ApiError('منظّم البطولة فقط يقدر يبدأها.',403);if(t.started) return json(view);if(t.players.length!==4)throw new ApiError('البطولة تحتاج ٤ لاعبين قبل البداية.');
   t.started=true;t.startNonce=id();const pairings=[[[0,3],[1,2]],[[3,2],[0,1]],[[1,3],[2,0]]];
   const rooms=pairings.flatMap((pairs,round)=>pairs.map(([w,b])=>({...makeRoom(t.players[w],t.time),players:{w:t.players[w],b:t.players[b]},state:'scheduled' as const,tournamentId:t.id,round})));
   // Room inserts are gated by the compare-and-swap and run in the same transaction.
   await env.DB.batch([env.DB.prepare('UPDATE online_tournaments SET state=?,revision=revision+1 WHERE id=? AND revision=?').bind(JSON.stringify(t),t.id,row.revision),...rooms.map(r=>env.DB.prepare('INSERT INTO online_rooms (id,state,updated_at,tournament_id) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM online_tournaments WHERE id=? AND revision=? AND state=?)').bind(r.id,JSON.stringify(r),Date.now(),t.id,t.id,row.revision+1,JSON.stringify(t)))]);
  }
  return json((await tournamentData(env.DB,t.id,key)).view);
 }
 if(action==='create'||action==='queue'){
  const time=allowedTime(data.time);
  if(action==='queue'){
   const rows=await env.DB.prepare('SELECT * FROM online_rooms WHERE queue_key=? AND updated_at>? ORDER BY updated_at LIMIT 20').bind(String(time),Date.now()-120000).all<Stored>();
   for(const row of rows.results){const room=JSON.parse(row.state) as Room;if(room.players.w?.id===key||room.players.b?.id===key)return json(viewRoom(room,key,row.revision));const opponent=room.players.w??room.players.b;if(room.state!=='waiting'||!opponent||Math.abs(opponent.rating-player.rating)>400)continue;const side=room.players.w?'b':'w';room.players[side]=player;room.state='active';room.activeAt=Date.now();try{const rev=await saveRoom(env.DB,row,room);return json(viewRoom(room,key,rev));}catch(e){if(!(e instanceof ApiError&&e.status===409))throw e;}}
  }
  await creationLimit(env.DB,key);const room=makeRoom(player,time,data.color==='b'?'b':'w');await insertRoom(env.DB,room,action==='queue'?String(time):null);return json(viewRoom(room,key,0));
 }
 const row=await findRoom(env.DB,String(data.id??''));let room=JSON.parse(row.state) as Room,revision=row.revision;
 if(action==='join'){
  if(room.tournamentId){sideFor(room,key);}else if(![room.players.w?.id,room.players.b?.id].includes(key)){if(room.state!=='waiting'||room.players.w&&room.players.b)throw new ApiError('المباراة دي مكتملة العدد.',409);const side=room.players.w?'b':'w';room.players[side]=player;room.state='active';room.activeAt=Date.now();revision=await saveRoom(env.DB,row,room);}
 }
 const side=sideFor(room,key);
 if(room.tournamentId&&room.state==='scheduled'){
  const tournament=await tournamentData(env.DB,room.tournamentId,key);
  if(room.round===tournament.view.round){room.ready[side]=true;if(room.ready.w&&room.ready.b){room.state='active';room.activeAt=Date.now();}revision=await saveRoom(env.DB,row,room);}
 }
 const settled=settleClock(room,Date.now());if(settled!==room){room=settled;revision=await saveRoom(env.DB,{...row,revision},room);}
 if(action==='move'){
  if(data.revision!==revision)throw new ApiError('الموقف اتغير. استنى تحديث الرقعة قبل نقلتك.',409);
  room=applyMove(room,key,String(data.move??''),Date.now());revision=await saveRoom(env.DB,{...row,revision},room);
 }else if(action==='resign'&&room.result==='*'){
  room={...room,result:side==='w'?'0-1':'1-0',state:'finished',activeAt:null};revision=await saveRoom(env.DB,{...row,revision},room);
 }else if(action==='draw'&&room.state==='active'){
  const accepted=room.drawOffer===other(side);room={...room,drawOffer:side,...(accepted?{result:'1/2-1/2' as const,state:'finished' as const,activeAt:null}:{})};revision=await saveRoom(env.DB,{...row,revision},room);
 }else if(action==='decline-draw'&&room.drawOffer===other(side)){
  room={...room,drawOffer:null};revision=await saveRoom(env.DB,{...row,revision},room);
 }else if(action==='cancel'&&room.state==='waiting'){
  room={...room,state:'finished',activeAt:null,result:'1/2-1/2'};revision=await saveRoom(env.DB,{...row,revision},room);
 }else if(action==='state'&&room.state==='waiting'&&Date.now()-row.updated_at>15000){await env.DB.prepare('UPDATE online_rooms SET updated_at=? WHERE id=? AND revision=?').bind(Date.now(),room.id,revision).run();}
 await rateRoom(env.DB,room);return json(viewRoom(room,key,revision));
}
export default {async fetch(request:Request,env:Env):Promise<Response>{
 const url=new URL(request.url);if(!url.pathname.startsWith('/api/chess')){
  const asset=await env.ASSETS.fetch(/^\/v[123]\/?$/.test(url.pathname)?new Request(new URL('/index.html',url),request):request);
  // Older Android archives stay on the primary host without inflating each Sites upload.
  if(asset.status===404&&(url.pathname==='/downloads/stockfish-19-full.wasm'||/^\/downloads\/naqlah-(?:android-studio-)?\d+\.\d+\.\d+\.(?:apk|zip)$/.test(url.pathname)))return Response.redirect('https://naqla-beta.vercel.app'+url.pathname,302);
  return asset;
 }
 const origin=request.headers.get('Origin'),allowed=!origin||origin===url.origin||['https://naqla-beta.vercel.app','https://appassets.androidplatform.net'].includes(origin)||(['localhost','127.0.0.1'].includes(url.hostname)&&/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin));
 if(!allowed)return json({error:'العنوان ده غير مسموح له باستخدام الخدمة.'},403);
 const headers={'Access-Control-Allow-Origin':origin??url.origin,'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Vary':'Origin'};
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 let response:Response;try{response=await api(request,env);}catch(e){response=json({error:e instanceof ApiError?e.message:'حصل خطأ في خدمة اللعب. جرّب تاني بعد لحظة.'},e instanceof ApiError?e.status:500);}
 for(const [name,value]of Object.entries(headers))response.headers.set(name,value);return response;
}};
