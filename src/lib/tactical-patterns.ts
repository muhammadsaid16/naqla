import { Chess, type Move, type Square } from 'chess.js';
import type { Motif } from './types';

const value = {p: 1, n: 3, b: 3, r: 5, q: 9, k: 100};
function legalAttack(game: Chess, from: Square, to: Square): boolean {
  const piece = game.get(from);
  if (!piece || !game.attackers(to, piece.color).includes(from)) return false;
  if (game.get(to)?.type === 'k') return true;
  // Geometric attacks by an absolutely pinned piece are not usable fork targets.
  const fields = game.fen().split(' ');
  if (fields[1] !== piece.color) { fields[1] = piece.color; fields[3] = '-'; }
  const ownTurn = new Chess(fields.join(' '));
  return ownTurn.moves({square: from, verbose: true}).some(m => m.to === to);
}
function rayTargets(game: Chess, from: Square, dx: number, dy: number) {
  const result: {square: Square; type: keyof typeof value; color: 'w' | 'b'}[] = [];
  for (let x = from.charCodeAt(0) - 97 + dx, y = Number(from[1]) - 1 + dy; x >= 0 && x < 8 && y >= 0 && y < 8; x += dx, y += dy) {
    const square = (String.fromCharCode(97 + x) + (y + 1)) as Square, piece = game.get(square);
    if (piece) result.push({...piece, square});
    if (result.length === 2) break;
  }
  return result;
}
/** Describe verifiable board geometry, never promise material gain from a motif alone. */
export function tacticalPattern(before: Chess, after: Chess, move: Move): Motif | null {
  const targets = after.board().flat().filter(p => p && p.color !== move.color && value[p.type] >= 3 && legalAttack(after, move.to, p.square));
  if (targets.length >= 2 && targets.some(p => !before.attackers(p!.square, move.color).includes(move.from))) {
    const check = targets.some(p => p!.type === 'k');
    return {kind: 'fork', skill: 'tactics', title: move.piece === 'n' && check ? 'شوكة بالحصان مع كش' : 'هجوم مزدوج',
      explanation: check ? 'القطعة بتهاجم الملك وقطعة تانية في نفس الوقت. الرد على الكش إجباري؛ راجع استمرار المحرك لتعرف النتيجة.' : 'القطعة بتهاجم هدفين مهمين في نفس الوقت. افحص رد الخصم وحماية القطعة؛ وجود الشوكة وحده مش ضمان لكسب مادة.',
      squares: [move.to, ...targets.map(p => p!.square)]};
  }
  if (['b', 'r', 'q'].includes(move.piece)) {
    const directions = [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dy] of directions) {
      if (move.piece === 'b' && (!dx || !dy) || move.piece === 'r' && dx && dy) continue;
      const [front, back] = rayTargets(after, move.to, dx, dy);
      if (!front || !back || front.color === move.color || back.color === move.color || !legalAttack(after, move.to, front.square)) continue;
      if (back.type === 'k' && front.type !== 'k') return {kind: 'pin', skill: 'tactics', title: 'تثبيت على الملك', explanation: 'القطعة الأمامية ساترة ملكها على نفس الخط؛ ما تقدرش تسيب الخط وتكشفه للكش. افحص النقلات القانونية والاستمرار قبل الحكم على المكسب.', squares: [move.to, front.square, back.square]};
      if (value[front.type] > value[back.type] && value[back.type] >= 3) return {kind: 'skewer', skill: 'tactics', title: 'سيخ على خط واحد', explanation: 'هدف أعلى قيمة قدّام قطعة تانية على نفس خط الهجوم. لو الهدف الأمامي اتحرك من الخط، الهجوم هيوصل للقطعة اللي وراه؛ راجع الدفاعات في الاستمرار.', squares: [move.to, front.square, back.square]};
    }
  }
  for (const slider of after.board().flat()) {
    if (!slider || slider.color !== move.color || slider.square === move.to || !['b', 'r', 'q'].includes(slider.type)) continue;
    const target = after.board().flat().find(p => p && p.color !== move.color && value[p.type] >= 3 && legalAttack(after, slider.square, p.square) && !before.attackers(p.square, move.color).includes(slider.square));
    if (target) return {kind: 'discovered', skill: 'tactics', title: target.type === 'k' ? 'كش بالكشف' : 'هجوم بالكشف', explanation: 'تحريك القطعة فتح خط هجوم لقطعة تانية. افحص الهدف الجديد ورد الخصم؛ فتح الخط وحده مش إثبات لكسب إجباري.', squares: [move.from, move.to, slider.square, target.square]};
  }
  return null;
}

/** Legacy generic explanations also carry no evidence of a calculation weakness. */
export function diagnosticMotif(motif: Motif): boolean {
  return motif.kind !== 'unknown' && !(motif.kind === 'calculation' && motif.squares.length === 0);
}
