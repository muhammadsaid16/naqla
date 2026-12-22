import { describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import { classifyLoss, detectMotif, displayScore, lineToSan, playUci, reviewMove, scoreValue } from '../src/lib/analysis';
import { parseInfo, type StockfishEngine } from '../src/lib/engine';
import { addReview, freshProgress, mastery, orderedPuzzles, recordAttempt, scheduleAttempt } from '../src/lib/progress';
import { starterPuzzles } from '../src/lib/puzzles';
import type { EngineLine, Review } from '../src/lib/types';

describe('UCI results and score perspective', () => {
  it('parses exact cp and mate scores and skips search bounds', () => {
    expect(parseInfo('info depth 14 multipv 1 score cp -37 nodes 42000 pv e7e5 g1f3')).toMatchObject({ move: 'e7e5', score: { kind: 'cp', value: -37 }, depth: 14, nodes: 42000 });
    expect(parseInfo('info depth 4 score mate 2 nodes 123 pv e1e8')).toMatchObject({ score: { kind: 'mate', value: 2 } });
    expect(parseInfo('info depth 9 score cp 500 lowerbound pv e2e4')).toBeNull();
    expect(parseInfo('info string loading NNUE')).toBeNull();
  });
  it('ranks mate separately and normalizes white-perspective display', () => {
    expect(scoreValue({ kind: 'mate', value: 1 })).toBeGreaterThan(scoreValue({ kind: 'cp', value: 2000 }));
    expect(scoreValue({ kind: 'mate', value: 1 })).toBeGreaterThan(scoreValue({ kind: 'mate', value: 5 }));
    expect(scoreValue({ kind: 'mate', value: -5 })).toBeGreaterThan(scoreValue({ kind: 'mate', value: -1 }));
    expect(displayScore({ kind: 'cp', value: 150 }, 'b')).toBe('−1.5');
    expect(displayScore({ kind: 'mate', value: 2 }, 'b')).toBe('−M2');
  });
  it.each([[0, 'best'], [15, 'best'], [16, 'good'], [60, 'inaccuracy'], [130, 'mistake'], [250, 'blunder']] as const)('classifies loss %s as %s', (loss, grade) => { expect(classifyLoss(loss)).toBe(grade); });
});

describe('verified tactical explanations', () => {
  it.each(starterPuzzles)('$id has a legal position and legal intended continuation', puzzle => {
    const game = new Chess(puzzle.fen);
    expect(game.isGameOver()).toBe(false);
    for (const move of puzzle.line) expect(() => playUci(game, move)).not.toThrow();
  });
  it('verifies mate, knight check-fork, and an undefended queen', () => {
    expect(detectMotif(starterPuzzles[0].fen, starterPuzzles[0].line).kind).toBe('mate');
    expect(detectMotif(starterPuzzles[1].fen, starterPuzzles[1].line).kind).toBe('fork');
    expect(detectMotif(starterPuzzles[2].fen, starterPuzzles[2].line).kind).toBe('hanging');
  });
  it('does not invent a tactical explanation for a positional move', () => {
    expect(detectMotif(new Chess().fen(), ['e2e4', 'e7e5']).kind).toBe('unknown');
    expect(lineToSan(new Chess().fen(), ['e2e4', 'e7e5', 'nonsense'])).toEqual(['e4', 'e5']);
  });
});

describe('learning and spaced repetition', () => {
  const now = 1700000000000;
  it('uses FSRS memory states and increasing intervals for due independent successes', () => {
    const one = scheduleAttempt(undefined, true, false, now);
    const two = scheduleAttempt(one, true, false, one.due);
    const three = scheduleAttempt(two, true, false, two.due);
    expect(one.due - now).toBe(one.memory!.scheduled_days*86400000);
    expect(two.interval).toBeGreaterThan(one.interval);
    expect(three.interval).toBeGreaterThan(two.interval);
    expect(three.successes).toBe(3);
  });
  it('never counts assisted solutions as mastery and returns them after 10 minutes', () => {
    const assisted = scheduleAttempt(undefined, true, true, now);
    expect(assisted.successes).toBe(0);
    expect(assisted.repetitions).toBe(0);
    expect(assisted.due - now).toBe(600000);
    const p = recordAttempt(freshProgress(), starterPuzzles[0], true, true, now);
    expect(p.skills.tactics).toEqual({ successes: 0, failures: 1 });
    expect(mastery(p, 'tactics')).toBe(33);
  });
  it('prioritizes due tasks over future tasks', () => {
    const p = recordAttempt(freshProgress(), starterPuzzles[0], true, false, now);
    expect(orderedPuzzles(p, now)[0].id).not.toBe(starterPuzzles[0].id);
    expect(orderedPuzzles(p, now).at(-1)?.id).toBe(starterPuzzles[0].id);
  });
});

describe('move assessment and generated exercises', () => {
  const makeLine = (move: string, score: number): EngineLine => ({ move, pv: [move], depth: 12, nodes: 60000, score: { kind: 'cp', value: score } });
  it('rechecks a mistake at higher equal budgets and keeps score signs for black', async () => {
    const search = vi.fn()
      .mockResolvedValueOnce(makeLine('e7e5', 100))
      .mockResolvedValueOnce(makeLine('a7a5', -100))
      .mockResolvedValueOnce(makeLine('e7e5', 110))
      .mockResolvedValueOnce(makeLine('a7a5', -120));
    const game = new Chess(); game.move('e4');
    const review = await reviewMove({ search } as unknown as StockfishEngine, game.fen(), 'a7a5', 2);
    expect(review.color).toBe('b'); expect(review.loss).toBe(230); expect(review.stable).toBe(true);
    expect(search.mock.calls.map(c => c[1].nodes)).toEqual([480000, 480000, 1600000, 1600000]);
    const updated = addReview(freshProgress(), review);
    expect(updated.puzzles).toHaveLength(0); // An unexplained opening delta is not a focused puzzle.
    expect(updated.reviews).toHaveLength(1);
    expect(addReview(updated, { ...review, id: 'duplicate' }).puzzles).toHaveLength(0);
  });
  it('retains uncertain reviews without turning them into exercises', async () => {
    const search = vi.fn()
      .mockResolvedValueOnce(makeLine('d2d4', 200))
      .mockResolvedValueOnce(makeLine('a2a4', 0))
      .mockResolvedValueOnce(makeLine('d2d4', 300))
      .mockResolvedValueOnce(makeLine('a2a4', 0));
    const review = await reviewMove({ search } as unknown as StockfishEngine, new Chess().fen(), 'a2a4', 1);
    expect(review.stable).toBe(false);
    expect(addReview(freshProgress(), review).puzzles).toHaveLength(0);
  });
});
