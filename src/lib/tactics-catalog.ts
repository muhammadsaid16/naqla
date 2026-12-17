import {isPuzzleLevel,puzzleLevel,levelForRating,type PuzzleLevelId} from './puzzle-difficulty';
import data from '../data/rush-puzzles.json';
import {Chess} from 'chess.js';
import type {Tactic,RushDraft,RushMode} from './training-types';
export const tactics:Tactic[]=data;
const byId=new Map(tactics.map(p=>[p.id,p]));
export const tacticById=(id:string)=>byId.get(id);
export function randomSeed(){return crypto.getRandomValues(new Uint32Array(1))[0];}
export function shuffled<T>(input:readonly T[],seed:number):T[]{
 const output=[...input];let n=seed|0;const rand=()=>{n=(n+0x6D2B79F5)|0;let t=Math.imul(n^(n>>>15),1|n);t^=t+Math.imul(t^(t>>>7),61|t);return((t^(t>>>14))>>>0)/4294967296;};
 for(let i=output.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[output[i],output[j]]=[output[j],output[i]];}return output;
}
export function rushQueue(seed:number,length=120,level?:PuzzleLevelId){
 const pool=shuffled(level?tactics.filter(p=>levelForRating(p.rating).id===level):tactics,seed),queue:Tactic[]=[],band=level?puzzleLevel(level):null;
 for(let i=0;i<Math.min(length,pool.length);i++){const target=Math.min(band?Math.min(2900,band.max-1):2900,Math.max(500,band?.min??0)+Math.floor(i/3)*100);let at=0;for(let j=1;j<pool.length;j++)if(Math.abs(pool[j].rating-target)<Math.abs(pool[at].rating-target))at=j;queue.push(pool.splice(at,1)[0]);}return queue.map(p=>p.id);
}
export function newRush(mode:RushMode,now=Date.now(),level?:PuzzleLevelId):RushDraft{return{id:crypto.randomUUID(),mode,...(level?{level}:{}),startedAt:now,deadline:mode==='survival'?null:now+Number(mode)*60000,queue:rushQueue(randomSeed(),120,level),index:0,moves:[],attempts:[]};}
export function tacticPosition(puzzle:Tactic,moves:readonly string[]){const game=new Chess(puzzle.fen);for(const move of moves)game.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]});return game;}
export function tacticMove(puzzle:Tactic,moves:string[],uci:string):{correct:boolean;done:boolean;moves:string[]}{
 const game=tacticPosition(puzzle,moves);game.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});
 if(game.isCheckmate())return{correct:true,done:true,moves:[...moves,uci]};
 if(uci!==puzzle.line[moves.length])return{correct:false,done:true,moves:[...moves,uci]};
 const line=[...moves,uci],reply=puzzle.line[line.length];if(reply){game.move({from:reply.slice(0,2),to:reply.slice(2,4),promotion:reply[4]});line.push(reply);}
 return{correct:true,done:line.length>=puzzle.line.length||game.isGameOver(),moves:line};
}
export function readRushDraft(value:unknown):RushDraft|null{
 try{const d=value as RushDraft;if(!d||(d.level!==undefined&&!isPuzzleLevel(d.level))||typeof d.id!=='string'||d.id.length>100||!['3','5','survival'].includes(d.mode)||!Number.isFinite(d.startedAt)||d.startedAt<=0||d.startedAt>Date.now()+60000||d.startedAt<Date.now()-7*86400000||d.deadline!==(d.mode==='survival'?null:d.startedAt+Number(d.mode)*60000)||!Array.isArray(d.queue)||d.queue.length!==120||new Set(d.queue).size!==120||!d.queue.every(id=>{const p=tacticById(id);return !!p&&(!d.level||levelForRating(p.rating).id===d.level);})||!Number.isInteger(d.index)||d.index<0||d.index>=120||!Array.isArray(d.attempts)||d.attempts.length!==d.index||!Array.isArray(d.moves)||d.moves.length%2!==0)return null;
  for(let i=0;i<d.attempts.length;i++){const a=d.attempts[i],p=tacticById(d.queue[i])!;if(a.puzzleId!==p.id||a.fen!==p.fen||JSON.stringify(a.solution)!==JSON.stringify(p.line))return null;}
  const p=tacticById(d.queue[d.index])!;if(d.moves.length>=p.line.length||!d.moves.every((m,i)=>m===p.line[i]))return null;tacticPosition(p,d.moves);return d;
 }catch{return null;}
}
