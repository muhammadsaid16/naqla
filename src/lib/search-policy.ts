import { Chess } from 'chess.js';
import { replayEvidence } from './line-evidence';
import type { EngineLine, Review } from './types';

export function criticalPosition(fen:string,lines:EngineLine[]=[]):Review['critical'] {
  const game=new Chess(fen),legal=game.moves({verbose:true});
  if(legal.length===1)return 'only-move';
  if(game.isCheck())return 'check';
  if(legal.some(m=>m.promotion))return 'promotion';
  const [first,second]=lines;
  if(first&&second&&first.move!==second.move&&Math.abs(first.depth-second.depth)<=1&&[first,second].every(l=>l.depth>=12&&l.nodes>=40000&&replayEvidence(fen,l))){
    if(first.score.kind==='mate'&&first.score.value>0&&(second.score.kind!=='mate'||second.score.value<0))return 'narrow-choice';
    if(first.score.kind==='cp'&&second.score.kind==='cp'&&first.score.value-second.score.value>=120)return 'narrow-choice';
  }
  return undefined;
}
