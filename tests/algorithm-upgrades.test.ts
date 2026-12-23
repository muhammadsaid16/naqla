import { describe,it,expect,vi } from 'vitest';
import { Chess } from 'chess.js';
import { createEmptyCard,fsrs,Rating } from 'ts-fsrs';
import { compareReview } from '../src/lib/move-comparison';
import { replayEvidence } from '../src/lib/line-evidence';
import { criticalPosition } from '../src/lib/search-policy';
import { reviewMove,detectMotif,playUci } from '../src/lib/analysis';
import { generatedPuzzle,checkGeneratedAttempt } from '../src/lib/puzzle-quality';
import { reviewMemory,recallProbability,validMemory } from '../src/lib/memory-scheduler';
import { freshProgress,recordAttempt,scheduleAttempt,addReview } from '../src/lib/progress';
import { parseProgress } from '../src/lib/backup';
import { puzzlePattern,weaknessProfile } from '../src/lib/weakness-profile';
import { coachProfile,coachSession,saveCoachAttempt } from '../src/lib/coach';
import { transferPuzzles } from '../src/lib/transfer';
import { starterPuzzles } from '../src/lib/puzzles';
import { engineHistory } from '../src/lib/engine-position';
import type { StockfishEngine } from '../src/lib/engine';
import type { EngineLine,Review } from '../src/lib/types';

const now=new Date(2026,11,22,12).getTime(),DAY=86400000;
const line=(move:string,pv=[move],score=0):EngineLine=>({move,pv,score:{kind:'cp',value:score},depth:18,nodes:800000});
function review(fen:string,played:string,best:EngineLine,actual:EngineLine):Review{
  const game=new Chess(fen),m=playUci(game,played);
  return {id:'test',fen,played,san:m.san,color:m.color,ply:1,best,actual:{...actual,score:{kind:'cp',value:best.score.value-500}},loss:500,grade:'blunder',stable:true,motif:detectMotif(fen,best.pv),createdAt:now,assisted:false};
}
const fen='3r2k1/7p/8/8/8/8/4Q2P/4K3 w - - 0 20';
const example=()=>review(fen,'e2d2',line('e2e4',['e2e4','d8d6']),line('e2d2',['e2d2','d8d2']));

describe('verified branch comparisons',()=>{
  it('compares equal-length branches and actual material changes, using correct squares',()=>{
    const r=example(),c=compareReview(r)!;
    expect(c.plies).toBe(2);expect(c.actual.materialChange).toBe(-9);expect(c.best.materialChange).toBe(0);
    expect(c.text).toContain('الخصم Rxd2');expect(c.text).toContain('من d8 إلى d2');
    expect(c.text).toContain('9 نقطة');expect(c.text).toContain('مش بالضرورة إجبارية');
    expect(compareReview({...r,stable:false})).toBeNull();
    expect(compareReview({...r,best:r.actual})).toBeNull();
  });
  it('uses the black player perspective rather than treating white material as the learner advantage',()=>{
    const r=review('4k3/4q2p/8/8/8/8/7P/3R2K1 b - - 0 20','e7d7',line('e7e5',['e7e5','d1d3']),line('e7d7',['e7d7','d1d7']));
    expect(compareReview(r)!.actual.materialChange).toBe(-9);
    expect(compareReview(r)!.text).toContain('الخصم Rxd7');
  });
  it('validates all PV moves, refuses illegal tails, root mismatches and moves after mate',()=>{
    const r=example();
    expect(compareReview({...r,actual:{...r.actual,pv:[...r.actual.pv,'a1a8']}})).toBeNull();
    expect(compareReview({...r,actual:{...r.actual,move:'e2e3'}})).toBeNull();
    expect(replayEvidence(new Chess().fen(),line('e2e4',['d2d4']))).toBeNull();
    expect(replayEvidence('7k/5Q2/6K1/8/8/8/8/8 w - - 0 1',line('f7g7',['f7g7','h8h7']))).toBeNull();
  });
  it('replays en passant, castling and promotion accurately',()=>{
    const ep=new Chess();for(const san of ['e4','a6','e5','d5'])ep.move(san);
    expect(replayEvidence(ep.fen(),line('e5d6'))!.moves[0].isEnPassant()).toBe(true);
    expect(replayEvidence('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',line('e1g1'))!.game.get('f1')?.type).toBe('r');
    expect(replayEvidence('7k/P7/8/8/8/8/8/4K3 w - - 0 1',line('a7a8n'))!.game.get('a8')?.type).toBe('n');
  });
  it('describes a newly pawn-free file from the board rather than from an evaluation delta',()=>{
    const r=review('6k1/8/8/1n6/P7/8/7P/6K1 w - - 0 20','a4a5',line('a4b5',['a4b5','g8h8']),line('a4a5',['a4a5','g8h8']));
    expect(compareReview(r)!.text).toContain('عمود a بقى خالي من بيادق الطرفين');
  });
  it('validates a real Stockfish PV past dead material but explains only the playable prefix',()=>{
    const fen='4k3/8/5p2/3p4/2N5/8/8/4K3 w - - 0 12';
    const pv=['c4b6','e8e7','b6d5','e7e6','d5f6','e6f6','e1d2'];
    const evidence=replayEvidence(fen,line(pv[0],pv))!;
    expect(evidence.moves).toHaveLength(5);expect(evidence.game.isInsufficientMaterial()).toBe(true);
    expect(evidence.game.get('f6')?.type).toBe('n');
    expect(replayEvidence(fen,line(pv[0],[...pv,'a1a8']))).toBeNull();
  });
});

