import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import { tacticalPattern } from './tactical-patterns';
import { alternativeBudget, criticalPosition, reviewBudget } from './search-policy';
import { replayEvidence, reliableLine } from './line-evidence';
import { analyseTricky } from './tricky-move';
import type { SearchHistory } from './engine-position';
import type { StockfishEngine } from './engine';
import type { EngineScore, Grade, Motif, Review } from './types';

const pieceNames: Record<PieceSymbol, string> = { p: 'بيدق', n: 'حصان', b: 'فيل', r: 'رخ', q: 'وزير', k: 'ملك' };
const values: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export function uci(move: Move) { return move.from + move.to + (move.promotion ?? ''); }
export function playUci(game: Chess, move: string) {
  return game.move({ from: move.slice(0, 2), to: move.slice(2, 4), ...(move[4] ? { promotion: move[4] } : {}) });
}
export function sanFor(fen: string, move: string): string {
  try { return playUci(new Chess(fen), move).san; } catch { return move; }
}
export function lineToSan(fen: string, line: string[], max = 6): string[] {
  const game = new Chess(fen);
  const output: string[] = [];
  for (const move of line.slice(0, max)) { try { output.push(playUci(game, move).san); } catch { break; } }
  return output;
}
export function scoreValue(score: EngineScore): number {
  return score.kind === 'cp' ? score.value : (score.value > 0 ? 1 : -1) * (100000 - Math.abs(score.value) * 100);
}
/** Educational loss: preserving a forced mate is a successful continuation.
 * Mate distance still orders engine choices through scoreValue, not learner grades. */
export function moveLoss(best: EngineScore, actual: EngineScore): number {
  if (best.kind === 'mate' && best.value > 0 && actual.kind === 'mate' && actual.value > 0) return 0;
  return Math.max(0, scoreValue(best) - scoreValue(actual));
}
export function classifyLoss(loss: number): Grade {
  if (loss <= 15) return 'best';
  if (loss < 60) return 'good';
  if (loss < 130) return 'inaccuracy';
  if (loss < 250) return 'mistake';
  return 'blunder';
}
export function displayScore(score: EngineScore, color: Color = 'w'): string {
  const value = score.value * (color === 'w' ? 1 : -1);
  if (score.kind === 'mate') return (value > 0 ? '+' : '−') + 'M' + Math.abs(value);
  return (value >= 0 ? '+' : '−') + (Math.abs(value) / 100).toFixed(1);
}

/** Only explain concrete, replayable events. No causal prose inferred from an evaluation delta. */
export function detectMotif(fen: string, line: string[]): Motif {
  const game = new Chess(fen);
  const mover = game.turn();
  const fallback: Motif = { kind: 'unknown', skill: 'calculation', title: 'احسب رد الخصم', explanation: 'الخط المحسوب يوضّح استمرار اللعب. جرّب النقلات على الرقعة؛ فرق التقييم وحده لا يحدد سببًا تكتيكيًا.', squares: [] };
  if (!line.length) return fallback;
  let first: Move;
  try { first = playUci(game, line[0]); } catch { return fallback; }
  if (game.isCheckmate()) return { kind: 'mate', skill: 'tactics', title: 'كش مات في نقلة', explanation: 'بعد النقلة دي، الملك في كش ومفيش رد قانوني ينقذه. تقدر تتحقق بنفسك على الرقعة.', squares: [first.to] };
  if (first.promotion) return { kind: 'promotion', skill: 'endgame', title: 'فرصة ترقية', explanation: 'البيدق وصل لآخر صف ويقدر يترقّى. اختيار القطعة جزء من الحل.', squares: [first.to] };
  const pattern = tacticalPattern(new Chess(fen), game, first);
  if (pattern) return pattern;
  if (first.captured) {
    const before = new Chess(fen);
    const defended = before.isAttacked(first.to, mover === 'w' ? 'b' : 'w');
    if (!defended && first.captured !== 'p') return { kind: 'hanging', skill: 'safety', title: 'قطعة من غير حماية', explanation: `كان فيه ${pieceNames[first.captured]} على ${first.to} من غير دفاع مباشر. النقلة بتاخده؛ راجع الخط المحسوب لأي تهديد مقابل.`, squares: [first.to] };
    return { kind: 'capture', skill: 'calculation', title: 'راجع الأخذ والرد', explanation: `النقلة بتاخد ${pieceNames[first.captured]}. احسب رد الخصم قبل ما تحكم على التبادل.`, squares: [first.to] };
  }
  // A later mate is only reported when the entire returned continuation was replayed legally.
  const replay = new Chess(fen);
  try {
    for (const move of line.slice(0, 12)) {
      playUci(replay, move);
      if (replay.isCheckmate() && replay.turn() !== mover) return { kind: 'mate', skill: 'tactics', title: 'هجوم ينتهي بكش مات', explanation: 'الاستمرار المعروض ينتهي بكش مات لو اتلعبت الردود دي. التحليل محدود، ومش معنى كده إننا أثبتنا كل البدائل.', squares: [first.to] };
    }
  } catch { return fallback; }
  return fallback;
}

