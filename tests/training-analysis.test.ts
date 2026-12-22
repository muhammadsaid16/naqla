import { describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import { evaluateTrainingMoves, trainingEvidence, UnreliableAnalysisError } from '../src/lib/training-analysis';
import { assessCoach, coachSession } from '../src/lib/coach';
import { freshProgress } from '../src/lib/progress';
import { advancePractical } from '../src/lib/practical';
import { practicalForms } from '../src/lib/transfer';
import { assessCalculation } from '../src/lib/calculation';
import type { EngineLine, PracticalStep } from '../src/lib/types';
import type { StockfishEngine } from '../src/lib/engine';

const fen = new Chess().fen();
const line = (move = 'e2e4', value = 100, depth = 18, nodes = 160000): EngineLine => ({move, pv: [move], score: {kind: 'cp', value}, depth, nodes});

describe('training analysis confidence', () => {
  it('retries shallow evidence once with a larger equal budget and refuses to grade it', async () => {
    const search = vi.fn().mockResolvedValue(line('e2e4', 0, 1, 1));
    await expect(evaluateTrainingMoves(search, fen, ['e2e4'])).rejects.toBeInstanceOf(UnreliableAnalysisError);
    expect(search.mock.calls.map(call => call[1].nodes)).toEqual([160000, 640000]);
  });
  it('recovers when the larger search produces adequate evidence', async () => {
    const search = vi.fn().mockResolvedValueOnce(line('e2e4', 100, 4, 1000)).mockResolvedValueOnce(line());
    expect((await evaluateTrainingMoves(search, fen, ['e2e4'])).losses).toEqual([0]);
    expect(search).toHaveBeenCalledTimes(2);
  });
  it('requires the actual move to be supported as well as the best move', async () => {
    const search = vi.fn(async (_fen, options) => options.move ? line(options.move, 0, 1, 1) : line());
    await expect(evaluateTrainingMoves(search, fen, ['d2d4'])).rejects.toBeInstanceOf(UnreliableAnalysisError);
    expect(search.mock.calls.map(call => call[1].nodes)).toEqual([160000, 160000, 640000, 640000]);
  });
  it('does not commit a pass/fail decision that flips after the borderline recheck', async () => {
    const search = vi.fn().mockResolvedValueOnce(line()).mockResolvedValueOnce(line('d2d4', 75))
      .mockResolvedValueOnce(line()).mockResolvedValueOnce(line('d2d4', 50));
    await expect(evaluateTrainingMoves(search, fen, ['d2d4'])).rejects.toBeInstanceOf(UnreliableAnalysisError);
  });
  it('accepts a borderline decision only after a consistent stronger recheck', async () => {
    const search = vi.fn().mockResolvedValueOnce(line()).mockResolvedValueOnce(line('d2d4', 75))
      .mockResolvedValueOnce(line()).mockResolvedValueOnce(line('d2d4', 72));
    expect((await evaluateTrainingMoves(search, fen, ['d2d4'])).losses).toEqual([28]);
    expect(search).toHaveBeenCalledTimes(4);
  });
  it('rechecks contradictory root and forced-move evaluations', async () => {
    const search = vi.fn().mockResolvedValueOnce(line('e2e4', 0)).mockResolvedValueOnce(line('d2d4', 200))
      .mockResolvedValueOnce(line('d2d4', 200));
    expect((await evaluateTrainingMoves(search, fen, ['d2d4'])).losses).toEqual([0]);
    expect(search).toHaveBeenCalledTimes(3);
  });
  it('can verify immediate mate without treating a shallow unproven mate claim as evidence', () => {
    const position = '7k/5Q2/6K1/8/8/8/8/8 w - - 0 1';
    expect(trainingEvidence(position, {...line('f7g7', 1, 1, 1), score: {kind: 'mate', value: 1}})).toBe(true);
    expect(trainingEvidence(fen, {...line('e2e4', 1, 1, 1), score: {kind: 'mate', value: 1}})).toBe(false);
    expect(trainingEvidence(fen, line('e2e5'))).toBe(false);
  });
  it('cancels before further searches or returning a grade', async () => {
    const controller = new AbortController();
    const search = vi.fn(async () => {controller.abort(); return line();});
    await expect(evaluateTrainingMoves(search, fen, ['d2d4'], {signal: controller.signal})).rejects.toMatchObject({name: 'AbortError'});
    expect(search).toHaveBeenCalledTimes(1);
  });
});

describe('confidence gates at learning entry points', () => {
  const shallow = vi.fn(async (position: string, options: {move?: string} = {}) => {
    const legal = new Chess(position).moves({verbose: true})[0];
    return line(options.move ?? legal.from + legal.to + (legal.promotion ?? ''), 0, 1, 1);
  });
  it('refuses the shallow coach result before any attempt can be saved', async () => {
    const progress = freshProgress(), task = coachSession(progress)[0];
    const game = new Chess(task.puzzle.fen), move = game.moves({verbose: true})[0];
    const played = move.from + move.to + (move.promotion ?? '');game.move(move);
    const reply = game.moves({verbose: true})[0];
    await expect(assessCoach({search: shallow} as unknown as StockfishEngine, task, {
      candidates: [played], played, prediction: reply ? reply.from + reply.to + (reply.promotion ?? '') : null, focus: 'threats', hintLevel: 0,
    })).rejects.toBeInstanceOf(UnreliableAnalysisError);
    expect(progress.skills).toEqual(freshProgress().skills);expect(progress.coachAttempts).toEqual([]);
  });
  it('refuses shallow practical and calculation grades without advancing a partial attempt', async () => {
    const task = practicalForms.D[0], previous: PracticalStep[] = [];
    await expect(advancePractical(task, previous, task.solution, 'D', new AbortController().signal, shallow)).rejects.toBeInstanceOf(UnreliableAnalysisError);
    expect(previous).toEqual([]);
    await expect(assessCalculation({search: shallow} as unknown as StockfishEngine, 'opera', ['b3b8', 'd7b8', 'd1d8'])).rejects.toBeInstanceOf(UnreliableAnalysisError);
  });
});
