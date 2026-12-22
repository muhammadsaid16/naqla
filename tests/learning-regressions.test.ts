import { describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import { classifyLoss, detectMotif, moveLoss, reviewMove } from '../src/lib/analysis';
import { summarizeGame } from '../src/lib/report';
import type { StockfishEngine } from '../src/lib/engine';
import type { EngineLine, EngineScore, Review } from '../src/lib/types';
import { addReview, freshProgress, recordAttempt, scheduleAttempt } from '../src/lib/progress';
import { starterPuzzles } from '../src/lib/puzzles';
import { coachProfile, saveCoachAttempt, saveCoachHelp } from '../src/lib/coach';
import { transferPuzzles } from '../src/lib/transfer';
import { parseProgress } from '../src/lib/backup';
import { learnerAbility, learningFit, updateAbility } from '../src/lib/adaptive-learning';
import { canCountPractice, previousPracticeHelp } from '../src/lib/practice-evidence';
import { diagnosticMotif } from '../src/lib/tactical-patterns';

const cp = (value: number): EngineScore => ({kind: 'cp', value});
const mate = (value: number): EngineScore => ({kind: 'mate', value});
const line = (move: string, score: EngineScore): EngineLine => ({move, score, pv: [move], nodes: 240000, depth: 18});

describe('consistent educational evaluation', () => {
  it.each([[mate(3), mate(5), 0], [cp(100), cp(40), 60], [mate(3), cp(900), 98800], [cp(0), mate(-2), 99800]] as const)(
    'compares outcomes without punishing a preserved forced mate', (best, actual, expected) => {
      expect(moveLoss(best, actual)).toBe(expected);
    });
  it('keeps engine ordering separate from learner grading through the actual review path', async () => {
    const search = vi.fn().mockResolvedValueOnce(line('e2e4', mate(3))).mockResolvedValueOnce(line('d2d4', mate(5)));
    const result = await reviewMove({search} as unknown as StockfishEngine, new Chess().fen(), 'd2d4', 1);
    expect(result.loss).toBe(0);
    expect(result.grade).toBe(classifyLoss(0));
  });
  it('retains uncertain positions for inspection without diagnosing a weakness from them', () => {
    const review = (stable: boolean, loss: number, skill: 'safety' | 'tactics'): Review => ({
      id: skill, fen: new Chess().fen(), played: 'e2e4', san: 'e4', color: 'w', ply: 1,
      best: line('d2d4', cp(500)), actual: line('e2e4', cp(500-loss)), loss, grade: classifyLoss(loss), stable,
      motif: {...detectMotif(new Chess().fen(), ['e2e4']), kind: 'fork', skill}, createdAt: 1,
    });
    const summary = summarizeGame([review(false, 900, 'safety'), review(true, 100, 'tactics')]);
    expect(summary.total).toBe(2);
    expect(summary.serious).toBe(0);
    expect(summary.skill).toBe('tactics');
    expect(summary.moments.map(r => r.id)).toEqual(['tactics']);
  });
});

describe('verified tactical coverage and unknown evidence', () => {
  it.each([
    ['7k/8/8/3q1r2/8/3BP3/8/K7 w - - 0 1', 'e3e4', 'fork'],
    ['6k1/5n2/8/1B6/8/8/8/K7 w - - 0 1', 'b5c4', 'pin'],
    ['8/5q2/4k3/1B6/8/8/8/K7 w - - 0 1', 'b5c4', 'skewer'],
    ['4q2k/8/8/8/8/8/4B3/K3R3 w - - 0 1', 'e2d3', 'discovered'],
  ])('recognizes %s %s as a verifiable %s', (fen, move, kind) => {
    const motif = detectMotif(fen, [move]);
    expect(motif.kind).toBe(kind);
    expect(motif.skill).toBe('tactics');
    expect(motif.squares.length).toBeGreaterThanOrEqual(3);
  });
  it('does not call the unusable horizontal attacks of a pinned rook a fork', () => {
    const motif = detectMotif('4r2k/8/8/8/8/8/q2R3r/4K3 w - - 0 1', ['d2e2']);
    expect(motif.kind).toBe('unknown');
  });
  it('keeps unknown explanations out of skill diagnoses, including generated practice', () => {
    const fen = new Chess().fen(), motif = detectMotif(fen, ['e2e4']);
    expect(diagnosticMotif(motif)).toBe(false);
    const review: Review = {id: 'unknown', fen, played: 'a2a3', san: 'a3', color: 'w', ply: 1,
      best: line('e2e4', cp(200)), actual: line('a2a3', cp(0)), loss: 200, grade: 'mistake', motif, stable: true, createdAt: 1};
    expect(summarizeGame([review]).skill).toBeUndefined();
    const saved = addReview(freshProgress(), review);
    expect(saved.puzzles).toEqual([]);
    const legacyPuzzle={...starterPuzzles[0],id:'game-unknown',fen,solution:'e2e4',line:['e2e4'],source:'game' as const};
    expect(recordAttempt(saved, {...legacyPuzzle,diagnostic:false}, true, false).skills).toEqual(saved.skills);
    expect(recordAttempt(saved, legacyPuzzle, true, false).skills).toEqual(saved.skills);
    expect(parseProgress(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    expect(diagnosticMotif({...motif, kind: 'calculation'})).toBe(false);
  });
});

describe('independent learning evidence', () => {
  const now = new Date(2026, 11, 21, 12).getTime();
  const puzzle = starterPuzzles[0];
  it('logs twenty immediate repeats but awards one observation and one FSRS update', () => {
    let p = freshProgress();
    for (let i = 0; i < 20; i++) p = recordAttempt(p, puzzle, true, false, now);
    expect(p.schedules[puzzle.id]).toMatchObject({attempts: 20, successes: 1, repetitions: 1,memory:{reps:1}});
    expect(p.skills[puzzle.skill].successes).toBe(1);
    expect(p.skills[puzzle.skill].ratedAttempts).toBe(1);
    expect(parseProgress(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });
  it('deduplicates by position across IDs and preserves spacing during early next-day practice', () => {
    const one = recordAttempt(freshProgress(), puzzle, true, false, now);
    const two = recordAttempt(one, puzzle, true, false, one.schedules[puzzle.id].due);
    const early = recordAttempt(two, {...puzzle, id: 'alias'}, true, false, one.schedules[puzzle.id].due + 86400000);
    expect(two.schedules[puzzle.id].memory!.reps).toBe(2);
    expect(early.skills).toEqual(two.skills);
    expect(early.schedules.alias.due).toBe(two.schedules[puzzle.id].due);
  });
  it('persists help and prevents washing it through restart or coach mode', () => {
    const helped = recordAttempt(freshProgress(), puzzle, false, true, now);
    const reloaded = parseProgress(JSON.parse(JSON.stringify(helped)));
    expect(previousPracticeHelp(reloaded, puzzle.fen, now)).toBe(true);
    expect(canCountPractice(reloaded, puzzle, now + 600000)).toBe(false);
    const clean = recordAttempt(reloaded, {...puzzle, id: 'another-alias'}, true, false, now + 600000);
    expect(clean.skills[puzzle.skill].successes).toBe(0);
    const coached = saveCoachHelp(freshProgress(), puzzle.id, 4, now);
    expect(recordAttempt(coached, puzzle, true, false, now).skills[puzzle.skill].successes).toBe(0);
    expect(previousPracticeHelp(reloaded, puzzle.fen, now + 86400000)).toBe(false);
  });
  it('does not advance the standalone schedule before a review is due', () => {
    const first = scheduleAttempt(undefined, true, false, now);
    expect(scheduleAttempt(first, true, false, now + 1000)).toMatchObject({repetitions: 1, successes: 1, due: first.due});
  });
  it('does not let helped, uncounted, or duplicate-position replays diagnose calculation weakness', () => {
    const task = transferPuzzles.find(p => p.id === 'transfer-safety-2')!;
    const p = freshProgress();
    p.skills.calculation = {successes: 20, failures: 0};
    p.skills.safety = {successes: 0, failures: 20};
    let next = saveCoachHelp(p, task.id, 4, now);
    for (let i = 0; i < 3; i++) next = saveCoachAttempt(next, {
      id: String(i), puzzleId: task.id, fen: task.fen, skill: task.skill, at: now, kind: 'review', sourceFen: null,
      candidates: ['b2b6'], played: 'b2b6', prediction: 'g8f7', focus: 'threats', hintLevel: 0,
      loss: 0, replyLoss: 100, candidateLosses: [0], counted: true,
    });
    expect(next.coachAttempts).toHaveLength(3);
    expect(coachProfile(next).skill).toBe('safety');
  });
  it('uses per-skill ability to choose achievable difficulty and learns in the correct direction', () => {
    const p = freshProgress();
    expect(learnerAbility(p, 'tactics').rating).toBe(600);
    p.skills.tactics = {successes: 0, failures: 0, rating: 1200, ratingDeviation: 300, ratedAttempts: 0};
    expect(learningFit(p, {...puzzle, rating: 1000})).toBeGreaterThan(learningFit(p, {...puzzle, rating: 2200}));
    expect(updateAbility(p, {...puzzle, rating: 1200}, true).rating).toBeGreaterThan(1200);
    expect(updateAbility(p, {...puzzle, rating: 1200}, false).rating).toBeLessThan(1200);
    p.skills.tactics.rating = 2400;
    expect(learningFit(p, {...puzzle, rating: 2200})).toBeGreaterThan(learningFit(p, {...puzzle, rating: 1000}));
  });
  it('brings a forgotten early review forward without awarding an early success', () => {
    const first = recordAttempt(freshProgress(), puzzle, true, false, now);
    const second = recordAttempt(first, puzzle, true, false, now + 86400000);
    const tomorrow = now + 2 * 86400000;
    const forgotten = recordAttempt(second, puzzle, false, false, tomorrow);
    expect(forgotten.schedules[puzzle.id].due).toBe(tomorrow + 600000);
    expect(forgotten.schedules[puzzle.id].repetitions).toBe(0);
    expect(forgotten.skills[puzzle.skill].failures).toBe(1);
  });
  it('rejects malformed new metadata while retaining legacy backups', () => {
    const p = freshProgress();
    expect(parseProgress(p)).toEqual(p);
    expect(() => parseProgress({...p, skills: {...p.skills, tactics: {...p.skills.tactics, rating: Infinity}}})).toThrow();
    expect(() => parseProgress({...p, schedules: {bad: {...scheduleAttempt(undefined, true, false, now), position: 'bad'}}})).toThrow();
  });
});
