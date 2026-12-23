import { Chess } from 'chess.js';
import { classifyLoss, detectMotif, moveLoss, playUci, sacrificeInLine, sanFor } from './analysis';
import { reliableLine } from './line-evidence';
import { reviewBookMove } from './opening-book';
import type { StockfishEngine } from './engine';
import type { SearchHistory } from './engine-position';
import type { EngineLine, Review, TrickyAnalysis } from './types';

const TACTICS = new Set(['fork','pin','skewer','discovered']);
const DEFENSE_GAP = 150;

function threat(fen:string,line:EngineLine) {
  const game=new Chess(fen);playUci(game,line.move);
  const motif=detectMotif(fen,line.pv);
  if(TACTICS.has(motif.kind))return {kind:motif.kind,title:motif.title};
  if(sacrificeInLine(fen,line.move,line.pv))return {kind:'sacrifice',title:'تضحية محسوبة'};
  if(game.isCheck())return {kind:'check',title:'كش يحتاج رد دقيق'};
  return null;
}

/** A conservative practical annotation, never a replacement for the loss grade.
 * No rating-frequency or human-difficulty claim is inferred from engine scores. */
export function trickyCandidate(review:Review) {
  try{
    if(!review.stable||!['good','inaccuracy'].includes(review.grade)||classifyLoss(review.loss)!==review.grade||
      review.best.move===review.played||review.actual.move!==review.played||reviewBookMove(review)||
      !reliableLine(review.fen,review.best)||!reliableLine(review.fen,review.actual)||
      Math.abs(moveLoss(review.best.score,review.actual.score)-review.loss)>1||
      review.actual.score.kind!=='cp'||review.actual.score.value < -50||review.actual.score.value>250)return null;
    const game=new Chess(review.fen),move=playUci(game,review.played);
    if(move.color!==review.color||game.isGameOver()||game.moves().length<3)return null;
    const idea=threat(review.fen,review.actual),bestIdea=threat(review.fen,review.best);
    if(!idea||idea.kind===bestIdea?.kind)return null;
    return {fen:game.fen(),idea};
  }catch{return null;}
}

function narrowDefense(fen:string,lines:EngineLine[],actual:EngineLine) {
  if(!Array.isArray(lines)||lines.length!==3||new Set(lines.map(l=>l?.move)).size!==3||
    !lines.every(l=>reliableLine(fen,l)&&l.depth===lines[0].depth))return false;
  const best=lines[0];
  // A direct capture, promotion or checking reply is too obvious for this
  // conservative first version's practical-difficulty proxy.
  const defense=new Chess(fen),reply=playUci(defense,best.move);
  if(reply.captured||reply.promotion||defense.isCheck())return false;
  // Opposite sides must agree approximately about the resulting position.
  if(best.score.kind!=='cp'||actual.score.kind!=='cp'||Math.abs(best.score.value+actual.score.value)>100)return false;
  return lines.slice(1).every(line=>moveLoss(best.score,line.score)>=DEFENSE_GAP);
}

function evidence(review:Review) {
  const candidate=trickyCandidate(review),data=review.tricky;
  if(!candidate||data?.version!==1||!narrowDefense(candidate.fen,data.responses,review.actual)||
    !narrowDefense(candidate.fen,data.confirmation,review.actual)||data.responses[0].move!==data.confirmation[0].move)return null;
  return {...candidate.idea,reply:data.confirmation[0].move,replySan:sanFor(candidate.fen,data.confirmation[0].move),fen:candidate.fen};
}
const cache=new WeakMap<Review,{signature:string;result:ReturnType<typeof evidence>}>();
export function trickyEvidence(review:Review) {
  const signature=JSON.stringify([review.fen,review.played,review.color,review.grade,review.loss,review.stable,review.best,review.actual,review.tricky]);
  const old=cache.get(review);if(old?.signature===signature)return old.result;
  let result:ReturnType<typeof evidence>=null;
  try{result=evidence(review);}catch{/* Malformed or incomplete optional evidence earns no annotation. */}
  cache.set(review,{signature,result});return result;
}

export async function analyseTricky(engine:StockfishEngine,review:Review,signal?:AbortSignal,history?:SearchHistory):Promise<TrickyAnalysis|undefined> {
  const candidate=trickyCandidate(review);
  if(!candidate||typeof engine.searchMany!=='function')return undefined;
  const afterHistory=history?{initialFen:history.initialFen,moves:[...history.moves,review.played]}:undefined;
  const multiplier=engine.edition==='full'?2:1;
  try{
    signal?.throwIfAborted();
    const responses=await engine.searchMany(candidate.fen,{count:3,nodes:320000*multiplier,movetime:6000,signal,history:afterHistory});
    signal?.throwIfAborted();
    if(!narrowDefense(candidate.fen,responses,review.actual))return undefined;
    const confirmation=await engine.searchMany(candidate.fen,{count:3,nodes:960000*multiplier,movetime:10000,signal,history:afterHistory});
    signal?.throwIfAborted();
    const data:TrickyAnalysis={version:1,responses,confirmation};
    return trickyEvidence({...review,tricky:data})?data:undefined;
  }catch(error){if(signal?.aborted)throw error;return undefined;}
}
