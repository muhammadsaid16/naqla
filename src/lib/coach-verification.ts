import {Chess,type Color,type Move,type PieceSymbol,type Square} from 'chess.js';
import {classifyLoss,moveLoss,playUci,uci} from './analysis';
import {reliableLine,replayEvidence} from './line-evidence';
import type {Review} from './types';

/** Replay the transition instead of trusting a saved Move or a caller's board. */
export function verifiedTransition(before:Chess,after:Chess,move:Move):Move|null {
  try{
    const replay=new Chess(before.fen()),actual=playUci(replay,uci(move));
    if(replay.fen()!==after.fen()||['color','piece','captured','promotion','san','flags'].some(key=>actual[key as keyof Move]!==move[key as keyof Move]))return null;
    return actual;
  }catch{return null;}
}
export function verifiedRecapture(before:Chess,move:Move,previous?:Move):boolean {
  try{return !!previous?.captured&&previous.color!==move.color&&previous.to===move.to&&previous.after===before.fen()&&
    move.captured===(previous.promotion??previous.piece)&&!!verifiedTransition(new Chess(previous.before),before,previous);
  }catch{return false;}
}

/** A stable flag alone is not evidence for an evaluative explanation. */
export function verifiedReview(review:Review) {
  try{
    if(!review.stable||!Number.isFinite(review.loss)||review.loss<0||classifyLoss(review.loss)!==review.grade||
      review.actual.move!==review.played||[review.best,review.actual].some(line=>line.score.kind==='mate'&&line.score.value===0)||!reliableLine(review.fen,review.best)||!reliableLine(review.fen,review.actual)||
      Math.abs(moveLoss(review.best.score,review.actual.score)-review.loss)>1||moveLoss(review.actual.score,review.best.score)>30||
      review.alternatives?.some(line=>reliableLine(review.fen,line)&&moveLoss(line.score,review.best.score)>30))return null;
    if(review.best.move===review.played&&review.loss!==0)return null;
    const before=new Chess(review.fen),after=new Chess(review.fen),move=playUci(after,review.played);
    if(move.color!==review.color||move.san!==review.san)return null;
    return {before,after,move,best:replayEvidence(review.fen,review.best)!,actual:replayEvidence(review.fen,review.actual)!};
  }catch{return null;}
}

/** Hypothetical captures on the existing board, not a forecast of the next turn.
 * In check we must discuss legal evasions instead. Changing sides clears en passant. */
export function legalCapturesAgainst(game:Chess,color:Color):Move[] {
  if(game.isGameOver()||game.turn()===color&&game.isCheck())return [];
  const fields=game.fen().split(' '),side=color==='w'?'b':'w';
  if(fields[1]!==side)fields[3]='-';
  fields[1]=side;
  return new Chess(fields.join(' ')).moves({verbose:true}).filter(m=>m.captured&&m.captured!=='k');
}
export function captureSquare(move:Move):Square{return move.isEnPassant()?(move.to[0]+move.from[1])as Square:move.to;}

const values:Record<PieceSymbol,number>={p:1,n:3,b:3,r:5,q:9,k:0};
export function materialBalance(game:Chess,color:Color){
  return game.board().flat().reduce((sum,p)=>sum+(p?values[p.type]*(p.color===color?1:-1):0),0);
}

export type CoachClaim =
  | {kind:'capture';move:string;piece:PieceSymbol}
  | {kind:'check'|'mate'|'castle';move:string}
  | {kind:'promotion';move:string;piece:PieceSymbol}
  | {kind:'castling-right-lost';move:string;color:Color;flank:'king'|'queen'}
  | {kind:'file-opened';move:string;file:string}
  | {kind:'material-change';line:Review['best'];color:Color;plies:number;delta:number};

/** Claims are typed and replayed; arbitrary prose is never accepted as proof. */
export function verifyCoachClaim(fen:string,claim:CoachClaim):boolean {
  try{
    const before=new Chess(fen),after=new Chess(fen);
    if(claim.kind==='material-change'){
      const evidence=replayEvidence(fen,claim.line);
      if(!evidence||!Number.isInteger(claim.plies)||claim.plies<1||claim.plies>evidence.moves.length||!Number.isFinite(claim.delta))return false;
      for(const move of evidence.moves.slice(0,claim.plies))after.move(move.san);
      return materialBalance(after,claim.color)-materialBalance(before,claim.color)===claim.delta;
    }
    const move=playUci(after,claim.move);
    switch(claim.kind){
      case 'capture':return move.captured===claim.piece;
      case 'check':return after.isCheck();
      case 'mate':return after.isCheckmate();
      case 'castle':return move.isKingsideCastle()||move.isQueensideCastle();
      case 'promotion':return move.promotion===claim.piece;
      case 'castling-right-lost':{
        const right=claim.color==='w'?(claim.flank==='king'?'K':'Q'):(claim.flank==='king'?'k':'q');
        return before.fen().split(' ')[2].includes(right)&&!after.fen().split(' ')[2].includes(right);
      }
      case 'file-opened':return /^[a-h]$/.test(claim.file)&&before.board().flat().some(p=>p?.type==='p'&&p.square[0]===claim.file)&&!after.board().flat().some(p=>p?.type==='p'&&p.square[0]===claim.file);
    }
  }catch{return false;}
}
