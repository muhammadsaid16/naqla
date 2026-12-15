import { describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import advanced from '../src/data/advanced-assessments.json';
import { playUci } from '../src/lib/analysis';
import { advancePractical, practicalAnswer, practicalPosition, validateAdvancedAnswer } from '../src/lib/practical';
import { practicalForms, practicalSettings, nextPracticalForm, transferPuzzles } from '../src/lib/transfer';
import { ensureDailyPlan, recordPractical, validatePractical, effectiveMastery } from '../src/lib/learning';
import { freshProgress } from '../src/lib/progress';
import { readBackup } from '../src/lib/backup';
import { readTrialReport, trialReport, trialPair } from '../src/lib/pilot';
import type { EngineLine, PracticalAssessment, PracticalForm, PracticalStep, Puzzle } from '../src/lib/types';

const now = new Date(2026, 11, 15, 15).getTime();
function line(task: Puzzle): PracticalStep[] {
  return [0,2,4].map(index => ({played: task.line[index], loss: 0, reply: index < 4 ? task.line[index + 1] : null}));
}
function assessment(form: 'D'|'E', at = now): PracticalAssessment {
  return {form,at,answers:practicalForms[form].map(task=>practicalAnswer(task,line(task),form))};
}
function engineLine(move: string, value = 0): EngineLine {return {move,pv:[move],score:{kind:'cp',value},depth:20,nodes:400000};}

describe('harder assessment content', () => {
  it('uses materially harder source positions, balanced colors and three verified decisions', () => {
    for (const form of ['D','E'] as const) {
      const rows=advanced.positions.filter(row=>row.form===form);
      expect(rows).toHaveLength(8);
      expect(rows.every(row=>row.rating >= (form==='D'?1800:2200))).toBe(true);
      expect(practicalForms[form].filter(task=>new Chess(task.fen).turn()==='w')).toHaveLength(4);
      for (const skill of ['tactics','safety','calculation','endgame']) expect(rows.filter(row=>row.skill===skill)).toHaveLength(2);
      for (const row of rows) {
        expect(row.verifiedLosses).toHaveLength(3);
        expect(row.verifiedLosses.every(loss=>loss<=30)).toBe(true);
        const game=new Chess(row.fen);for(const move of row.moves)expect(playUci(game,move)).toBeTruthy();
      }
    }
    const roots=[...transferPuzzles,...Object.values(practicalForms).flat()].map(task=>task.fen.split(' ').slice(0,4).join(' '));
    expect(new Set(roots).size).toBe(roots.length);
  });
  it('requires a complete legal continuation rather than a correct first move', () => {
    const task=practicalForms.D[0];
    const steps=line(task);
    expect(validateAdvancedAnswer(task,practicalAnswer(task,steps,'D'),'D')).toBe(true);
    expect(validateAdvancedAnswer(task,{taskId:task.id,skill:task.skill,played:task.solution,loss:0,correct:true},'D')).toBe(false);
    expect(validateAdvancedAnswer(task,{taskId:task.id,skill:task.skill,played:task.solution,loss:0,correct:true,steps:steps.slice(0,1)},'D')).toBe(false);
    expect(()=>practicalAnswer(task,steps.slice(0,2),'D')).toThrow('اكتمل');
  });
  it('a later mistake or skipped continuation earns no success', () => {
    const task=practicalForms.E[0];const steps=line(task);
    const wrong=[steps[0],{...steps[1],loss:120,reply:null}];
    const answer=practicalAnswer(task,wrong,'E');
    expect(answer).toMatchObject({played:task.solution,correct:false,loss:120});
    expect(validateAdvancedAnswer(task,answer,'E')).toBe(true);
    const skipped=practicalAnswer(task,steps.slice(0,1),'E',true);
    expect(skipped).toMatchObject({played:task.solution,correct:false,loss:0,skipped:true});
    expect(validateAdvancedAnswer(task,skipped,'E')).toBe(true);
  });
  it('rejects fabricated replies, continued play after a failure and inconsistent first moves', () => {
    const task=practicalForms.D[0];const answer=practicalAnswer(task,line(task),'D');
    expect(validateAdvancedAnswer(task,{...answer,played:'a1a8'},'D')).toBe(false);
    expect(validateAdvancedAnswer(task,{...answer,steps:answer.steps!.map((step,i)=>i?step:{...step,reply:'a1a8'})},'D')).toBe(false);
    expect(validateAdvancedAnswer(task,{...answer,steps:answer.steps!.map((step,i)=>i?step:{...step,loss:100})},'D')).toBe(false);
    expect(validateAdvancedAnswer(task,{...answer,steps:[...answer.steps!,answer.steps![0]]},'D')).toBe(false);
  });
});

describe('assessment search and interruption', () => {
  it('uses the advanced budget for grading and the actual opponent response', async () => {
    const task=practicalForms.D[0];const search=vi.fn().mockResolvedValueOnce(engineLine(task.solution)).mockResolvedValueOnce(engineLine(task.line[1]));
    const update=await advancePractical(task,[],task.solution,'D',new AbortController().signal,search);
    expect(update.finished).toBe(false);expect(update.steps).toHaveLength(1);
    expect(update.steps[0].reply).toBe(task.line[1]);
    expect(search.mock.calls.every(call=>call[1].nodes===practicalSettings.D.nodes)).toBe(true);
    expect(new Chess(update.fen).turn()).toBe(new Chess(task.fen).turn());
  });
  it('does not commit half a decision if the opponent search fails or is cancelled', async () => {
    const task=practicalForms.D[0];const previous:PracticalStep[]=[];
    const search=vi.fn().mockResolvedValueOnce(engineLine(task.solution)).mockRejectedValueOnce(new Error('worker stopped'));
    await expect(advancePractical(task,previous,task.solution,'D',new AbortController().signal,search)).rejects.toThrow('worker stopped');
    expect(previous).toEqual([]);
    const ctrl=new AbortController();const cancelled=vi.fn(async()=>{ctrl.abort();return engineLine(task.solution);});
    await expect(advancePractical(task,previous,task.solution,'D',ctrl.signal,cancelled)).rejects.toMatchObject({name:'AbortError'});
    expect(cancelled).toHaveBeenCalledTimes(1);expect(previous).toEqual([]);
  });
  it('does not reject a forced winning mate just because another mate is shorter', async () => {
    const task=practicalForms.D[0];const game=new Chess(task.fen);
    const other=game.moves({verbose:true}).find(move=>move.from+move.to+(move.promotion??'')!==task.solution)!;
    const best=other.from+other.to+(other.promotion??'');
    const search=vi.fn().mockResolvedValueOnce({...engineLine(best),score:{kind:'mate',value:3}})
      .mockResolvedValueOnce({...engineLine(task.solution),score:{kind:'mate',value:4}}).mockResolvedValueOnce(engineLine(task.line[1]));
    const result=await advancePractical(task,[],task.solution,'D',new AbortController().signal,search);
    expect(result.steps[0].loss).toBe(0);expect(result.finished).toBe(false);
  });
  it('allows a real early checkmate and keeps old single-decision scoring', () => {
    const task: Puzzle={...practicalForms.D[0],fen:'7k/5Q2/6K1/8/8/8/8/8 w - - 0 1',solution:'f7g7'};
    const answer=practicalAnswer(task,[{played:'f7g7',loss:0,reply:null}],'D');
    expect(answer.correct).toBe(true);expect(practicalPosition(task,answer.steps!).isCheckmate()).toBe(true);
    const baseline=practicalForms.A[0];
    expect(practicalAnswer(baseline,[{played:baseline.solution,loss:0,reply:null}],'A')).toEqual({taskId:baseline.id,skill:baseline.skill,played:baseline.solution,correct:true,loss:0});
  });
});

describe('advanced history and compatibility', () => {
  it('preserves the basic assessment and daily plan even after the history limit', () => {
    const baseline:PracticalAssessment={form:'A',at:now,answers:practicalForms.A.map(task=>({taskId:task.id,skill:task.skill,played:task.solution,correct:true,loss:0}))};
    let progress=recordPractical(ensureDailyPlan(freshProgress(),now),baseline);
    const plan=progress.plans;const mastery=effectiveMastery(progress,'calculation');
    for(let i=1;i<=15;i++)progress=recordPractical(progress,assessment(i%2?'D':'E',now+i));
    expect(progress.practical).toEqual(baseline);expect(progress.plans).toEqual(plan);
    expect(progress.practicalHistory).toHaveLength(12);expect(progress.practicalHistory[0]).toEqual(baseline);
    expect(effectiveMastery(progress,'calculation')).toBe(mastery);
    expect(readBackup(JSON.stringify(progress))).toEqual(progress);
    expect(nextPracticalForm(progress)).toBe('D');
  });
  it('saves advanced-only results without inventing a basic score and exports bounded reports', () => {
    const result=assessment('E');expect(validatePractical(result)).toBe(true);
    const progress=recordPractical(freshProgress(),result);
    expect(progress.practical).toBeNull();expect(progress.practicalHistory).toEqual([result]);
    expect(readBackup(JSON.stringify(progress))).toEqual(progress);
    const report=trialReport(progress,'12345678-1234-1234-1234-123456789abc');
    expect(readTrialReport(JSON.stringify(report))).toEqual(report);
    expect(JSON.stringify(report)).not.toMatch(/steps|played|fen/);expect(trialPair(report)).toBeNull();
  });
  it('round-trips skipped advanced positions but rejects a forged success', () => {
    const result:PracticalAssessment={form:'D',at:now,answers:practicalForms.D.map(task=>practicalAnswer(task,[],'D',true))};
    expect(validatePractical(result)).toBe(true);
    const forged={...result,answers:result.answers.map((answer,i)=>i?answer:{...answer,correct:true})};
    expect(validatePractical(forged)).toBe(false);
    expect(readBackup(JSON.stringify(recordPractical(freshProgress(),result))).practicalHistory[0]).toEqual(result);
  });
});
