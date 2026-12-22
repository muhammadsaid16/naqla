import { Chess } from 'chess.js';
import { detectMotif, moveLoss, uci } from './analysis';
import { replayEvidence } from './line-evidence';
import { trainingEvidence, evaluateTrainingMoves, UnreliableAnalysisError } from './training-analysis';
import type { StockfishEngine } from './engine';
import type { Puzzle, Review } from './types';

/** Check before adding generated tasks. Several strong answers remain an open exercise. */
export function generatedPuzzle(review:Review):Puzzle|null {
  const game=new Chess(review.fen);
  if(!review.stable||review.loss<60||review.best.move===review.played||game.isGameOver()||game.moves().length<2||!trainingEvidence(review.fen,review.best)||!replayEvidence(review.fen,review.actual))return null;
  const replay=replayEvidence(review.fen,review.best);if(!replay)return null;
  const pv=replay.moves.map(uci),motif=detectMotif(review.fen,pv);
  // Quiet, unexplained evaluation differences stay in the review, not the drill queue.
  if(motif.kind==='unknown'||motif.kind==='calculation')return null;
  const usable=(review.alternatives??[]).filter(l=>trainingEvidence(review.fen,l));
  const multiple=usable.some(l=>l.move!==review.best.move&&moveLoss(review.best.score,l.score)<=30);
  const decisions=Math.min(3,Math.ceil(replay.moves.length/2));
  return {diagnostic:true,id:'game-'+review.id,theme:motif.kind==='fork'?'fork':motif.kind==='hanging'?'safety':motif.kind==='promotion'?'promotion':motif.kind==='mate'?'ladder':undefined,fen:review.fen,solution:review.best.move,line:pv,decisions,title:motif.title,
    description:multiple?'موقف من لعبك فيه أكتر من اختيار قوي في البحث الحالي. اختار فكرة سليمة وكمّل الحساب؛ كل نقلة بتتراجع بالمحرك.':'موقف من لعبك. اختار نقلة قوية وكمّل الفكرة؛ الحلول البديلة المقبولة بتتراجع بالمحرك، مش بالمطابقة مع نقلة محفوظة.',skill:motif.skill,source:'game',createdAt:review.createdAt};
}

/** Full legal roots, current search, and equal-budget grading for alternative solutions. */
export function validateGeneratedRoot(puzzle:Puzzle){
  const root=new Chess(puzzle.fen);
  if(puzzle.source!=='game'||root.isGameOver()||root.moves().length<2||puzzle.line[0]!==puzzle.solution||!replayEvidence(puzzle.fen,{move:puzzle.solution,pv:puzzle.line,score:{kind:'cp',value:0},depth:0,nodes:0}))throw new Error('التمرين المحفوظ محتاج إعادة تحليل من المباراة قبل احتسابه.');
}
const rootCache=new WeakMap<Puzzle,{signature:string;valid:boolean}>();
export function trainableGeneratedPuzzle(puzzle:Puzzle):boolean {
  const signature=puzzle.fen+'|'+puzzle.solution+'|'+puzzle.line.join(' '),cached=rootCache.get(puzzle);
  if(cached?.signature===signature)return cached.valid;
  let valid=false;
  try{validateGeneratedRoot(puzzle);valid=!['unknown','calculation'].includes(detectMotif(puzzle.fen,puzzle.line).kind);}catch{valid=false;}
  rootCache.set(puzzle,{signature,valid});return valid;
}
export function validateGeneratedLesson(puzzle:Puzzle,fen:string,best:Review['best']){
  // At the root, suppress a saved puzzle whose current solution no longer has
  // an observable lesson. Later decisions may be quiet continuations of it.
  if(fen===puzzle.fen){
    const motif=detectMotif(fen,best.pv);
    if(['unknown','calculation'].includes(motif.kind))throw new UnreliableAnalysisError();
    if(!new Chess(fen).moves({verbose:true}).some(m=>uci(m)===best.move))throw new UnreliableAnalysisError();
  }
}
export async function checkGeneratedAttempt(engine:StockfishEngine,puzzle:Puzzle,fen:string,move:string,options:NonNullable<Parameters<StockfishEngine['search']>[1]>={}){
  validateGeneratedRoot(puzzle);
  const graded=await evaluateTrainingMoves(engine.search.bind(engine),fen,[move],options);
  validateGeneratedLesson(puzzle,fen,graded.best);
  return graded;
}
