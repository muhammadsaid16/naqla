import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { playUci } from '../src/lib/analysis';
import { practicalTasks, transferPuzzles, nextTransfer, distinctSuccesses } from '../src/lib/transfer';
import { endgameDrills, endgamePosition, newEndgameRun, saveEndgameRun, endgameAdvice } from '../src/lib/endgames';
import { freshProgress, allPuzzles, recordAttempt, localDate } from '../src/lib/progress';
import { effectiveMastery, ensureDailyPlan, recordPractical, validatePractical } from '../src/lib/learning';
import { parseProgress } from '../src/lib/backup';
import type { EndgameRun, PracticalAssessment } from '../src/lib/types';

const now=new Date(2026,11,15,12).getTime();
function practical():PracticalAssessment{return{at:now,answers:practicalTasks.map(p=>({taskId:p.id,skill:p.skill,played:p.solution,correct:true,loss:0}))};}
function endedRun(fen:string,moves:string[],assisted=false):EndgameRun {
  const drill=endgameDrills[0];
  // Replay legal moves from a known curriculum root; never invent a terminal flag.
  const game=new Chess(fen);for(const move of moves)playUci(game,move);
  return{id:'run-1',drillId:drill.id,pgn:game.pgn(),assisted,finished:game.isGameOver()};
}

