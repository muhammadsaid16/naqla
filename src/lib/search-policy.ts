import { Chess } from 'chess.js';
import { replayEvidence } from './line-evidence';
import type { EngineLine, Review } from './types';

/** Explicit bounded budgets; node/time ceilings stop at whichever is reached first.
 * Full NNUE gets more work, while Lite remains usable on modest offline devices. */
export function reviewBudget(edition: 'lite' | 'full' = 'lite', deep = false, brilliant = false) {
  const multiplier = edition === 'full' ? 2 : 1;
  return {nodes: (brilliant ? 2000000 : deep ? 1600000 : 480000) * multiplier, movetime: deep ? 18000 : 10000};
}
export function alternativeBudget(edition: 'lite' | 'full' = 'lite') {
  return {nodes: edition === 'full' ? 240000 : 120000, movetime: 4000, count: 2};
}
export const strongestPlayBudget = {nodes: 3000000, movetime: 15000} as const;

export function criticalPosition(fen:string,lines:EngineLine[]=[]):Review['critical'] {
  const game=new Chess(fen),legal=game.moves({verbose:true});
  if(legal.length===1)return 'only-move';
  if(game.isCheck())return 'check';
  if(legal.some(m=>m.promotion))return 'promotion';
  const [first,second]=lines;
  if(first&&second&&first.move!==second.move&&first.depth===second.depth&&[first,second].every(l=>l.depth>=12&&l.nodes>=40000&&replayEvidence(fen,l))){
    if(first.score.kind==='mate'&&first.score.value>0&&(second.score.kind!=='mate'||second.score.value<0))return 'narrow-choice';
    if(first.score.kind==='cp'&&second.score.kind==='cp'&&first.score.value-second.score.value>=120)return 'narrow-choice';
  }
  return undefined;
}
