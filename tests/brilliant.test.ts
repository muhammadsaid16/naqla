import { describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import { BRILLIANT_NODES, brilliantEvidence, reviewMove, sacrificeInLine } from '../src/lib/analysis';
import { validReview, readBackup } from '../src/lib/backup';
import { freshProgress } from '../src/lib/progress';
import type { EngineLine, Review } from '../src/lib/types';
import type { StockfishEngine } from '../src/lib/engine';

const fen = '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16';
const pv = ['b3b8', 'd7b8', 'd1d8'];
const line: EngineLine = { move: pv[0], pv, score: { kind: 'mate', value: 2 }, depth: 20, nodes: BRILLIANT_NODES };
const review: Review = { id: 'opera', fen, played: pv[0], san: 'Qb8+', color: 'w', ply: 31, best: line, actual: line, loss: 0, grade: 'best', stable: true, createdAt: 1, motif: { kind: 'calculation', skill: 'calculation', title: 'احسب', explanation: 'خط قانوني', squares: [] } };

describe('conservative Brilliant detection', () => {
  it('retains earlier 240k-node awards and restores backups after increasing the search budget',()=>{
    const legacyLine:EngineLine={...line,depth:16,nodes:240000,score:{kind:'cp',value:100}};
    const legacy={...review,best:legacyLine,actual:legacyLine};
    expect(brilliantEvidence(legacy)?.square).toBe('b8');
    const progress=freshProgress();progress.highlights=[legacy];progress.reviews=[legacy];
    const restored=readBackup(JSON.stringify(progress));
    expect(restored.highlights).toHaveLength(1);expect(brilliantEvidence(restored.highlights[0])?.square).toBe('b8');
  });
  it('recognizes a legally replayed queen sacrifice and its compensation', () => {
    expect(sacrificeInLine(fen, pv[0], pv)).toEqual({ square: 'b8', piece: 'q', name: 'وزير' });
    expect(brilliantEvidence(review)?.square).toBe('b8');
  });
  it('uses the moving side perspective for black sacrifices too', () => {
    const blackFen = '2kr4/ppp2ppp/1q6/4p3/4P1b1/4Q3/P2N1PPP/4KB1R b K - 0 16';
    const blackLine = { ...line, move: 'b6b1', pv: ['b6b1', 'd2b1', 'd8d1'] };
    expect(brilliantEvidence({ ...review, fen: blackFen, color: 'b', played: blackLine.move, best: blackLine, actual: blackLine })?.square).toBe('b1');
  });
  it('requires deeper search before awarding Brilliant', async () => {
    const search = vi.fn().mockResolvedValueOnce({ ...line, nodes: 60000 }).mockResolvedValueOnce(line);
    const result = await reviewMove({ search } as unknown as StockfishEngine, fen, pv[0], 31);
    expect(search.mock.calls.map(c => c[1].nodes)).toEqual([240000, BRILLIANT_NODES]);
    expect(brilliantEvidence(result)).not.toBeNull();
  });
  it.each([
    { stable: false }, { loss: 16 }, { grade: 'good' },
    { best: { ...line, move: 'b3e6' } },
    { actual: { ...line, score: { kind: 'cp', value: -1 } } },
    { actual: { ...line, score: { kind: 'mate', value: -2 } } },
    { actual: { ...line, nodes: 60000, score: { kind: 'cp', value: 100 } } }, { best: { ...line, depth: 11 } },
    { actual: { ...line, pv: [...pv, 'a1a8'] } },
  ] as Partial<Review>[])('rejects insufficient or contradictory evidence: %j', patch => {
    expect(brilliantEvidence({ ...review, ...patch })).toBeNull();
  });
  it('does not treat ordinary best moves, exchanges or incomplete lines as Brilliant', () => {
    expect(sacrificeInLine(new Chess().fen(), 'e2e4', ['e2e4', 'e7e5', 'g1f3'])).toBeNull();
    expect(sacrificeInLine(fen, pv[0], pv.slice(0, 2))).toBeNull();
    expect(sacrificeInLine(fen, 'b3e6', pv)).toBeNull();
    const exchange = '4k3/8/3p4/4r3/8/8/4R3/4K3 w - - 0 1';
    expect(sacrificeInLine(exchange, 'e2e5', ['e2e5', 'd6e5', 'e1e2'])).toBeNull();
  });
  it('does not award Brilliant when the deeper search refutes the sacrifice', async () => {
    const search = vi.fn().mockResolvedValueOnce({ ...line, nodes: 60000 })
      .mockResolvedValueOnce({ ...line, move: 'b3e6', pv: ['b3e6'], score: { kind: 'cp', value: 300 } })
      .mockResolvedValueOnce({ ...line, score: { kind: 'cp', value: -100 } });
    const result = await reviewMove({ search } as unknown as StockfishEngine, fen, pv[0], 31);
    expect(brilliantEvidence(result)).toBeNull();
    expect(result.grade).toBe('blunder');
  });
  it('derives the award without changing the saved review or backup schema', () => {
    expect(validReview(review)).toBe(true);
    const progress = freshProgress(); progress.reviews = [review];
    const restored = readBackup(JSON.stringify(progress)).reviews[0];
    expect(brilliantEvidence(restored)).toEqual(brilliantEvidence(review));
  });
  it('accepts a deep forced mate when Stockfish finishes before the node budget', () => {
    const solved = { ...line, nodes: 19109, depth: 245 };
    expect(brilliantEvidence({ ...review, best: solved, actual: solved })).not.toBeNull();
  });
});
