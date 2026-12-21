import {tactics,shuffled} from './tactics-catalog';
import {puzzleLevels,puzzleLevel,levelForRating,type PuzzleLevelId} from './puzzle-difficulty';
import {learningFit} from './adaptive-learning';
import type {Progress,Puzzle,Schedule} from './types';
import type {Tactic} from './training-types';
export const levelPuzzleId=(id:string)=>'level-'+id;
const banks=new Map(puzzleLevels.map(level=>[level.id,tactics.filter(p=>levelForRating(p.rating).id===level.id).sort((a,b)=>a.rating-b.rating||(a.id<b.id?-1:a.id>b.id?1:0))]));
/** A stable, compact path across the rating band; retain previous attempts when reducing an older path. */
export function levelTactics(level:PuzzleLevelId,schedules:Record<string,Schedule>={}){
 const bank=banks.get(level)!,count=Math.min(puzzleLevel(level).count,bank.length);
 const preferred=Array.from({length:count},(_,index)=>bank[Math.floor(index*(bank.length-1)/Math.max(1,count-1))]);
 const visited=bank.filter(p=>schedules[levelPuzzleId(p.id)]).sort((a,b)=>Number((schedules[levelPuzzleId(b.id)]?.successes??0)>0)-Number((schedules[levelPuzzleId(a.id)]?.successes??0)>0));
 return [...new Map([...visited,...preferred].map(p=>[p.id,p])).values()].slice(0,count);
}
export function levelPuzzle(p:Tactic):Puzzle{
 const skill=p.themes.includes('endgame')?'endgame':p.themes.includes('hangingPiece')?'safety':p.line.length>=5?'calculation':'tactics';
 return{rating:p.rating,id:levelPuzzleId(p.id),fen:p.fen,solution:p.line[0],line:p.line,title:'لغز مستوى '+levelForRating(p.rating).name,description:'موقف من مكتبة المستويات. راجع الفكرة بهدوء مع Stockfish.',skill,source:'starter',createdAt:0,decisions:Math.min(3,Math.ceil(p.line.length/2))};
}
export function nextLevelPuzzle(level:PuzzleLevelId,schedules:Record<string,Schedule>,seed:number,current?:string,now=Date.now(),progress?:Progress){
 const rank=(p:Tactic)=>{const s=schedules[levelPuzzleId(p.id)];return !s?1:s.due<=now?(s.successes?2:0):3;};
 return shuffled(levelTactics(level,schedules),seed).filter(p=>p.id!==current).sort((a,b)=>rank(a)-rank(b)||(progress?learningFit(progress,levelPuzzle(b))-learningFit(progress,levelPuzzle(a)):0))[0];
}
export function levelProgress(level:PuzzleLevelId,schedules:Record<string,Schedule>){const pool=levelTactics(level,schedules);return{total:pool.length,solved:pool.filter(p=>(schedules[levelPuzzleId(p.id)]?.successes??0)>0).length};}