describe('held-out practical assessment and transfer positions',()=>{
  it.each([...transferPuzzles,...practicalTasks])('$id starts with a legal side to move and a legal target',p=>{const game=new Chess(p.fen);expect(game.isGameOver()).toBe(false);const king=game.board().flat().find(k=>k?.type==='k'&&k.color!==game.turn())!;expect(game.isAttacked(king.square,game.turn())).toBe(false);expect(playUci(game,p.solution)).toBeTruthy();});
  it('holds out assessment positions and gives two items per skill',()=>{const keys=new Set(allPuzzles(freshProgress()).map(p=>p.fen.split(' ').slice(0,4).join(' ')));for(const p of practicalTasks)expect(keys.has(p.fen.split(' ').slice(0,4).join(' '))).toBe(false);for(const skill of ['tactics','safety','calculation','endgame'])expect(practicalTasks.filter(p=>p.skill===skill)).toHaveLength(2);});
  it('counts different independently solved positions and prefers an unseen sibling',()=>{const task=transferPuzzles[0];let p=recordAttempt(freshProgress(),task,true,false,now);p=recordAttempt(p,task,true,false,now);expect(distinctSuccesses(p,'fork')).toBe(1);const next=nextTransfer(p,task)!;expect(next.id).not.toBe(task.id);expect(next.theme).toBe('fork');p=recordAttempt(p,next,true,true,now);expect(distinctSuccesses(p,'fork')).toBe(1);expect(nextTransfer(p,task)?.id).not.toBe(next.id);});
  it('uses practical performance in the plan without inflating practice counters',()=>{const original=ensureDailyPlan(freshProgress(),now);const value=practical();value.answers=value.answers.map(a=>a.skill==='endgame'?{...a,played:null,correct:false,loss:null}:a);const p=recordPractical(original,value);expect(p.skills).toEqual(original.skills);expect(effectiveMastery(p,'endgame')).toBe(0);expect(p.plans[localDate(now)].items.some(i=>i.kind==='endgame')).toBe(true);expect(p.plans[localDate(now)].done).toEqual([]);});
  it('keeps completed daily tasks when a new assessment is saved',()=>{const p=ensureDailyPlan(freshProgress(),now);p.plans[localDate(now)].done=[p.plans[localDate(now)].items[0].id];const result=recordPractical(p,practical());expect(result.plans).toEqual(p.plans);});
  it('rejects duplicate answers, illegal moves and inconsistent score flags',()=>{const value=practical();expect(validatePractical(value)).toBe(true);expect(validatePractical({...value,answers:[value.answers[0],...value.answers.slice(0,-1)]})).toBe(false);expect(validatePractical({...value,answers:value.answers.map((a,i)=>i? a:{...a,correct:false})})).toBe(false);expect(validatePractical({...value,answers:value.answers.map((a,i)=>i? a:{...a,played:'a1a8'})})).toBe(false);});
});
describe('complete endgames',()=>{
  it.each(endgameDrills)('$id has legal winning material and can resume its root',drill=>{const run=newEndgameRun(drill);const game=endgamePosition(run);expect(game.fen()).toBe(drill.fen);expect(game.turn()).toBe(drill.color);expect(game.isGameOver()).toBe(false);const pieces=game.board().flat().filter(p=>p!==null);expect(pieces).toHaveLength(3);expect(pieces.filter(p=>p.type===drill.piece&&p.color===drill.color)).toHaveLength(1);});
  it('counts mate only once and keeps assistance after a resumed save',()=>{const drill=endgameDrills[0];const game=new Chess(drill.fen);['d5g5','h8h7','g5g7'].forEach(m=>playUci(game,m));expect(game.isCheckmate()).toBe(true);const initial={...newEndgameRun(drill),id:'complete-1'};let p=saveEndgameRun(freshProgress(),{...initial,assisted:true},now);p=saveEndgameRun(p,{...initial,pgn:game.pgn(),finished:true},now);expect(p.endgames[drill.id]).toMatchObject({attempts:1,wins:1,cleanWins:0,bestMoves:2});expect(p.endgameRun?.pgn).toContain('1-0');expect(saveEndgameRun(p,p.endgameRun!,now)).toBe(p);expect(parseProgress(JSON.parse(JSON.stringify(p)))).toEqual(p);});
  it('records loss of the queen as a completed draw, never a win',()=>{const drill=endgameDrills[0];const run=endedRun(drill.fen,['d5g8','h8g8']);const p=saveEndgameRun(freshProgress(),run,now);expect(p.endgames[drill.id]).toMatchObject({attempts:1,wins:0,cleanWins:0,bestMoves:null});expect(p.endgameRun?.pgn).toContain('1/2-1/2');});
  it('unfinished play and hints do not count as completed wins',()=>{const run=newEndgameRun(endgameDrills[0]);let p=saveEndgameRun(freshProgress(),run,now);expect(p.endgames).toEqual({});p=saveEndgameRun(p,{...run,assisted:true},now);expect(p.endgameRun?.assisted).toBe(true);expect(p.endgames).toEqual({});});
  it('marks the daily ending task only on actual mate',()=>{const value=practical();value.answers=value.answers.map(a=>a.skill==='endgame'?{...a,played:null,correct:false,loss:null}:a);const p=recordPractical(freshProgress(),value);const plan=p.plans[localDate(now)];expect(plan.items.find(i=>i.kind==='endgame')?.target).toBe('queen-close');const game=new Chess(endgameDrills[0].fen);['d5g5','h8h7','g5g7'].forEach(m=>playUci(game,m));const run={...newEndgameRun(endgameDrills[0]),pgn:game.pgn(),finished:true};const completed=saveEndgameRun(p,run,now);expect(completed.plans[localDate(now)].done).toContain('endgame:queen-close');});
  it('rejects a run that replaces the curriculum starting position',()=>{const run=endedRun('5k2/8/5K2/8/8/8/8/R7 w - - 0 1',['a1a8']);expect(()=>endgamePosition(run)).toThrow('بداية التدريب');expect(()=>parseProgress({...freshProgress(),endgameRun:run})).toThrow('المحفوظ');});
  it('restores old backups and round-trips unfinished assisted games',()=>{const p=freshProgress();const {practical:_p,endgames:_e,endgameRun:_r,...legacy}=p;expect(parseProgress(legacy)).toEqual(p);const saved=saveEndgameRun(p,{...newEndgameRun(endgameDrills[0]),assisted:true},now);expect(parseProgress(JSON.parse(JSON.stringify(saved)))).toEqual(saved);});
  it('explains stalemate and lost mating material without calling them success',()=>{expect(endgameAdvice(new Chess('7k/5K2/6Q1/8/8/8/8/8 b - - 0 1'),'w')).toContain('الخنق');expect(endgameAdvice(new Chess('7k/8/8/8/8/8/8/K7 w - - 0 1'),'w')).toContain('غير كافية');});
});
