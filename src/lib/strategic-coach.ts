import {Chess,type Move,type PieceSymbol,type Square} from 'chess.js';
import {detectMotif,playUci} from './analysis';
import {legalCapturesAgainst,verifiedReview} from './coach-verification';
import {reliableLine,replayEvidence} from './line-evidence';
import type {EngineLine,Review} from './types';

const names:Record<PieceSymbol,string>={p:'البيدق',n:'الحصان',b:'الفيل',r:'الرخ',q:'الوزير',k:'الملك'};
const center:Square[]=['d4','e4','d5','e5'];
const distance=(s:Square)=>Math.min(...center.map(c=>Math.abs(c.charCodeAt(0)-s.charCodeAt(0))+Math.abs(Number(c[1])-Number(s[1]))));
const kingDistance=(s:Square)=>Math.min(...center.map(c=>Math.max(Math.abs(c.charCodeAt(0)-s.charCodeAt(0)),Math.abs(Number(c[1])-Number(s[1])))));
const pawns=(game:Chess)=>game.board().flat().filter(p=>p?.type==='p');
function quiet(game:Chess){return !game.isGameOver()&&!game.isCheck()&&!legalCapturesAgainst(game,game.turn()).some(m=>m.captured!=='p');}
function diagonal(game:Chess,from:Square):Square[]{
  const result:Square[]=[];
  for(const [dx,dy] of [[1,1],[1,-1],[-1,1],[-1,-1]])for(let step=1;step<8;step++){
    const x=from.charCodeAt(0)+dx*step,y=Number(from[1])+dy*step;if(x<97||x>104||y<1||y>8)break;
    const square=(String.fromCharCode(x)+y)as Square;if(game.get(square))break;result.push(square);
  }
  return result;
}
type Feature={kind:'rook-file'|'piece-activity'|'bishop-release'|'pawn-break'|'king-activity';title:string;fact:string;squares:Square[]};

/** Concrete changes produced by a legal quiet move, not its alleged evaluation cause. */
export function strategicFeature(fen:string,raw:string):Feature|null {
  try{
    const before=new Chess(fen);if(!quiet(before))return null;
    const after=new Chess(fen),move=playUci(after,raw);
    if(move.captured||move.promotion||move.isKingsideCastle()||move.isQueensideCastle()||after.isCheck()||after.isGameOver())return null;
    if(['fork','pin','skewer','discovered'].includes(detectMotif(fen,[raw]).kind))return null;
    const own=pawns(after).filter(p=>p!.color===move.color),enemy=pawns(after).filter(p=>p!.color!==move.color);
    if(move.piece==='r'&&move.from[0]!==move.to[0]&&!own.some(p=>p!.square[0]===move.to[0])){
      const semi=enemy.some(p=>p!.square[0]===move.to[0]);
      return {kind:'rook-file',title:'استغلال عمود للرخ',fact:`الرخ من ${move.from} إلى ${move.to} يدخل عمود ${move.to[0]} ${semi?'نصف مفتوح: خالٍ من بيادقك، وفيه بيدق للخصم':'مفتوح من بيادق الطرفين'}. افحص مربعات الدخول والقطع اللي ممكن تقفل الخط.`,squares:[move.from,move.to]};
    }
    if(move.piece==='p'){
      const contacts=enemy.filter(p=>Math.abs(p!.square.charCodeAt(0)-move.to.charCodeAt(0))===1&&Number(p!.square[1])-Number(move.to[1])===(move.color==='w'?1:-1));
      if('cdef'.includes(move.to[0])&&contacts.length)return {kind:'pawn-break',title:'كسر وسط مرشّح',fact:`دفعة ${move.from} إلى ${move.to} تجعل بيدقك يهاجم بيادق الخصم على ${contacts.map(p=>p!.square).join('، ')}. ده احتكاك في الوسط؛ فتح الخطوط يتوقف على الأخذ والرد، ومش مضمون من الدفعة وحدها.`,squares:[move.from,move.to,...contacts.map(p=>p!.square)]};
      for(const bishop of before.board().flat().filter(p=>p?.color===move.color&&p.type==='b')){
        const old=diagonal(before,bishop!.square),added=diagonal(after,bishop!.square).filter(s=>!old.includes(s));
        if(added.includes(move.from))return {kind:'bishop-release',title:'فتح طريق للفيل',fact:`الدفعة ${move.from} إلى ${move.to} تُخلي مربع ${move.from}، فتفتح مسارًا قطريًا للفيل على ${bishop!.square}. المربعات الخالية الجديدة في أقطاره: ${added.join('، ')}؛ فتح المسار مش إثبات إن كل مربع فيه آمن.`,squares:[bishop!.square,...added]};
      }
    }
    if(['n','b'].includes(move.piece)&&distance(move.to)<distance(move.from)){
      const controlled=center.filter(s=>after.attackers(s,move.color).includes(move.to)&&!before.attackers(s,move.color).includes(move.from));
      if(controlled.length)return {kind:'piece-activity',title:'تنشيط قطعة نحو الوسط',fact:`${names[move.piece]} من ${move.from} إلى ${move.to} يقترب من الوسط، ويضيف تغطية هندسية لمربعات ${controlled.join('، ')}. ده وصف لنشاط القطعة؛ التثبيت ورد الخصم ممكن يقيّدوا استخدام المربعات.`,squares:[move.from,move.to,...controlled]};
    }
    const remaining=before.board().flat().filter(p=>p&&p.type!=='k'&&p.type!=='p');
    if(move.piece==='k'&&remaining.length<=2&&!remaining.some(p=>p!.type==='q'||p!.type==='r')&&kingDistance(move.to)<kingDistance(move.from))return {kind:'king-activity',title:'تنشيط الملك في النهاية',fact:`الملك من ${move.from} إلى ${move.to} يقترب من الوسط بنقلة قانونية في نهاية قليلة القطع. قارن الوصول للبيادق ورد ملك الخصم؛ الاقتراب وحده مش ضمان للفوز.`,squares:[move.from,move.to]};
    return null;
  }catch{return null;}
}