describe('critical position search allocation',()=>{
  it('recognizes legal check, promotion, and a well-supported narrow choice',()=>{
    expect(criticalPosition('4r1k1/8/8/8/8/8/8/4K3 w - - 0 20')).toBe('check');
    expect(criticalPosition('7k/P7/8/8/8/8/8/4K3 w - - 0 1')).toBe('promotion');
    expect(criticalPosition(new Chess().fen(),[line('e2e4',undefined,0),line('d2d4',undefined,-200)])).toBe('narrow-choice');
    expect(criticalPosition(new Chess().fen(),[line('e2e4',undefined,0),{...line('d2d4',undefined,-200),depth:8}])).toBeUndefined();
    expect(criticalPosition(new Chess().fen(),[line('e2e4'),line('d2d4',undefined,-20)])).toBeUndefined();
  });
  it('deepens a narrow choice even when the learner played the best move, preserving history and equal budgets',async()=>{
    const game=new Chess(),history=engineHistory(game);
    const searchMany=vi.fn(async(_fen,options)=>[line('e2e4',undefined,0),line('d2d4',undefined,-200)].map(l=>({...l,nodes:options.nodes})));
    const search=vi.fn(async(_fen,options)=>({...line('e2e4'),nodes:options.nodes}));
    const r=await reviewMove({searchMany,search} as unknown as StockfishEngine,game.fen(),'e2e4',1,undefined,history);
    expect(search.mock.calls.map(c=>c[1].nodes)).toEqual([480000,1600000]);
    expect(searchMany.mock.calls.map(c=>c[1].nodes)).toEqual([120000]);
    expect(r.critical).toBe('narrow-choice');expect(r.stable).toBe(true);
    for(const call of searchMany.mock.calls)expect(call[1]).toMatchObject({count:2,history});
  });
  it('does not deepen a sound ordinary position, and respects cancellation',async()=>{
    const searchMany=vi.fn().mockResolvedValue([line('e2e4'),line('d2d4',undefined,-10)]);
    const search=vi.fn().mockResolvedValue(line('e2e4'));
    await reviewMove({searchMany,search} as unknown as StockfishEngine,new Chess().fen(),'e2e4',1);
    expect(searchMany).toHaveBeenCalledTimes(1);
    const ctrl=new AbortController();ctrl.abort();
    await expect(reviewMove({searchMany,search} as unknown as StockfishEngine,new Chess().fen(),'e2e4',1,ctrl.signal)).rejects.toMatchObject({name:'AbortError'});
    expect(searchMany).toHaveBeenCalledTimes(1);
  });
  it('uses the loaded Full NNUE edition, equal single-root budgets, and keeps alternatives out of the grading reference',async()=>{
    const search=vi.fn(async(_fen,options)=>({...line(options.move??'e2e4',undefined,0),nodes:options.nodes}));
    const searchMany=vi.fn().mockResolvedValue([line('d2d4',undefined,-10),line('g1f3',undefined,-20)]);
    const engine={edition:'lite',init:async()=>{engine.edition='full';},search,searchMany};
    const r=await reviewMove(engine as unknown as StockfishEngine,new Chess().fen(),'g1f3',1);
    expect(search.mock.calls.map(c=>c[1].nodes)).toEqual([960000,960000]);
    expect(searchMany.mock.calls[0][1]).toMatchObject({count:2,nodes:240000});
    expect(r.best.move).toBe('e2e4');expect(r.actual.move).toBe('g1f3');expect(r.stable).toBe(true);
  });
  it('does not count a review as stable while another supported candidate contradicts its grading reference',async()=>{
    const search=vi.fn().mockResolvedValue(line('e2e4',undefined,0));
    const searchMany=vi.fn().mockResolvedValue([line('d2d4',undefined,100),line('g1f3',undefined,90)]);
    const r=await reviewMove({search,searchMany} as unknown as StockfishEngine,new Chess().fen(),'e2e4',1);
    expect(search).toHaveBeenCalledTimes(2);expect(r.stable).toBe(false);
  });
  it('keeps a verified immediate mate reliable even when the search finishes with few nodes',async()=>{
    const best={...line('e1e8'),depth:4,nodes:1000,score:{kind:'mate' as const,value:1}};
    const search=vi.fn().mockResolvedValue(best),searchMany=vi.fn();
    const r=await reviewMove({search,searchMany} as unknown as StockfishEngine,starterPuzzles[0].fen,'e1e8',1);
    expect(r.stable).toBe(true);expect(search).toHaveBeenCalledTimes(1);expect(searchMany).not.toHaveBeenCalled();
  });
});

