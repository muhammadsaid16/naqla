import { describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import { assessCoach, coachHint, coachProfile, coachSession, gameLesson, independentCoach, positionKey, previousCoachHelp, saveCoachHelp, saveCoachAttempt, validCoachAttempt } from '../src/lib/coach';
import { freshProgress, localDate } from '../src/lib/progress';
import { ensureDailyPlan } from '../src/lib/learning';
import { parseProgress } from '../src/lib/backup';
import { transferPuzzles, practicalForms } from '../src/lib/transfer';
import { detectMotif, playUci } from '../src/lib/analysis';
import type { CoachAttempt, EngineLine, Review } from '../src/lib/types';
import type { StockfishEngine } from '../src/lib/engine';

const puzzle = transferPuzzles.find(p => p.id === 'transfer-safety-2')!;
const at = new Date(2026, 11, 16, 12).getTime();
function attempt(overrides: Partial<CoachAttempt> = {}): CoachAttempt {
  return { id: crypto.randomUUID(), puzzleId: puzzle.id, fen: puzzle.fen, skill: puzzle.skill, at,
    kind: 'review', sourceFen: null, candidates: ['b2b6', 'b2b3'], played: 'b2b6', prediction: 'g8f7',
    focus: 'threats', hintLevel: 0, loss: 0, replyLoss: 0, candidateLosses: [0, 800], counted: true, ...overrides };
}
const line = (move: string, value = 800): EngineLine => ({ move, pv: [move], score: { kind: 'cp', value }, depth: 18, nodes: 160000 });
function review(id: string, stable = true): Review { return { id, fen: puzzle.fen, played: 'b2b3', san: 'Bd3', color: 'w', ply: 1, best: line('b2b6'), actual: line('b2b3', 0), loss: 800, grade: 'blunder', motif: detectMotif(puzzle.fen, ['b2b6']), stable, createdAt: at }; }

describe('personal coach evidence and persistence', () => {
  it('keeps assistance after abandoning a session, without treating the hint as an attempted answer',()=>{
    const helped=saveCoachHelp(freshProgress(),puzzle.id,4,at);
    expect(helped.skills).toEqual(freshProgress().skills);expect(helped.coachAttempts).toEqual([]);
    expect(helped.schedules[puzzle.id].attempts).toBe(0);expect(previousCoachHelp(parseProgress(helped),puzzle.fen,at)).toBe(4);
    expect(coachSession(helped,puzzle.id,at)[0].assistance).toBe(4);
    const saved=saveCoachAttempt(helped,attempt({hintLevel:0}));
    expect(saved.coachAttempts[0].hintLevel).toBe(4);expect(saved.skills.safety.successes).toBe(0);
    expect(previousCoachHelp(helped,puzzle.fen,at+86400000)).toBe(0);
  });
  it('loads legacy progress and round trips coach decisions without altering existing data', () => {
    const old = freshProgress(); const { coachAttempts: _, ...legacy } = old;
    expect(parseProgress(legacy).coachAttempts).toEqual([]);
    const saved = saveCoachAttempt(old, attempt());
    expect(parseProgress(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    expect(saved.practical).toBeNull(); expect(saved.calculations).toEqual([]);
  });
  it.each([
    { candidates: ['b2b6', 'b2b6'] }, { candidates: ['b2b6', 'b2c8'] }, { prediction: 'g8g8' },
    { replyLoss: null }, { loss: Infinity }, { candidateLosses: [0] }, { candidateLosses: [30, 800] },
    { hintLevel: -1 }, { hintLevel: 5 }, { focus: '__proto__' }, { counted: undefined },
    { kind: 'transfer', sourceFen: puzzle.fen }, { sourceFen: puzzle.fen },
  ])('rejects invalid nested coach evidence: %o', changes => {
    const value = { ...attempt(), ...changes } as CoachAttempt;
    expect(validCoachAttempt(value)).toBe(false);
    expect(() => parseProgress({ ...freshProgress(), coachAttempts: [value] })).toThrow('المدرب');
  });
  it('does not award independent mastery for help, a weak move, or a weak opponent prediction', () => {
    for (const value of [attempt({ hintLevel: 1 }), attempt({ hintLevel: 4 }), attempt({ loss: 100, candidateLosses: [100, 800] }), attempt({ replyLoss: 100 })]) {
      const saved = saveCoachAttempt(freshProgress(), value);
      expect(saved.skills.safety.successes).toBe(0);
      expect(saved.schedules[puzzle.id].due - at).toBe(600000);
      expect(coachProfile(saved).independent).toBe(0);
    }
  });
  it('deduplicates callbacks and awards at most one observation per position per day', () => {
    const value = attempt(); const once = saveCoachAttempt(freshProgress(), value);
    expect(saveCoachAttempt(once, value)).toBe(once);
    const twice = saveCoachAttempt(once, attempt());
    expect(twice.skills).toEqual(once.skills); expect(twice.schedules).toEqual(once.schedules);
    expect(twice.coachAttempts[1].counted).toBe(false);
    const pruned = { ...twice, coachAttempts: [] };
    const repeatedAfterPruning = saveCoachAttempt(pruned, attempt());
    expect(repeatedAfterPruning.skills).toEqual(once.skills);
    expect(repeatedAfterPruning.coachAttempts[0].counted).toBe(false);
    expect(independentCoach(twice.coachAttempts[1])).toBe(false);
    const early=saveCoachAttempt(twice,attempt({at:at+86400000}));expect(early.skills.safety.successes).toBe(1);
    const tomorrow = saveCoachAttempt(twice, attempt({ at: once.schedules[puzzle.id].due }));
    expect(tomorrow.skills.safety.successes).toBe(2);
  });
  it('requires the source review before recording a transfer and completing the daily coach task', () => {
    const base = ensureDailyPlan(freshProgress(), at);
    const primary = coachSession(base, puzzle.id, at)[0];
    const target = coachSession(base, puzzle.id, at)[1];
    expect(target.puzzle.id).not.toBe(primary.puzzle.id);
    const game = new Chess(target.puzzle.fen); const move = game.moves({ verbose: true })[0]; const uci = move.from + move.to + (move.promotion ?? ''); playUci(game, uci);
    const reply = game.isGameOver() ? null : game.moves({ verbose: true })[0];
    const value = attempt({ puzzleId: target.puzzle.id, fen: target.puzzle.fen, skill: target.puzzle.skill, kind: 'transfer', sourceFen: puzzle.fen, candidates: [uci], played: uci, candidateLosses: [0], prediction: reply ? reply.from + reply.to + (reply.promotion ?? '') : null, replyLoss: reply ? 0 : null });
    expect(saveCoachAttempt(base, value)).toBe(base);
    const saved = saveCoachAttempt(saveCoachAttempt(base, attempt()), value);
    expect(saved.plans[localDate(at)].done).toContain('coach:session');
  });
  it('uses distinct training positions and never held-out assessment roots, including initial targets', () => {
    const heldout = new Set(Object.values(practicalForms).flat().map(p => positionKey(p.fen)));
    for (const task of coachSession(freshProgress())) expect(heldout.has(positionKey(task.puzzle.fen))).toBe(false);
    const tasks = coachSession(freshProgress(), Object.values(practicalForms)[0][0].id);
    expect(tasks).toHaveLength(2);
    expect(positionKey(tasks[0].puzzle.fen)).not.toBe(positionKey(tasks[1].puzzle.fen));
  });
  it('opens the exact source exercise even when an easier library alias has the same position', () => {
    const p = freshProgress(), source = review('source');
    p.reviews = [source];
    p.puzzles = [{...puzzle, id:'alias', rating:600}, {...puzzle, id:'game-source', source:'game', rating:2400}];
    expect(coachSession(p, 'game-source', at)[0].puzzle.id).toBe('game-source');
  });
  it('turns repeated poor reply predictions into an explicit calculation focus', () => {
    const p = freshProgress();
    p.coachAttempts = transferPuzzles.slice(0, 3).map(task => attempt({fen: task.fen, replyLoss: 100}));
    expect(coachProfile(p).skill).toBe('calculation');
    expect(coachProfile(p).missedReply).toBe(3);
  });
  it('uses only stable concrete moments in a game lesson and makes no claim of leaving pieces undefended', () => {
    expect(gameLesson([review('unstable', false)])).toBeNull();
    const lesson = gameLesson([review('one'), review('two'), review('unstable', false)])!;
    expect(lesson.count).toBe(2); expect(lesson.total).toBe(3); expect(lesson.evidence).toHaveLength(2);
    expect(lesson.advice).toContain('كان فيه وزير');
  });
  it('starts with a question that reveals neither a move nor a source square', () => {
    const hint = coachHint(puzzle.fen, line('b2b6'), 1);
    expect(hint.move).toBeUndefined(); expect(hint.text).not.toContain('b2'); expect(hint.text).not.toContain('b6');
    expect(coachHint(puzzle.fen, line('b2b6'), 3).move).toBe('b2b6');
  });
});
describe('equal-budget coach calculation', () => {
  it('checks both candidates and scores the predicted reply from the opponent perspective', async () => {
    const search = vi.fn(async (fen: string, options: { move?: string }) => new Chess(fen).turn() === 'w' ? line(options.move ?? 'b2b6', options.move === 'b2b3' ? 0 : 800) : line(options.move ?? 'g8f7', options.move === 'g8f8' ? -900 : -800));
    const task = coachSession(freshProgress(), puzzle.id)[0];
    const outcome = await assessCoach({ search } as unknown as StockfishEngine, task, { candidates: ['b2b6', 'b2b3'], played: 'b2b6', prediction: 'g8f8', focus: 'threats', hintLevel: 0 });
    expect(outcome.result.loss).toBe(0); expect(outcome.result.replyLoss).toBe(100); expect(outcome.result.candidateLosses).toEqual([0, 800]);
    expect(validCoachAttempt(outcome.result)).toBe(true);
    for (const call of search.mock.calls) expect(call[1]).toMatchObject({ nodes: 160000 });
  });
  it('cancels without returning a decision to persist', async () => {
    const ctrl = new AbortController();
    const search = vi.fn(async () => { ctrl.abort(); throw new DOMException('Cancelled', 'AbortError'); });
    await expect(assessCoach({ search } as unknown as StockfishEngine, coachSession(freshProgress(), puzzle.id)[0], { candidates: ['b2b6'], played: 'b2b6', prediction: 'g8f7', focus: 'threats', hintLevel: 0 }, ctrl.signal)).rejects.toThrow('Cancelled');
  });
});