/** A goal to consider in live coaching, with no move or engine verdict revealed. */
export function strategicFocus(game:Chess){
  if(!quiet(game)||game.moveNumber()<=12)return [];
  const color=game.turn(),legal=game.moves({verbose:true}),pieces=game.board().flat().filter(p=>p?.color===color);
  const ideas:{topic:string;text:string;square:Square;piece:PieceSymbol}[]=[];
  for(const piece of pieces.filter(p=>p&&['n','b'].includes(p.type))){
    const moves=legal.filter(m=>m.from===piece!.square);
    if(moves.length<=2&&moves.some(m=>!m.captured&&!m.promotion))ideas.push({topic:`strategy:activity:${piece!.square}`,text:`${names[piece!.type]} على ${piece!.square} عنده ${moves.length} وجهات حركة قانونية حاليًا. قارن تحسين نشاطه بخطة خصمك؛ قلة النقلات وحدها مش حكم إنه أسوأ قطعة. دي فكرة للفحص، مش توصية محرك.`,square:piece!.square,piece:piece!.type});
  }
  for(const rook of pieces.filter(p=>p?.type==='r')){
    const candidate=legal.find(m=>m.from===rook!.square&&!m.captured&&m.from[0]!==m.to[0]&&!pawns(game).some(p=>p!.square[0]===m.to[0]));
    if(candidate)ideas.push({topic:`strategy:file:${candidate.to[0]}`,text:`عمود ${candidate.to[0]} خالٍ من بيادق الطرفين، وفيه انتقال قانوني للرخ على ${rook!.square} إليه. قارن استغلال العمود بتنسيق القطع، واختبر رد الخصم قبل الاختيار. وجود الطريق مش ضمان إن دخوله آمن.`,square:rook!.square,piece:'r'});
  }
  return ideas;
}

/** Use the already verified best PV; no extra search and no forecast of forced play. */
export function lineStrategy(fen:string,line:EngineLine){
  if(!reliableLine(fen,line))return null;
  const evidence=replayEvidence(fen,line)!;if(evidence.moves.length<2)return null;
  const feature=strategicFeature(fen,line.move);if(!feature)return null;
  const sample=evidence.moves.slice(0,3).map((m:Move)=>m.san).join(' → ');
  return {...feature,text:`من بداية الخط المعروض: ${feature.fact} مثال من بحث المحرك: ${sample}. دي خطة مرشحة، والخط مش إثبات إن الردود إجبارية أو إن الفكرة وحدها سبب التقييم.`};
}
export function reviewStrategy(review:Review){return verifiedReview(review)?lineStrategy(review.fen,review.best):null;}