describe('FSRS memory and independent evidence',()=>{
  it('matches the established library with lossless serialization and no random fuzz',()=>{
    const f=fsrs({request_retention:.9,maximum_interval:90,enable_fuzz:false,enable_short_term:false});
    const expected=f.next(createEmptyCard(new Date(now)),new Date(now),Rating.Good).card;
    const memory=reviewMemory(undefined,true,now);
    expect(memory.stability).toBe(expected.stability);expect(memory.due).toBe(expected.due.getTime());
    expect(validMemory(JSON.parse(JSON.stringify(memory)))).toBe(true);
    expect(reviewMemory(undefined,true,now)).toEqual(memory);
    const schedule=scheduleAttempt(undefined,true,false,now);
    expect(parseProgress({...freshProgress(),schedules:{one:schedule}}).schedules.one).toEqual(schedule);
  });
  it('models elapsed time and a lapse, retaining the existing ten-minute retry policy',()=>{
    const one=reviewMemory(undefined,true,now);
    expect(recallProbability(one,now+30*DAY)).toBeLessThan(recallProbability(one,now+DAY)!);
    const success=reviewMemory(one,true,one.due),failure=reviewMemory(one,false,one.due);
    expect(success.stability).toBeGreaterThan(failure.stability);
    expect(failure.lapses).toBeGreaterThan(one.lapses);
    const old=scheduleAttempt(undefined,true,false,now),failed=scheduleAttempt(old,false,false,old.due);
    expect(failed.due).toBe(old.due+600000);expect(failed.memory!.lapses).toBe(1);
  });
  it('never upgrades memory from help, repeats, early successes, or a backward clock',()=>{
    const one=scheduleAttempt(undefined,true,false,now);
    expect(scheduleAttempt(one,true,false,now+DAY).memory).toEqual(one.memory);
    expect(scheduleAttempt(one,true,true,one.due).memory).toEqual(one.memory);
    expect(scheduleAttempt(one,true,false,now-1000).memory).toEqual(one.memory);
    expect(scheduleAttempt(undefined,true,true,now).memory).toBeUndefined();
  });
  it('keeps legacy deadlines until an eligible observation and rejects corrupt memory',()=>{
    const legacy={due:now+DAY,interval:1,ease:2.3,repetitions:1,attempts:1,successes:1};
    const loaded=parseProgress({...freshProgress(),schedules:{old:legacy}});
    expect(loaded.schedules.old).toEqual(legacy);
    expect(scheduleAttempt(legacy,true,false,now).memory).toBeUndefined();
    expect(scheduleAttempt(legacy,true,false,legacy.due).memory).toBeDefined();
    const memory=reviewMemory(undefined,true,now);
    for(const changes of [{stability:Infinity},{version:2},{difficulty:11},{last_review:-1},{state:99},{due:now-1}])expect(()=>parseProgress({...freshProgress(),schedules:{bad:{...legacy,memory:{...memory,...changes}}}})).toThrow('ذاكرة');
  });
});

