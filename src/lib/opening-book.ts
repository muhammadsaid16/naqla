import {Chess} from 'chess.js';
import {openings} from './openings';
import type {Review} from './types';

export type BookMove={openingId:string;name:string;eco:string;note:string};
const positionKey=(fen:string)=>fen.split(' ').slice(0,4).join(' ');
let book:Map<string,Map<string,BookMove>>|undefined;
// Build on first lookup, after opening data and analysis modules are initialized.
function openingIndex(){
 if(book)return book;
 const index=new Map<string,Map<string,BookMove>>();
 for(const opening of openings)for(const step of opening.steps){
  const key=positionKey(step.before),moves=index.get(key)??new Map<string,BookMove>();
  if(!moves.has(step.uci))moves.set(step.uci,{openingId:opening.id,name:opening.name,eco:opening.eco,note:step.note});
  index.set(key,moves);
 }
 book=index;return book;
}

/** Match a taught position and its actual continuation, including side, castling and en-passant rights. */
export function openingBookMove(fen:string,move:string):BookMove|null {
 try{
  const position=new Chess(fen),normalized=position.fen();
  // The bundled book teaches opening lines, not repeated positions later in a game.
  if(Number(normalized.split(' ')[5])>20)return null;
  return openingIndex().get(positionKey(normalized))?.get(move)??null;
 }catch{return null;}
}

/** Opening familiarity must never conceal an engine-detected inaccuracy or worse. */
export function reviewBookMove(review:Pick<Review,'fen'|'played'|'grade'|'loss'>):BookMove|null {
 return (review.grade==='best'||review.grade==='good')&&review.loss<60?openingBookMove(review.fen,review.played):null;
}
