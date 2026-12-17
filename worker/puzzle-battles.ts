import type {D1Database} from '@cloudflare/workers-types';
import {Chess} from 'chess.js';
import {randomSeed,rushQueue,tacticById,tacticMove,tacticPosition} from '../src/lib/tactics-catalog';
import type {BattleView,RushAttempt} from '../src/lib/training-types';
import {ApiError} from './errors';
type Participant={key:string;name:string;index:number;moves:string[];attempts:RushAttempt[];revision:number;done:boolean;last:BattleView['last']};
export type Battle={id:string;state:BattleView['state'];players:Participant[];queue:string[];createdAt:number;startedAt:number|null;endsAt:number|null};
const schema=new WeakMap<D1Database,Promise<unknown>>();
function ensureSchema(db:D1Database){let promise=schema.get(db);if(!promise){promise=db.prepare('CREATE TABLE IF NOT EXISTS puzzle_battles (id TEXT PRIMARY KEY, state TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)').run().catch(e=>{schema.delete(db);throw e;});schema.set(db,promise);}return promise;}
const newPlayer=(key:string,name:string):Participant=>({key,name,index:0,moves:[],attempts:[],revision:0,done:false,last:null});
export const battleScore=(p:Participant)=>p.attempts.filter(a=>a.status==='solved').length;
export const battleMistakes=(p:Participant)=>p.attempts.filter(a=>a.status==='wrong'||a.status==='skipped').length;
export function settleBattle(battle:Battle,now:number):Battle{if(battle.state==='active'&&((battle.endsAt!==null&&now>=battle.endsAt)||battle.players.every(p=>p.done)))return{...battle,state:'finished'};return battle;}
export function battleWinner(battle:Battle):BattleView['winner']{if(battle.state!=='finished')return null;const [a,b]=battle.players,score=battleScore(a)-battleScore(b);if(score)return score>0?0:1;const mistakes=battleMistakes(a)-battleMistakes(b);return mistakes===0?'draw':mistakes<0?0:1;}
export function battleView(input:Battle,key:string,now:number):BattleView{
 const battle=settleBattle(input,now),you=battle.players.findIndex(p=>p.key===key);if(you<0)throw new ApiError('الدعوة دي مش مرتبطة بهوية لعبك.',403);const me=battle.players[you],puzzle=battle.state==='active'&&!me.done?tacticById(battle.queue[me.index]):undefined;
 return{id:battle.id,state:battle.state,you:you as 0|1,players:battle.players.map(p=>({name:p.name,score:battleScore(p),mistakes:battleMistakes(p),done:p.done})),puzzle:puzzle?{id:puzzle.id,fen:tacticPosition(puzzle,me.moves).fen(),rating:puzzle.rating,turn:new Chess(puzzle.fen).turn()}:null,step:me.moves.length,index:me.index,revision:me.revision,serverNow:now,startedAt:battle.startedAt,endsAt:battle.endsAt,winner:battleWinner(battle),last:me.last,attempts:battle.state==='finished'?me.attempts:[]};
}
export function applyBattleAction(input:Battle,key:string,data:Record<string,unknown>,now:number):Battle{
 let battle=settleBattle(structuredClone(input),now);const action=String(data.action),i=battle.players.findIndex(p=>p.key===key);if(i<0)throw new ApiError('انضم بالدعوة الأول.',403);const me=battle.players[i];
 if(action==='battle-state'||battle.state==='finished'||battle.state==='cancelled')return battle;
 if(action==='battle-start'){
  if(i!==0)throw new ApiError('صاحب الدعوة فقط يقدر يبدأ.',403);if(battle.state!=='waiting')return battle;if(battle.players.length!==2)throw new ApiError('استنى صاحبك ينضم.');
  return{...battle,state:'active',startedAt:now+3000,endsAt:now+183000};
 }
 if(action==='battle-cancel'){if(i!==0||battle.state!=='waiting')throw new ApiError('إلغاء الدعوة متاح لصاحبها قبل البداية فقط.',409);return{...battle,state:'cancelled'};}
 if(battle.state!=='active'||!battle.startedAt||now<battle.startedAt)throw new ApiError('الجولة لسه مبدأتش. استنى العد التنازلي.',409);
 if(data.revision!==me.revision)throw new ApiError('الموقف اتحدث. بنرجّع آخر حالة.',409);
 if(me.done)throw new ApiError('جولتك خلصت. استنى نتيجة صاحبك.',409);
 if(action==='battle-finish'){me.done=true;me.revision++;return settleBattle(battle,now);}
 if(!['battle-move','battle-skip'].includes(action))throw new ApiError('الطلب غير مدعوم.');
 const puzzle=tacticById(battle.queue[me.index])!;let answer:{correct:boolean;done:boolean;moves:string[]};
 if(action==='battle-skip')answer={correct:false,done:true,moves:me.moves};
 else{const uci=data.move;if(typeof uci!=='string'||!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci))throw new ApiError('النقلة غير صالحة.');try{answer=tacticMove(puzzle,me.moves,uci);}catch{throw new ApiError('النقلة غير قانونية.');}}
 me.revision++;me.last=answer.correct?'correct':'wrong';
 if(answer.done){me.attempts.push({puzzleId:puzzle.id,fen:puzzle.fen,solution:puzzle.line,moves:answer.moves,rating:puzzle.rating,themes:puzzle.themes,status:action==='battle-skip'?'skipped':answer.correct?'solved':'wrong'});me.moves=[];me.index++;me.done=battleMistakes(me)>=3||me.index>=battle.queue.length;me.last=answer.correct?'next':'wrong';}
 else me.moves=answer.moves;
 return settleBattle(battle,now);
}
export async function battleRequest(db:D1Database,key:string,name:string,data:Record<string,unknown>):Promise<BattleView>{
 await ensureSchema(db);const action=String(data.action),now=Date.now();
 if(action==='battle-create'){const battle:Battle={id:crypto.randomUUID().replaceAll('-','').slice(0,16),state:'waiting',players:[newPlayer(key,name)],queue:rushQueue(randomSeed()),createdAt:now,startedAt:null,endsAt:null};await db.prepare('INSERT INTO puzzle_battles (id,state,updated_at) VALUES (?,?,?)').bind(battle.id,JSON.stringify(battle),now).run();return battleView(battle,key,now);}
 const id=String(data.id??'');if(!/^[a-f0-9]{16}$/.test(id))throw new ApiError('رابط منافسة الألغاز غير صالح.');
 if(!['battle-state','battle-join','battle-start','battle-cancel','battle-move','battle-skip','battle-finish'].includes(action))throw new ApiError('الطلب غير مدعوم.');
 for(let retry=0;retry<4;retry++){
  const row=await db.prepare('SELECT state,revision FROM puzzle_battles WHERE id=?').bind(id).first<{state:string;revision:number}>();if(!row)throw new ApiError('المنافسة مش موجودة أو الرابط انتهى.',404);
  const stored=JSON.parse(row.state) as Battle;let next:Battle;
  if(action==='battle-join'&&!stored.players.some(p=>p.key===key)){
   if(now-stored.createdAt>86400000)throw new ApiError('رابط الدعوة انتهى. اطلب دعوة جديدة.',410);
   if(stored.state!=='waiting'||stored.players.length>=2)throw new ApiError('المنافسة بدأت أو اكتمل عددها.',409);next={...stored,players:[...stored.players,newPlayer(key,name)]};
  }else next=applyBattleAction(stored,key,action==='battle-join'?{action:'battle-state'}:data,now);
  if(JSON.stringify(stored)!==JSON.stringify(next)){
   const update=await db.prepare('UPDATE puzzle_battles SET state=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?').bind(JSON.stringify(next),now,id,row.revision).run();if(!update.meta.changes)continue;
  }
  return battleView(next,key,now);
 }
 throw new ApiError('المنافسة اتحدثت في نفس اللحظة. جرّب تاني.',409);
}
