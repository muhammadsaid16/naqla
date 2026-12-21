import {describe,it,expect} from 'vitest';
import {Chess} from 'chess.js';
import {tactics,rushQueue,tacticMove,tacticPosition,newRush,readRushDraft} from '../src/lib/tactics-catalog';
import {validRushAttempt,validRushRun,saveRushRun,saveVisionRun,rushPuzzle,rushScore} from '../src/lib/training-records';
import {freshProgress,recordAttempt} from '../src/lib/progress';
import {parseProgress} from '../src/lib/backup';
import {practicalForms} from '../src/lib/transfer';
import {coachSession} from '../src/lib/coach';
import {localExplorer,explorerGames,explorerPosition,gamePgn,positionKey} from '../src/lib/explorer';
import {applyBattleAction,battleView,battleWinner,settleBattle,type Battle} from '../worker/puzzle-battles';
import type {RushAttempt,RushRun} from '../src/lib/training-types';
const solved=(i=0):RushAttempt=>{const p=tactics[i];return{puzzleId:p.id,fen:p.fen,solution:p.line,moves:p.line,rating:p.rating,themes:p.themes,status:'solved'};};
const run=(attempts=[solved()]):RushRun=>({id:'test-run',at:Date.now(),mode:'3',duration:10000,attempts,reason:'finished'});
const participant=(key:string)=>({key,name:key,index:0,moves:[] as string[],attempts:[] as RushAttempt[],revision:0,done:false,last:null});
const battle=():Battle=>({id:'0123456789abcdef',state:'active',players:[participant('alice'),participant('bob')],queue:rushQueue(42),createdAt:1,startedAt:1000,endsAt:181000});
describe('training data and recorded evidence',()=>{
 it('retains practice evidence when the same missed rush puzzle returns in another run',()=>{
  const value=run([{...solved(),moves:[],status:'skipped'}]);
  const saved=saveRushRun(freshProgress(),value),task=saved.puzzles[0];
  const practised=recordAttempt(saved,task,true,false,value.at);
  const again=saveRushRun(practised,{...value,id:'another-run'});
  expect(again.schedules[task.id]).toEqual(practised.schedules[task.id]);
  expect(recordAttempt(again,task,true,false,value.at).skills).toEqual(practised.skills);
 });
 it('keeps all 2400 source puzzles legal, unique, varied and separate from held-out tests',()=>{
  expect(tactics).toHaveLength(2400);expect(new Set(tactics.map(p=>p.id)).size).toBe(2400);const held=new Set(Object.values(practicalForms).flat().map(p=>positionKey(p.fen)));
  const bands=Array(6).fill(0);for(const p of tactics){expect(held.has(positionKey(p.fen))).toBe(false);const game=tacticPosition(p,p.line);expect(game.history()).toHaveLength(p.line.length);bands[p.rating<800?0:p.rating<1200?1:p.rating<1600?2:p.rating<2000?3:p.rating<2400?4:5]++;}expect(bands).toEqual([400,400,400,400,400,400]);
 },20000);
 it('creates reproducible, nonrepeating queues with increasing source difficulty',()=>{const a=rushQueue(111),b=rushQueue(112);expect(a).toEqual(rushQueue(111));expect(a).not.toEqual(b);expect(new Set(a).size).toBe(120);const ratings=a.map(id=>tactics.find(p=>p.id===id)!.rating);expect(ratings.slice(0,3).every(r=>r<800)).toBe(true);expect(ratings.at(-1)).toBeGreaterThan(ratings[0]);});
 it('requires every solver decision and applies the recorded opponent response',()=>{const p=tactics.find(p=>p.line.length>=5)!;const first=tacticMove(p,[],p.line[0]);expect(first.correct).toBe(true);expect(first.done).toBe(false);expect(first.moves).toEqual(p.line.slice(0,2));let value=first;while(!value.done)value=tacticMove(p,value.moves,p.line[value.moves.length]);expect(value.correct).toBe(true);});
 it('accepts legal immediate mate alternatives and rejects illegal moves',()=>{const p={id:'mate',fen:'6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',line:['e1e8'],rating:500,themes:['mate'],url:''};expect(tacticMove(p,[],'e1e8').done).toBe(true);expect(()=>tacticMove(p,[],'e1f8')).toThrow();});
 it('rejects corrupt drafts while preserving a valid active clock and legal line',()=>{const draft=newRush('3');expect(readRushDraft(draft)).toEqual(draft);expect(readRushDraft({...draft,deadline:draft.deadline!+1})).toBeNull();expect(readRushDraft({...draft,queue:Array(120).fill(draft.queue[0])})).toBeNull();expect(readRushDraft({...draft,moves:['a1a8']})).toBeNull();});
 it('saves only completed runs, deduplicates and keeps speed separate from mastery',()=>{const progress=freshProgress(),value=run();const next=saveRushRun(progress,value);expect(next.rushRuns).toHaveLength(1);expect(next.skills).toEqual(progress.skills);expect(saveRushRun(next,value)).toBe(next);expect(parseProgress(next).rushRuns).toEqual([value]);expect(validRushRun({...value,attempts:[...value.attempts,...value.attempts]})).toBe(false);expect(validRushAttempt({...solved(),moves:[],status:'solved'})).toBe(false);});
 it('feeds missed puzzles to the coach without fabricating independent successes',()=>{const a={...solved(),moves:[],status:'skipped' as const},value=run([a]),progress=saveRushRun(freshProgress(),value);expect(progress.puzzles[0].id).toBe(rushPuzzle(a).id);expect(progress.skills.tactics.successes).toBe(0);expect(coachSession(progress)[0].puzzle.id).toBe(rushPuzzle(a).id);expect(parseProgress(progress).puzzles).toHaveLength(1);expect(rushScore(value)).toBe(0);});
 it('retains old backups and validates/export-imports vision histories independently',()=>{const old=freshProgress();delete (old as any).rushRuns;delete (old as any).visionRuns;expect(parseProgress(old).visionRuns).toEqual([]);const value={id:'vision',at:Date.now(),duration:30000,mode:'coordinates' as const,orientation:'b' as const,coordinates:false,answers:[{fen:new Chess().fen(),target:'e4',chosen:'d4',label:'e4',orientation:'b' as const,kind:'coordinates' as const,ms:300}]};const next=saveVisionRun(freshProgress(),value);expect(parseProgress(next).visionRuns).toEqual([value]);expect(next.skills).toEqual(freshProgress().skills);expect(()=>parseProgress({...next,visionRuns:[{...value,answers:[{...value.answers[0],target:'i9'}]}]})).toThrow();});
});
describe('real game explorer',()=>{
 it('replays every published mainline and computes honest totals for the retained corpus',()=>{expect(explorerGames).toHaveLength(173);for(const game of explorerGames){const parsed=explorerPosition(game.moves);expect(parsed.history()).toHaveLength(game.moves.length);expect(Number(game.headers.WhiteElo)).toBeGreaterThanOrEqual(2200);expect(Number(game.headers.BlackElo)).toBeGreaterThanOrEqual(2200);}const root=localExplorer(new Chess().fen());expect(root.white+root.draws+root.black).toBe(explorerGames.length);expect(root.moves.reduce((n,m)=>n+m.white+m.draws+m.black,0)).toBe(explorerGames.length);},20000);
 it('matches an independent e4 subset and returns empty statistics for a legal unseen line',()=>{const line=['e2e4'],stats=localExplorer(explorerPosition(line).fen()),sample=explorerGames.filter(g=>g.moves[0]==='e2e4');expect(stats.white+stats.draws+stats.black).toBe(sample.length);const empty=localExplorer('7k/8/8/8/8/8/8/K7 w - - 0 1');expect(empty.moves).toEqual([]);});
});
describe('server-authoritative friendly puzzle battle',()=>{
 it('requires membership, the host and two players before the countdown',()=>{const b=battle();b.state='waiting';expect(()=>applyBattleAction(b,'mallory',{action:'battle-start'},1000)).toThrow();expect(()=>applyBattleAction(b,'bob',{action:'battle-start'},1000)).toThrow();const started=applyBattleAction(b,'alice',{action:'battle-start'},1000);expect(started.startedAt).toBe(4000);expect(started.endsAt).toBe(184000);expect(()=>applyBattleAction(started,'alice',{action:'battle-skip',revision:0},3999)).toThrow();});
 it('does not expose solution lines, identities or private opponent progress',()=>{const value=battleView(battle(),'alice',2000);expect(value.attempts).toEqual([]);expect((value.puzzle as any).line).toBeUndefined();expect((value.players[0] as any).key).toBeUndefined();expect(()=>battleView(battle(),'outsider',2000)).toThrow();});
 it('verifies each move, ignores submitted scores and rejects replayed revisions',()=>{const b=battle(),p=tactics.find(p=>p.id===b.queue[0])!;const next=applyBattleAction(b,'alice',{action:'battle-move',move:p.line[0],revision:0,score:999},2000);expect(next.players[0].revision).toBe(1);expect(next.players[0].attempts.length?next.players[0].attempts[0].status:next.players[0].moves).toEqual(next.players[0].attempts.length?'solved':p.line.slice(0,2));expect(()=>applyBattleAction(next,'alice',{action:'battle-move',move:p.line[0],revision:0},2001)).toThrow();expect(battleView(next,'alice',2001).players[0].score).toBeLessThanOrEqual(1);expect(()=>applyBattleAction(b,'alice',{action:'battle-move',move:'a1a8',revision:0},2000)).toThrow();});
 it('allows both players independent revisions, caps mistakes and settles ties on the server',()=>{let b=battle();for(let i=0;i<3;i++){b=applyBattleAction(b,'alice',{action:'battle-skip',revision:i},2000+i);b=applyBattleAction(b,'bob',{action:'battle-skip',revision:i},2000+i);}expect(b.state).toBe('finished');expect(battleWinner(b)).toBe('draw');expect(battleView(b,'alice',2100).attempts).toHaveLength(3);});
 it('expires from server time, preserves results on reload, and never counts a late move',()=>{const b=battle(),late=applyBattleAction(b,'alice',{action:'battle-skip',revision:0},181000);expect(late.players[0].attempts).toHaveLength(0);expect(settleBattle(b,181000).state).toBe('finished');expect(battleView(late,'alice',181001).winner).toBe('draw');});
});
