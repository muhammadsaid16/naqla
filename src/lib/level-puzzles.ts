import {tactics,shuffled} from './tactics-catalog';
import {levelForRating,type PuzzleLevelId} from './puzzle-difficulty';
import type {Puzzle,Schedule} from './types';
import type {Tactic} from './training-types';
export const levelPuzzleId=(id:string)=>'level-'+id;
export const levelTactics=(level:PuzzleLevelId)=>tactics.filter(p=>levelForRating(p.rating).id===level);
export function levelPuzzle(p:Tactic):Puzzle{
 const skill=p.themes.includes('endgame')?'endgame':p.themes.includes('hangingPiece')?'safety':p.line.length>=5?'calculation':'tactics';
 return{id:levelPuzzleId(p.id),fen:p.fen,solution:p.line[0],line:p.line,title:'لغز مستوى '+levelForRating(p.rating).name,description:'موقف من مكتبة المستويات. راجع الفكرة بهدوء مع Stockfish.',skill,source:'starter',createdAt:0,decisions:Math.min(3,Math.ceil(p.line.length/2))};
}
export function nextLevelPuzzle(level:PuzzleLevelId,schedules:Record<string,Schedule>,seed:number,current?:string,now=Date.now()){
 const rank=(p:Tactic)=>{const s=schedules[levelPuzzleId(p.id)];return !s?0:s.due<=now?(s.successes?2:1):3;};
 return shuffled(levelTactics(level),seed).filter(p=>p.id!==current).sort((a,b)=>rank(a)-rank(b))[0];
}
export function levelProgress(level:PuzzleLevelId,schedules:Record<string,Schedule>){const pool=levelTactics(level);return{total:pool.length,solved:pool.filter(p=>(schedules[levelPuzzleId(p.id)]?.successes??0)>0).length};}
