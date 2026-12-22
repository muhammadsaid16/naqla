import { Chess } from 'chess.js';
import { moveLoss, playUci } from './analysis';
import type { StockfishEngine } from './engine';
import type { EngineLine } from './types';
import { criticalPosition } from './search-policy';
import { reliableLine } from './line-evidence';

type Search = StockfishEngine['search'];
type Options = Omit<NonNullable<Parameters<Search>[1]>, 'move' | 'skill'>;
const PASS_LOSS = 30;
const UNCERTAIN_BAND = 10;

export class UnreliableAnalysisError extends Error {
  constructor() {
    super('التحليل لسه غير كافي لتقييم المحاولة بثقة. جرّب تاني؛ النتيجة دي مش هتتحسب في مستواك.');
    this.name = 'UnreliableAnalysisError';
  }
}

/** Evidence floors are a bounded-search policy, not a proof that every evaluation is exact. */
export function trainingEvidence(fen: string, line: EngineLine): boolean {
  return reliableLine(fen,line);
}

/** Grade all candidates against one equally-budgeted root search; retry doubtful evidence once. */
export async function evaluateTrainingMoves(search: Search, fen: string, moves: string[], options: Options = {}) {
  const game = new Chess(fen);
  moves.forEach(move => playUci(new Chess(fen), move));
  if (game.isGameOver()) throw new UnreliableAnalysisError();
  const baseNodes = Math.max(options.nodes ?? 160000,criticalPosition(fen)?320000:0);
  let previous: number[] | undefined;
  for (let pass = 0; pass < 2; pass++) {
    options.signal?.throwIfAborted();
    const budget = { ...options, nodes: baseNodes * (pass ? 4 : 1), ...(pass ? { movetime: Math.max(options.movetime ?? 8000, 12000) } : {}) };
    const best = await search(fen, budget);
    options.signal?.throwIfAborted();
    const actual: EngineLine[] = [];
    for (const move of moves) {
      actual.push(move === best.move ? best : await search(fen, { ...budget, move }));
      options.signal?.throwIfAborted();
    }
    const losses = actual.map(line => moveLoss(best.score, line.score));
    const reliable = trainingEvidence(fen, best) && actual.every((line, i) => line.move === moves[i]
      && trainingEvidence(fen, line) && moveLoss(line.score, best.score) <= PASS_LOSS);
    if (reliable) {
      if (previous && losses.some((loss, i) => (loss <= PASS_LOSS) !== (previous![i] <= PASS_LOSS))) throw new UnreliableAnalysisError();
      if (pass || !losses.some(loss => Math.abs(loss - PASS_LOSS) <= UNCERTAIN_BAND)) return { best, actual, losses };
      previous = losses;
    }
  }
  throw new UnreliableAnalysisError();
}

export async function trustedTrainingSearch(search: Search, fen: string, options: Options = {}) {
  return (await evaluateTrainingMoves(search, fen, [], options)).best;
}
