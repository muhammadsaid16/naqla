import {Chess,type Color} from 'chess.js';
import {uci} from './analysis';
import {verifiedReview} from './coach-verification';
import {positionPhase} from './position-coach';
import type {EngineScore,Review} from './types';

export const gamePhases=['opening','middle','endgame'] as const;
export type GamePhase=typeof gamePhases[number];
export const phaseNames:Record<GamePhase,string>={opening:'الافتتاح',middle:'وسط اللعب',endgame:'النهاية'};
export type PhaseAccuracy={phase:GamePhase;accuracy:number|null;analyzed:number;total:number};

// Published move formula: https://lichess.org/page/accuracy
// Scores already share the mover's perspective. Mate scores use the 0/100 endpoints.
function chances(score:EngineScore){return score.kind==='mate'?(score.value>0?100:0):100/(1+Math.exp(-0.00368208*score.value));}
export function reviewAccuracy(review:Review):number|null {
  if(!verifiedReview(review))return null;
  const drop=chances(review.best.score)-chances(review.actual.score);
  return drop<=0?100:Math.max(0,Math.min(100,103.1668*Math.exp(-0.04354*drop)-3.1669));
}
/** Phase scores are harmonic means, not a claim to reproduce another site's game score. */
function harmonic(values:number[]):number|null {
  if(!values.length)return null;
  return values.some(value=>value===0)?0:Math.min(100,values.length/values.reduce((sum,value)=>sum+1/value,0));
}

/** Attribute to the position BEFORE each move; phases never go backwards after a promotion.
 * Match the full saved game, including custom FEN and black-to-move starts. */
export function phaseAccuracy(reviews:Review[],pgn:string,color:Color){
  const phases:PhaseAccuracy[]=gamePhases.map(phase=>({phase,accuracy:null,analyzed:0,total:0}));
  const game=new Chess();
  try{game.loadPgn(pgn);}catch{return {phases,validGame:false};}
  const moves=game.history({verbose:true}),turns=new Map<number,{fen:string;move:string;phase:number}>();
  let stage=0;
  for(const [index,move] of moves.entries()){
    stage=Math.max(stage,gamePhases.indexOf(positionPhase(new Chess(move.before))));
    if(move.color===color){phases[stage].total++;turns.set(index+1,{fen:move.before,move:uci(move),phase:stage});}
  }
  const latest=new Map<number,{review:Review;accuracy:number;phase:number}>();
  for(const review of reviews){
    const turn=turns.get(review.ply);
    if(!turn||review.color!==color||review.played!==turn.move)continue;
    try{if(new Chess(review.fen).fen()!==turn.fen)continue;}catch{continue;}
    const accuracy=reviewAccuracy(review);if(accuracy===null)continue;
    const previous=latest.get(review.ply);
    if(!previous||review.createdAt>=previous.review.createdAt)latest.set(review.ply,{review,accuracy,phase:turn.phase});
  }
  for(const [index,phase] of phases.entries()){
    const scores=[...latest.values()].filter(item=>item.phase===index).map(item=>item.accuracy);
    phase.analyzed=scores.length;phase.accuracy=harmonic(scores);
  }
  return {phases,validGame:true};
}