describe('fine-grained pattern evidence and personalization',()=>{
  const forks=transferPuzzles.filter(p=>puzzlePattern(p)==='fork').slice(0,3);
  it('needs several different boards and routes the next coach task to the recurring pattern',()=>{
    expect(forks).toHaveLength(3);let p=freshProgress();
    for(const [i,task] of forks.entries()){
      p=recordAttempt(p,task,false,false,now);
      expect(weaknessProfile(p,now).find(f=>f.pattern==='fork')!.recurring).toBe(i===2);
    }
    expect(coachProfile(p).patternFocus?.pattern).toBe('fork');
    expect(puzzlePattern(coachSession(p)[0].puzzle)).toBe('fork');
    expect(coachSession(p,forks[0].id)[0].puzzle.id).toBe(forks[0].id);
    expect(parseProgress(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });
  it('does not multiply evidence from aliases, helped attempts or repeated daily callbacks',()=>{
    let p=freshProgress();const task=forks[0];
    for(let i=0;i<20;i++)p=recordAttempt(p,{...task,id:'alias-'+i},false,false,now);
    expect(p.patternAttempts).toHaveLength(1);expect(weaknessProfile(p,now)[0].total).toBe(1);
    expect(recordAttempt(freshProgress(),task,false,true,now).patternAttempts).toBeUndefined();
    expect(parseProgress(freshProgress()).patternAttempts).toBeUndefined();
    expect(()=>parseProgress({...p,patternAttempts:[{...p.patternAttempts![0],pattern:'__proto__'}]})).toThrow('الأنماط');
    expect(()=>parseProgress({...p,patternAttempts:[{...p.patternAttempts![0],pattern:['fork']}]})).toThrow('الأنماط');
  });
  it('uses the latest independent result per board and ignores future or expired records',()=>{
    const events=forks.map(p=>({fen:p.fen,pattern:'fork' as const,correct:false,at:now}));
    const p={...freshProgress(),patternAttempts:[...events,{...events[0],correct:true,at:now+DAY},{...events[1],correct:true,at:now+DAY}]};
    const profile=weaknessProfile(p,now+DAY).find(f=>f.pattern==='fork')!;
    expect(profile.total).toBe(3);expect(profile.misses).toBe(1);expect(profile.recurring).toBe(false);
    expect(weaknessProfile({...p,patternAttempts:events.map(e=>({...e,at:now+DAY}))},now).every(f=>f.total===0)).toBe(true);
    expect(weaknessProfile(p,now+200*DAY).every(f=>f.total===0)).toBe(true);
  });
  it('recomputes actual board motifs and excludes assisted, imported and unstable review opportunities',()=>{
    const r=review('2r1k3/8/8/5N2/8/8/8/4K3 w - - 0 1','f5h4',line('f5d6'),line('f5h4'));
    const p={...freshProgress(),reviews:[r]};
    expect(weaknessProfile(p,now).find(f=>f.pattern==='fork')!.misses).toBe(1);
    for(const changes of [{assisted:true},{assisted:undefined},{source:'import' as const},{stable:false}])expect(weaknessProfile({...p,reviews:[{...r,...changes}]},now).every(f=>f.total===0)).toBe(true);
    r.best=line('f5h4');expect(weaknessProfile(p,now).every(f=>f.total===0)).toBe(true); // A changed PV must invalidate the cache.
  });
  it('separates a sound move from a poor prediction and assigns an exercise with an opponent choice',()=>{
    const puzzle=transferPuzzles.find(p=>p.id==='transfer-safety-2')!;
    const p=saveCoachAttempt(freshProgress(),{id:'prediction',puzzleId:puzzle.id,fen:puzzle.fen,skill:puzzle.skill,at:now,kind:'review',sourceFen:null,candidates:['b2b6'],played:'b2b6',prediction:'g8f7',focus:'threats',hintLevel:0,loss:0,replyLoss:100,candidateLosses:[0],counted:true});
    expect(p.patternAttempts).toEqual(expect.arrayContaining([expect.objectContaining({pattern:'hanging',correct:true}),expect.objectContaining({pattern:'reply',correct:false})]));
    const focused={...freshProgress(),patternAttempts:forks.map(p=>({fen:p.fen,pattern:'reply' as const,correct:false,at:now}))};
    const task=coachSession(focused)[0],game=new Chess(task.puzzle.fen);playUci(game,task.puzzle.solution);
    expect(coachProfile(focused).patternFocus?.pattern).toBe('reply');expect(game.isGameOver()).toBe(false);expect(game.moves().length).toBeGreaterThan(1);
    expect(task.reason).toContain('توقّع رد الخصم');
  });
});

describe('quality gates for generated puzzles',()=>{
  const mateFen='6k1/5ppp/8/8/8/8/5PPP/R3R1K1 w - - 0 1';
  const first={...line('e1e8'),score:{kind:'mate' as const,value:1}},second={...line('a1a8'),score:{kind:'mate' as const,value:1}};
  const source=()=>({...review(mateFen,'g2g3',first,line('g2g3')),alternatives:[first,second]});
  it('labels multiple strong roots as open exercises, keeps all acceptable mates and rejects bad decisions',async()=>{
    const puzzle=generatedPuzzle(source())!;expect(puzzle).not.toBeNull();expect(puzzle.description).toContain('أكتر من اختيار قوي');
    const search=vi.fn(async(_fen,options)=>options?.move===second.move?second:options?.move?line(options.move,undefined,-400):first);
    const result=await checkGeneratedAttempt({search} as unknown as StockfishEngine,puzzle,puzzle.fen,second.move);
    expect(result.losses).toEqual([0]);
    expect((await checkGeneratedAttempt({search} as unknown as StockfishEngine,puzzle,puzzle.fen,'g2g3')).losses[0]).toBeGreaterThan(30);
    expect(addReview(freshProgress(),source()).puzzles).toHaveLength(1);
  });
  it('rejects an invalid PV, an unstable judgment or a stale generated exercise before recording an attempt',async()=>{
    const r=source();
    expect(generatedPuzzle({...r,stable:false})).toBeNull();
    expect(generatedPuzzle({...r,best:{...first,pv:['e1e8','g8h8']}})).toBeNull();
    const puzzle=generatedPuzzle(r)!,search=vi.fn();
    await expect(checkGeneratedAttempt({search} as unknown as StockfishEngine,{...puzzle,line:['a1a8']},puzzle.fen,'a1a8')).rejects.toThrow('إعادة تحليل');
    expect(search).not.toHaveBeenCalled();
  });
  it('does not turn an unexplained opening delta into a focused task',()=>{
    const r=review(new Chess().fen(),'a2a3',line('e2e4'),line('a2a3'));
    expect(generatedPuzzle(r)).toBeNull();expect(addReview(freshProgress(),r).puzzles).toEqual([]);
  });
});
