import { Chess, type Color, type PieceSymbol } from 'chess.js';
import { replayEvidence } from './line-evidence';
import type { EngineLine, Review } from './types';
import {verifiedReview,verifyCoachClaim} from './coach-verification';

const names:Record<PieceSymbol,string>={p:'البيدق',n:'الحصان',b:'الفيل',r:'الرخ',q:'الوزير',k:'الملك'};
const value={p:1,n:3,b:3,r:5,q:9,k:0};
function material(game:Chess,color:Color){return game.board().flat().reduce((sum,p)=>sum+(p?value[p.type]*(p.color===color?1:-1):0),0);}
function branch(fen:string,line:EngineLine,color:Color,plies:number){
  const replay=replayEvidence(fen,line);if(!replay)return null;
  const moves=replay.moves.slice(0,plies),game=new Chess(fen),start=material(game,color);
  const initial=new Chess(fen);
  const events=moves.map((move,index)=>{
    game.move(move.san);
    const actor=move.color===color?'أنت':'الخصم';
    const action=move.isKingsideCastle()||move.isQueensideCastle()?'بيبيّت':move.captured?`بياخد ${names[move.captured]}${move.isEnPassant()?' بالتجاوز':''}`:`بينقل ${names[move.piece]}`;
    const opened=index===0?'abcdefgh'.split('').filter(file=>initial.board().flat().some(p=>p?.type==='p'&&p.square[0]===file)&&!game.board().flat().some(p=>p?.type==='p'&&p.square[0]===file)):[];
    const fileText=opened.length?`، وعمود ${opened.join('، ')} بقى خالي من بيادق الطرفين`:'';
    return `${actor} ${move.san}: ${action} من ${move.from} إلى ${move.to}${move.promotion?` ويترقّى إلى ${names[move.promotion]}`:''}${game.isCheckmate()?' بكش مات':game.isCheck()?' بكش':''}${fileText}`;
  });
  const materialChange=material(game,color)-start;
  if(!verifyCoachClaim(fen,{kind:'material-change',line,color,plies,delta:materialChange}))return null;
  return {events,materialChange,fen:game.fen()};
}

/** Differences between equally long replayed branches, not a causal claim from cp loss. */
export function compareReview(review:Review){
  if(!verifiedReview(review) || review.best.move===review.played)return null;
  const actualEvidence=replayEvidence(review.fen,review.actual),bestEvidence=replayEvidence(review.fen,review.best);
  if(!actualEvidence||!bestEvidence)return null;
  const plies=Math.min(4,bestEvidence.moves.length,actualEvidence.moves.length);
  if(plies<2)return null;
  const actual=branch(review.fen,review.actual,review.color,plies),best=branch(review.fen,review.best,review.color,plies);
  if(!actual||!best)return null;
  const difference=best.materialChange-actual.materialChange;
  const materialText=difference?`بعد نفس عدد النقلات، فرق ميزان المادة بين الفرعين ${Math.abs(difference)} نقطة تقريبًا ${difference>0?'لصالح اختيار المحرك':'لصالح نقلتك'}. المادة وحدها مش تقييم كامل للموقف.`:'ميزان المادة متساوي بين الفرعين في الجزء المعروض؛ ده وحده ما يشرحش فرق التقييم.';
  return {actual,best,plies,text:`نقلتك: ${actual.events.join('؛ ')}. اختيار المحرك: ${best.events.join('؛ ')}. ${materialText} دي أمثلة من البحث الحالي، والردود المعروضة مش بالضرورة إجبارية.`};
}
