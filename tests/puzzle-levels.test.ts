import {describe,it,expect} from 'vitest';
import {puzzleLevels,levelForRating} from '../src/lib/puzzle-difficulty';
import {levelTactics,levelPuzzle,levelProgress,nextLevelPuzzle} from '../src/lib/level-puzzles';
import {tactics,rushQueue,newRush,readRushDraft,tacticById} from '../src/lib/tactics-catalog';
import {validRushRun} from '../src/lib/training-records';
import {freshProgress,recordAttempt} from '../src/lib/progress';
import {parseProgress} from '../src/lib/backup';
import {coachSession} from '../src/lib/coach';
describe('puzzle difficulty levels',()=>{
 it('assigns boundaries once and builds shorter, distinct paths across six rating bands',()=>{expect([0,799,800,1199,1200,1599,1600,1999,2000,2399,2400,3500].map(r=>levelForRating(r).id)).toEqual(['first-steps','first-steps','beginner','beginner','intermediate','intermediate','advanced','advanced','expert','expert','master','master']);const all=puzzleLevels.flatMap(l=>{const pool=levelTactics(l.id);expect(pool).toHaveLength(l.count);expect(pool.every(p=>p.rating>=l.min&&p.rating<l.max)).toBe(true);return pool.map(p=>p.id);});expect(new Set(all).size).toBe(270);});

 it('preserves earlier solves and failed attempts outside the reduced selection and keeps membership stable',()=>{
  const base=freshProgress(),level='beginner',preferred=levelTactics(level),outside=tactics.filter(p=>levelForRating(p.rating).id===level&&!preferred.some(chosen=>chosen.id===p.id));
  for(const [index,p]of outside.slice(0,2).entries())base.schedules['level-'+p.id]={due:0,interval:0,ease:2.3,repetitions:0,attempts:1,successes:index===0?1:0};
  const pool=levelTactics(level,base.schedules);expect(pool).toHaveLength(30);expect(pool.map(p=>p.id)).toEqual(expect.arrayContaining(outside.slice(0,2).map(p=>p.id)));expect(levelProgress(level,base.schedules)).toEqual({total:30,solved:1});
  const next=nextLevelPuzzle(level,base.schedules,4);base.schedules['level-'+next.id]={due:0,interval:0,ease:2.3,repetitions:0,attempts:1,successes:1};
  expect(new Set(levelTactics(level,base.schedules).map(p=>p.id))).toEqual(new Set(pool.map(p=>p.id)));
 });
 it('counts a previously completed large level as complete without deleting its saved records',()=>{
  const base=freshProgress();for(const p of tactics.filter(p=>levelForRating(p.rating).id==='master').slice(0,100))base.schedules['level-'+p.id]={due:0,interval:0,ease:2.3,repetitions:0,attempts:1,successes:1};
  expect(levelProgress('master',base.schedules)).toEqual({total:70,solved:70});expect(Object.keys(base.schedules)).toHaveLength(100);expect(parseProgress(base).schedules).toEqual(base.schedules);
 });
 it('keeps every fixed-level rush inside the band without duplicate puzzles, preserving the mixed mode',()=>{for(const l of puzzleLevels){const queue=rushQueue(42,120,l.id);expect(queue).toHaveLength(120);expect(new Set(queue).size).toBe(120);expect(queue.every(id=>levelForRating(tacticById(id)!.rating).id===l.id)).toBe(true);}expect(rushQueue(42).some(id=>levelForRating(tacticById(id)!.rating).id==='master')).toBe(true);});
 it('preserves level and timer across a draft reload and rejects a mismatched queue',()=>{const draft=newRush('5',Date.now(),'master');expect(readRushDraft(draft)).toEqual(draft);expect(readRushDraft({...draft,level:'beginner'})).toBeNull();expect(readRushDraft({...draft,level:'unknown'})).toBeNull();expect(readRushDraft(newRush('3'))).not.toBeNull();});
 it('counts distinct independent solves and prioritizes new puzzles within the chosen level',()=>{const level='advanced',p=nextLevelPuzzle(level,{},22),task=levelPuzzle(p),base=freshProgress(),assisted=recordAttempt(base,task,true,true),clean=recordAttempt(assisted,task,true,false,Date.now()+86400000),again=recordAttempt(clean,task,true,false);expect(levelProgress(level,assisted.schedules).solved).toBe(0);expect(levelProgress(level,again.schedules)).toEqual({total:50,solved:1});expect(nextLevelPuzzle(level,again.schedules,22,p.id).id).not.toBe(p.id);expect(levelForRating(nextLevelPuzzle(level,again.schedules,22,p.id).rating).id).toBe(level);});
 it('exports a complete library of schedules without corrupting old backups or coach positions',()=>{let progress=freshProgress();for(const p of tactics){const task=levelPuzzle(p);progress.schedules[task.id]={due:Date.now(),interval:0,ease:2.3,repetitions:0,attempts:1,successes:0};}const task=levelPuzzle(levelTactics('expert')[0]);progress.puzzles=[task];const imported=parseProgress(progress);expect(Object.keys(imported.schedules)).toHaveLength(2400);expect(coachSession(imported,task.id)[0].puzzle.fen).toBe(task.fen);expect(parseProgress(freshProgress()).rushRuns).toEqual([]);});
 it('rejects mislabeled or malformed level runs and keeps legacy and battle results valid',()=>{const p=levelTactics('expert')[0],run={id:'level-run',at:Date.now(),duration:1000,mode:'3' as const,reason:'finished' as const,level:'expert' as const,attempts:[{puzzleId:p.id,fen:p.fen,solution:p.line,moves:p.line,rating:p.rating,themes:p.themes,status:'solved' as const}]};expect(validRushRun(run)).toBe(true);expect(validRushRun({...run,level:'beginner'})).toBe(false);expect(validRushRun({...run,mode:'battle'})).toBe(false);expect(validRushRun({...run,attempts:null} as any)).toBe(false);expect(parseProgress({...freshProgress(),rushRuns:[run]}).rushRuns).toEqual([run]);});
});
