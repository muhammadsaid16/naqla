import { Chess } from 'chess.js';
import { brilliantEvidence, playUci } from './analysis';
import type { Review } from './types';

export function isHighlight(review: Review): boolean {
  if (!review.stable || review.grade !== 'best' || review.loss > 15) return false;
  try { return playUci(new Chess(review.fen), review.played).color === review.color; } catch { return false; }
}
export function collectHighlights(previous: Review[], additions: Review[]): Review[] {
  const unique = new Map<string, Review>();
  for (const review of [...previous, ...additions].filter(isHighlight)) {
    const key = review.fen.split(' ').slice(0, 4).join(' ') + ':' + review.played;
    const old = unique.get(key);
    if (!old || (!brilliantEvidence(old) && brilliantEvidence(review))) unique.set(key, review);
  }
  return [...unique.values()].sort((a, b) => Number(!!brilliantEvidence(b)) - Number(!!brilliantEvidence(a)) || b.createdAt - a.createdAt).slice(0, 100);
}
export function highlightFrames(review: Review): string[] {
  const game = new Chess(review.fen);
  const frames = [game.fen()];
  const line = review.actual.pv[0] === review.played ? review.actual.pv.slice(0, 3) : [review.played];
  for (const move of line) { try { playUci(game, move); frames.push(game.fen()); } catch { break; } }
  if (frames.length < 2) throw new Error('النقلة المحفوظة مش قانونية في الموقف ده.');
  return frames;
}
