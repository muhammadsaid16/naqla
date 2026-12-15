import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { coursePuzzles, diagnostic, lessons } from '../src/lib/curriculum';
import { buildDailyPlan, completeDaily, diagnosticScore, ensureDailyPlan, recordLesson, weakestSkill } from '../src/lib/learning';
import { freshProgress, recordAttempt, recordOpening, localDate, addReview } from '../src/lib/progress';
import { parseProgress, readBackup, validPuzzle } from '../src/lib/backup';
import { openingFamily, openings, recognizeOpening } from '../src/lib/openings';
import { parsePgn, summarizeGame } from '../src/lib/report';
import type { Assessment } from '../src/lib/types';

const now = new Date(2026,11,15,12).getTime();
const assessment = (weak = 'safety'): Assessment => ({at:now,answers:diagnostic.map(q=>({id:q.id,skill:q.skill,correct:q.skill!==weak}))});

describe('curriculum content',()=>{
  it.each(lessons)('$id has a legal illustrative line and a valid quiz',l=>{const g=l.fen==='start'?new Chess():new Chess(l.fen);for(const [san,note] of l.moves){expect(g.move(san)).toBeTruthy();expect(note.length).toBeGreaterThan(20);}expect(l.choices[l.answer]).toBeTruthy();expect(validPuzzle(l.exercise)).toBe(true);});
  it.each(coursePuzzles)('$id has a legal target and continuation budget',p=>{expect(validPuzzle(p)).toBe(true);expect(p.decisions).toBeGreaterThanOrEqual(1);});
  it('mate demonstrations really are mate, and opposition leaves a legal reply',()=>{
    for(const id of ['queen-ending','rook-ending']) {const l=lessons.find(l=>l.id===id)!;const g=new Chess(l.fen);l.moves.forEach(([s])=>g.move(s));expect(g.isCheckmate()).toBe(true);}
    const l=lessons.find(l=>l.id==='opposition')!;const g=new Chess(l.fen);g.move(l.moves[0][0]);expect(g.turn()).toBe('b');expect(g.isGameOver()).toBe(false);
  });
});
describe('diagnostic and daily plan',()=>{
  it('uses a small diagnostic prior without inflating practical skill counters',()=>{const p=freshProgress();p.assessment=assessment();expect(weakestSkill(p)).toBe('safety');expect(diagnosticScore(p.assessment,'safety')).toBe(0);expect(diagnosticScore(p.assessment)).toBe(75);expect(p.skills.safety).toEqual({successes:0,failures:0});expect(buildDailyPlan(p)[0].target).toBe('thinking');});
  it('freezes today’s tasks, completes only matching actions, and rolls over locally',()=>{const p=ensureDailyPlan(freshProgress(),now);const day=localDate(now);const item=p.plans[day].items.find(i=>i.kind==='puzzle')!;const changed=completeDaily(p,'puzzle',item.target,now);expect(changed.plans[day].done).toEqual([item.id]);expect(completeDaily(changed,'puzzle',item.target,now)).toBe(changed);expect(completeDaily(changed,'puzzle','missing',now)).toBe(changed);expect(ensureDailyPlan(changed,now)).toBe(changed);const tomorrow=ensureDailyPlan(changed,now+86400000);expect(tomorrow.plans[localDate(now+86400000)].done).toEqual([]);expect(tomorrow.plans[day]).toEqual(changed.plans[day]);});
  it('keeps reading, quiz success, and practical mastery separate',()=>{const p=ensureDailyPlan(freshProgress(),now);const item=p.plans[localDate(now)].items.find(i=>i.kind==='lesson')!;const read=recordLesson(p,item.target,false,now);expect(read.plans[localDate(now)].done).toEqual([]);const passed=recordLesson(read,item.target,true,now);expect(passed.plans[localDate(now)].done).toContain(item.id);expect(passed.skills).toEqual(p.skills);});
  it('records assisted opening and puzzle activities without awarding clean mastery',()=>{const p=ensureDailyPlan(freshProgress(),now);const a=recordAttempt(p,coursePuzzles[0],true,true,now);expect(a.skills.tactics).toEqual({successes:0,failures:1});const b=recordOpening(a,'italian','train',true,now);expect(b.openings.italian.cleanRuns).toBe(0);});
});
describe('backup and imported games',()=>{
  it('round-trips legacy and new progress without losing records',()=>{const p=ensureDailyPlan({...freshProgress(),assessment:assessment()},now);expect(readBackup(JSON.stringify(p))).toEqual(p);const {assessment:_a,lessons:_l,plans:_p,openings:_o,...legacy}=p;const migrated=parseProgress(legacy);expect(migrated.assessment).toBeNull();expect(migrated.lessons).toEqual({});expect(migrated.skills).toEqual(p.skills);});
  it('rejects corrupt nested records before any replacement',()=>{const p=freshProgress();expect(()=>readBackup('{oops')).toThrow('JSON');expect(()=>parseProgress({...p,puzzles:[{fen:'bad'}]})).toThrow();expect(()=>parseProgress({...p,assessment:{at:now,answers:[null]}})).toThrow();expect(()=>parseProgress({...p,schedules:{oops:{due:-1}}})).toThrow();expect(()=>parseProgress({...p,plans:{today:{}}})).toThrow();expect(p).toEqual(freshProgress());});
  it('rejects empty, illegal and multiple PGNs, accepts custom starting positions',()=>{expect(()=>parsePgn('')).toThrow();expect(()=>parsePgn('1. e5 *')).toThrow();expect(()=>parsePgn('1. e4 e5 *\n\n[Event "Other"]\n1. d4 d5 *')).toThrow();const g=parsePgn('[SetUp "1"]\n[FEN "5k2/8/5K2/8/8/8/8/R7 w - - 0 1"]\n\n1. Ra8# 1-0');expect(g.isCheckmate()).toBe(true);});
  it('summarizes empty analysis honestly',()=>{expect(summarizeGame([])).toEqual({total:0,serious:0,good:0,moments:[],skill:undefined});expect(addReview).toBeTypeOf('function');});
});
describe('opening branches',()=>{
  it('offers a distinct branch for every original course and a black d4 defense',()=>{for(const id of ['italian','ruy-lopez','queens-gambit','london','sicilian','caro-kann']) expect(openingFamily(openings.find(o=>o.id===id)!)).toHaveLength(2);const black=openings.find(o=>o.id==='qgd-black')!;expect(black.color).toBe('b');expect(black.steps[0].san).toBe('d4');});
  it('recognizes the longest taught prefix without guessing from the first move',()=>{expect(recognizeOpening(['e4'])).toBeNull();expect(recognizeOpening(['d4','d5','c4','e6','Nc3','Nf6','Bg5','Be7'],'b')?.id).toBe('qgd-black');expect(recognizeOpening(['e4','e5','Nf3','Nc6','Bc4','Nf6'])?.id).toBe('italian-two-knights');expect(recognizeOpening(['e4','c5','c3','d5','exd5'])?.id).toBe('sicilian-alapin');});
});
