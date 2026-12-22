import { Chess } from 'chess.js';

export type SearchHistory = { initialFen: string; moves: string[] };

/** Capture an immutable prefix, including the true root of a custom-FEN PGN. */
export function engineHistory(game: Chess, plies?: number): SearchHistory {
  const history = game.history({verbose: true});
  if (plies !== undefined && (!Number.isInteger(plies) || plies < 0 || plies > history.length)) throw new Error('تاريخ النقلات غير صالح.');
  return {initialFen: history[0]?.before ?? game.fen(), moves: history.slice(0, plies).map(m => m.from + m.to + (m.promotion ?? ''))};
}

/** Never silently attach the wrong history to an otherwise valid board. */
export function enginePositionCommand(fen: string, history?: SearchHistory): string {
  const current = new Chess(fen).fen();
  if (!history) return 'position fen ' + current;
  const game = new Chess(history.initialFen);
  const initialFen = game.fen();
  for (const move of history.moves) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) throw new Error('تاريخ النقلات غير صالح.');
    game.move({from: move.slice(0, 2), to: move.slice(2, 4), ...(move[4] ? {promotion: move[4]} : {})});
  }
  if (game.fen() !== current) throw new Error('تاريخ النقلات لا يطابق الموقف الحالي.');
  return 'position fen ' + initialFen + (history.moves.length ? ' moves ' + history.moves.join(' ') : '');
}
