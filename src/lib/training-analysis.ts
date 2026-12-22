import { Chess } from 'chess.js';
import { moveLoss, playUci } from './analysis';
import type { StockfishEngine } from './engine';
import type { EngineLine } from './types';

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
  if (!line || !Number.isFinite(line.score?.value) || !['cp', 'mate'].includes(line.score.kind)
    || !Number.isFinite(line.nodes) || line.nodes < 0 || !Number.isFinite(line.depth) || line.depth < 0
    || line.pv[0] !== line.move) return false;
  try {
    const game = new Chess(fen);
    playUci(game, line.move);
    // Immediate mate can be checked exhaustively without a minimum search budget.
    if (game.isCheckmate() && line.score.kind === 'mate' && line.score.value === 1) return true;
    const solvedMate = line.score.kind === 'mate' && line.score.value !== 0
      && line.depth >= Math.max(20, 2 * Math.abs(line.score.value) - 1);
    return line.depth >= 12 && (line.nodes >= 40000 || solvedMate);
  } catch { return false; }
}

/** Grade all candidates against one equally-budgeted root search; retry doubtful evidence once. */
export async function evaluateTrainingMoves(search: Search, fen: string, moves: string[], options: Options = {}) {
  const game = new Chess(fen);
  moves.forEach(move => playUci(new Chess(fen), move));
  if (game.isGameOver()) throw new UnreliableAnalysisError();
  const baseNodes = options.nodes ?? 160000;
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
