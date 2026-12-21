import { describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import { classifyLoss, detectMotif, moveLoss, reviewMove } from '../src/lib/analysis';
import { summarizeGame } from '../src/lib/report';
import type { StockfishEngine } from '../src/lib/engine';
import type { EngineLine, EngineScore, Review } from '../src/lib/types';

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
      motif: {...detectMotif(new Chess().fen(), ['e2e4']), skill}, createdAt: 1,
    });
    const summary = summarizeGame([review(false, 900, 'safety'), review(true, 100, 'tactics')]);
    expect(summary.total).toBe(2);
    expect(summary.serious).toBe(0);
    expect(summary.skill).toBe('tactics');
    expect(summary.moments.map(r => r.id)).toEqual(['tactics']);
  });
});
