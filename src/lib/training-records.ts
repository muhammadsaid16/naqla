import {isPuzzleLevel,levelForRating} from './puzzle-difficulty';
import {Chess} from 'chess.js';
import {playUci} from './analysis';
import {localDate} from './progress';
import type {Progress,Puzzle} from './types';
import type {RushAttempt,RushRun,VisionRun} from './training-types';
const square=(v:unknown):v is string=>typeof v==='string'&&/^[a-h][1-8]$/.test(v);
const number=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const short=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=100;
export function validRushAttempt(a:RushAttempt){
 try{
  if(!a||!short(a.puzzleId)||!number(a.rating)||a.rating>4000||!Array.isArray(a.themes)||a.themes.length>30||!a.themes.every(short)||!Array.isArray(a.solution)||a.solution.length<1||a.solution.length>15||!Array.isArray(a.moves)||a.moves.length>15||!['solved','wrong','skipped','timeout'].includes(a.status))return false;
  const solution=new Chess(a.fen),played=new Chess(a.fen);a.solution.forEach(m=>playUci(solution,m));a.moves.forEach(m=>playUci(played,m));
  if(a.status==='solved'&&!(played.isCheckmate()||a.moves.length===a.solution.length&&a.moves.every((m,i)=>m===a.solution[i])))return false;
  if(a.status==='wrong'&&(!a.moves.length||a.moves.length%2!==1||!a.moves.slice(0,-1).every((m,i)=>m===a.solution[i])||a.moves.at(-1)===a.solution[a.moves.length-1]))return false;
  if((a.status==='skipped'||a.status==='timeout')&&(a.moves.length%2!==0||!a.moves.every((m,i)=>m===a.solution[i])))return false;
  return true;
 }catch{return false;}
}
export function validRushRun(run:RushRun){return !!run&&(run.level===undefined||isPuzzleLevel(run.level)&&run.mode!=='battle'&&Array.isArray(run.attempts)&&run.attempts.every(a=>levelForRating(a?.rating)?.id===run.level))&&short(run.id)&&number(run.at)&&run.at>0&&['3','5','survival','battle'].includes(run.mode)&&number(run.duration)&&run.duration<=7*86400000&&['time','mistakes','finished','deck'].includes(run.reason)&&Array.isArray(run.attempts)&&run.attempts.length<=120&&run.attempts.every(validRushAttempt)&&new Set(run.attempts.map(a=>a.puzzleId)).size===run.attempts.length&&rushMistakes(run)<=3&&(run.reason!=='mistakes'||rushMistakes(run)===3)&&(run.mode==='survival'?run.reason!=='time':run.duration<=(run.mode==='5'?300000:180000));}
export function validVisionRun(run:VisionRun){
 try{return !!run&&short(run.id)&&number(run.at)&&run.at>0&&number(run.duration)&&run.duration<=3600000&&['coordinates','moves','mixed'].includes(run.mode)&&['w','b','mixed'].includes(run.orientation)&&typeof run.coordinates==='boolean'&&Array.isArray(run.answers)&&run.answers.length<=500&&run.answers.every(a=>a&&square(a.target)&&square(a.chosen)&&short(a.label)&&['w','b'].includes(a.orientation)&&['coordinates','moves'].includes(a.kind)&&number(a.ms)&&a.ms<=3600000&&!!new Chess(a.fen));}catch{return false;}
}
export const rushScore=(run:RushRun)=>run.attempts.filter(a=>a.status==='solved').length;
export const rushMistakes=(run:RushRun)=>run.attempts.filter(a=>a.status==='wrong'||a.status==='skipped').length;
export function rushPuzzle(attempt:RushAttempt,at=Date.now()):Puzzle{
 const skill=attempt.themes.includes('endgame')?'endgame':attempt.themes.includes('hangingPiece')?'safety':attempt.solution.length>=5?'calculation':'tactics';
 return {rating:attempt.rating,id:'rush-'+attempt.puzzleId,fen:attempt.fen,solution:attempt.solution[0],line:attempt.solution,title:'راجع موقفًا من سباق الألغاز',description:'موقف من قاعدة Lichess المفتوحة ظهر في تحدي السرعة. خُد وقتك وراجع الفكرة مع Stockfish.',skill,source:'starter',createdAt:at,decisions:Math.min(3,Math.ceil(attempt.solution.length/2))};
}
export function saveRushRun(progress:Progress,run:RushRun):Progress{
 if(!validRushRun(run)||progress.rushRuns.some(r=>r.id===run.id))return progress;
 const missed=run.attempts.filter(a=>a.status==='wrong'||a.status==='skipped').map(a=>rushPuzzle(a,run.at));
 const puzzles=[...missed,...progress.puzzles.filter(p=>!missed.some(m=>m.id===p.id))].slice(0,150),schedules={...progress.schedules};
 for(const id of Object.keys(schedules))if(id.startsWith('rush-')&&!puzzles.some(p=>p.id===id)&&!schedules[id].evidenceAt&&!schedules[id].helpDay)delete schedules[id];
 for(const puzzle of missed){const previous=schedules[puzzle.id];schedules[puzzle.id]=previous??{due:run.at,interval:0,ease:2.3,repetitions:0,attempts:0,successes:0};}
 return {...progress,puzzles,schedules,rushRuns:[...progress.rushRuns,run].slice(-30),sessions:[...new Set([...progress.sessions,localDate(run.at)])].slice(-366)};
}
export function saveVisionRun(progress:Progress,run:VisionRun):Progress{
 if(!validVisionRun(run)||progress.visionRuns.some(r=>r.id===run.id))return progress;
 return {...progress,visionRuns:[...progress.visionRuns,run].slice(-30),sessions:[...new Set([...progress.sessions,localDate(run.at)])].slice(-366)};
}