export async function reviewMove(engine: StockfishEngine, fen: string, move: string, ply: number, signal?: AbortSignal, history?: SearchHistory): Promise<Review> {
  const game = new Chess(fen);
  const played = playUci(game, move);
  signal?.throwIfAborted();
  if (typeof engine.init === 'function') await engine.init();
  const root=async(budget:ReturnType<typeof reviewBudget>)=>{
    signal?.throwIfAborted();
    // SinglePV concentrates the entire budget on finding the strongest root.
    const best=await engine.search(fen,{...budget,signal,history});
    signal?.throwIfAborted();
    if(!replayEvidence(fen,best))throw new Error('المحرك لم يرجع خطًا قانونيًا للتحليل.');
    return best;
  };
  let budget=reviewBudget(engine.edition),best=await root(budget);
  let actual = best.move === move ? best : await engine.search(fen, { ...budget, move, signal, history });
  signal?.throwIfAborted();
  // Alternatives are a separate, smaller search, never the grading reference.
  // There is no need to sample alternatives to a board-verified immediate mate.
  const immediateMate=best.score.kind==='mate'&&best.score.value===1&&new Chess(replayEvidence(fen,best)!.moves[0].after).isCheckmate();
  const alternatives=typeof engine.searchMany==='function'&&!immediateMate
    ? await engine.searchMany(fen,{...alternativeBudget(engine.edition),signal,history}) : [];
  signal?.throwIfAborted();
  let loss = moveLoss(best.score, actual.score);
  const initialGrade = classifyLoss(loss);
  const trusted=()=>reliableLine(fen,best)&&reliableLine(fen,actual)&&actual.move===move&&moveLoss(actual.score,best.score)<=30
    && alternatives.every(line=>!reliableLine(fen,line)||moveLoss(line.score,best.score)<=30);
  let stable = trusted();
  let critical=criticalPosition(fen,alternatives);
  const brilliantCandidate = best.move === move && loss <= 15 && !!sacrificeInLine(fen, move, actual.pv);
  if (loss >= 60 || brilliantCandidate || critical || !stable) {
    budget=reviewBudget(engine.edition,true,brilliantCandidate);
    best=await root(budget);
    actual = best.move === move ? best : await engine.search(fen, { ...budget, move, signal, history });
    signal?.throwIfAborted();
    loss = moveLoss(best.score, actual.score);
    stable = trusted() && classifyLoss(loss) === initialGrade;
  }
  const compared=[best,...alternatives.filter(l=>l.move!==best.move&&!!replayEvidence(fen,l))];
  const review:Review = {
    id: crypto.randomUUID(), fen, played: move, san: played.san, color: played.color, ply,
    best, actual, alternatives:compared, ...(critical?{critical}:{}), loss, grade: classifyLoss(loss), motif: detectMotif(fen, best.pv), stable, createdAt: Date.now(),
  };
  if(!review.stable||!['good','inaccuracy'].includes(review.grade))return review;
  const tricky=await analyseTricky(engine,review,signal,history);
  return tricky?{...review,tricky}:review;
}

export const BRILLIANT_NODES = 2000000;
// Existing awards and backups were verified with this evidence floor. Search
// budgets can increase without retroactively invalidating saved achievements.
const BRILLIANT_EVIDENCE_NODES = 240000;

/** A deliberately narrow heuristic: the moved piece is sacrificed in the actual PV.
 * Unaccepted sacrifices and positional brilliancies are outside this detector. */
export function sacrificeInLine(fen: string, move: string, pv: string[]) {
  if (pv[0] !== move || pv.length < 3) return null;
  try {
    const game = new Chess(fen);
    if (game.isCheck() || game.moves().length < 2) return null;
    const offered = playUci(game, pv[0]);
    if (offered.promotion || !['n', 'b', 'r', 'q'].includes(offered.piece)) return null;
    const reply = playUci(game, pv[1]);
    if (reply.to !== offered.to || reply.captured !== offered.piece ||
      values[offered.piece] - (offered.captured ? values[offered.captured] : 0) < 2) return null;
    // Reject ordinary exchanges that immediately recover the invested material.
    const follow = playUci(game, pv[2]);
    if ((follow.captured ? values[follow.captured] : 0) >= values[offered.piece] - (offered.captured ? values[offered.captured] : 0)) return null;
    for (const next of pv.slice(3)) playUci(game, next);
    return { square: offered.to, piece: offered.piece, name: pieceNames[offered.piece] };
  } catch { return null; }
}

export function brilliantEvidence(review: Review) {
  const { best, actual } = review;
  // Stockfish can finish a forced mate before exhausting the node budget.
  const searchedEnough = (line: Review['best']) => line.nodes >= BRILLIANT_EVIDENCE_NODES ||
    (line.depth >= 20 && line.score.kind === 'mate' && line.score.value > 0);
  if (!review.stable || review.grade !== 'best' || review.loss > 15 ||
    best.move !== review.played || actual.move !== review.played ||
    !searchedEnough(best) || !searchedEnough(actual) || best.depth < 12 || actual.depth < 12 ||
    (actual.score.kind === 'cp' ? actual.score.value < 0 : actual.score.value <= 0)) return null;
  return sacrificeInLine(review.fen, review.played, actual.pv);
}
