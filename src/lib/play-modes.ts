import { Chess } from 'chess.js';
import { localDate } from './progress';
import { playUci, uci } from './analysis';
import { botById } from './bots';
import type { BotCup, MatchRecord, Progress, Variant } from './types';

export const variantNames:Record<Variant,string> = {standard:'شطرنج عادي',hill:'ملك التل', 'three-check':'ثلاث كشّات'};
export const variantDescriptions:Record<Variant,string> = {standard:'القواعد المعتادة، والفوز بكش مات.',hill:'اكسب بوصول ملكك بأمان إلى d4 أو e4 أو d5 أو e5، أو بكش مات.', 'three-check':'اكسب بتوجيه الكش للمرة الثالثة، أو بكش مات. الكش المكتشف والمزدوج يُحسبان مرة لكل نقلة.'};
export function checkCounts(game:Chess) {
  const counts={w:0,b:0};const history=game.history({verbose:true});
  for(const move of history)if(new Chess(move.after).isCheck())counts[move.color]++;
  return counts;
}
export function variantWinner(game:Chess,variant:Variant):'w'|'b'|null {
  if(variant==='hill')for(const color of ['w','b'] as const)if(['d4','e4','d5','e5'].some(s=>{const p=game.get(s as 'd4');return p?.type==='k'&&p.color===color;}))return color;
  if(variant==='three-check'){const counts=checkCounts(game);if(counts.w>=3)return'w';if(counts.b>=3)return'b';}
  return game.isCheckmate()?(game.turn()==='w'?'b':'w'):null;
}
export function matchResult(game:Chess,variant:Variant,resigned:boolean,color:'w'|'b',timedOut=false):MatchRecord['result'] {
  const winner=variantWinner(game,variant);if(winner)return winner==='w'?'1-0':'0-1';
  if(resigned||timedOut)return color==='w'?'0-1':'1-0';return game.isDraw()?'1/2-1/2':'*';
}
export function validMatch(record:MatchRecord):boolean {
  if(!record||typeof record.id!=='string'||!record.id.length||record.id.length>150||![record.at,record.updatedAt].every(n=>Number.isFinite(n)&&n>=0)||record.updatedAt<record.at||!['w','b'].includes(record.color)||!['bots','coach','friend','variant','cup','online'].includes(record.mode)||!['*','1-0','0-1','1/2-1/2'].includes(record.result)||!['standard','hill','three-check'].includes(record.variant)||typeof record.assisted!=='boolean'||!Number.isInteger(record.botRank)||record.botRank<0||record.botRank>65||!(record.botId===null||!!botById(record.botId))||typeof record.pgn!=='string'||record.pgn.length>20000||(record.cupId!==undefined&&(typeof record.cupId!=='string'||record.cupId.length>150)))return false;
  try{const game=new Chess();game.loadPgn(record.pgn);return game.history().length<=600;}catch{return false;}
}
export function recordMatch(progress:Progress,match:MatchRecord):Progress {
  if(!validMatch(match))throw new Error('المباراة غير صالحة للحفظ.');
  const old=progress.matches.find(m=>m.id===match.id);
  // Finished records are immutable; a resumed tab cannot award the same result again.
  if(old?.result!=='*'&&old!==undefined)return progress;
  const value={...match,at:old?.at??match.at,assisted:match.assisted||!!old?.assisted};
  let cup=progress.botCup;
  if(cup&&!cup.failed&&match.mode==='cup'&&match.cupId===cup.id&&match.botId===cup.opponents[cup.round]&&match.result!=='*'&&match.result!=='1/2-1/2') {
    const won=match.result===(match.color==='w'?'1-0':'0-1');cup={...cup,round:cup.round+Number(won),failed:!won,assisted:cup.assisted||value.assisted};
  }
  return {...progress,matches:[...progress.matches.filter(m=>m.id!==match.id),value].slice(-100),botCup:cup,sessions:[...new Set([...progress.sessions,localDate(match.updatedAt)])].slice(-366)};
}
export function validCup(cup:BotCup):boolean {return !!cup&&typeof cup.id==='string'&&cup.id.length>0&&cup.id.length<=150&&Array.isArray(cup.opponents)&&cup.opponents.length===3&&cup.opponents.every(id=>!!botById(id))&&new Set(cup.opponents).size===3&&Number.isInteger(cup.round)&&cup.round>=0&&cup.round<=3&&typeof cup.assisted==='boolean'&&typeof cup.failed==='boolean';}
export function newCup():BotCup{return{id:crypto.randomUUID(),opponents:['bot-12','bot-30','bot-52'],round:0,assisted:false,failed:false};}
export function toggleFavorite(progress:Progress,id:string):Progress {if(!botById(id))return progress;return {...progress,favoriteBots:progress.favoriteBots.includes(id)?progress.favoriteBots.filter(x=>x!==id):[...progress.favoriteBots,id]};}
/** Variants use their real terminal rules and avoid allowing an immediate variant win. */
export function variantChoice(game:Chess,variant:Variant,preferred:string):string {
  if(variant==='standard')return preferred;
  const side=game.turn(),legal=game.moves({verbose:true}).map(uci);
  const safe:string[]=[];
  for(const move of legal){const next=new Chess();next.loadPgn(game.pgn());playUci(next,move);if(variantWinner(next,variant)===side)return move;
    const loses=next.moves({verbose:true}).some(reply=>{const after=new Chess();after.loadPgn(next.pgn());playUci(after,uci(reply));return variantWinner(after,variant)!==null;});if(!loses)safe.push(move);
  }
  return safe.includes(preferred)?preferred:safe[0]??preferred;
}
