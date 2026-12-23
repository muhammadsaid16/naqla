import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import { playUci } from './analysis';
import { tacticalPattern } from './tactical-patterns';
import type { Review } from './types';
import {verifiedReview,verifiedTransition,verifyCoachClaim} from './coach-verification';

const names: Record<PieceSymbol, string> = { k:'الملك', q:'الوزير', r:'الرخ', b:'الفيل', n:'الحصان', p:'البيدق' };
export type PositionFact = { topic:string; text:string; square?:Square; piece?:PieceSymbol };

export function isPassedPawn(game:Chess, square:Square):boolean {
  const pawn=game.get(square);
  return pawn?.type==='p' && !game.board().flat().some(other=>other?.type==='p' && other.color!==pawn.color &&
    Math.abs(other.square.charCodeAt(0)-square.charCodeAt(0))<=1 &&
    (pawn.color==='w'?other.square[1]>square[1]:other.square[1]<square[1]));
}

/** Board facts, not recommended moves or promises of a positional advantage. */
export function positionFacts(game:Chess, phase:'opening'|'middle'|'endgame'):PositionFact[] {
  const color=game.turn(), pieces=game.board().flat().filter(p=>p!==null);
  const own=pieces.filter(p=>p.color===color), enemy=pieces.filter(p=>p.color!==color);
  const pawns=own.filter(p=>p.type==='p'), enemyPawns=enemy.filter(p=>p.type==='p');
  const facts:PositionFact[]=[];
  const runner=enemyPawns.find(p=>isPassedPawn(game,p.square) && Number(p.square[1])===(p.color==='w'?7:2));
  if(runner)facts.push({topic:`enemy-passer:${runner.square}`,text:`بيدق الخصم على ${runner.square} سالك ووصل للصف قبل الأخير. افحص مربع ترقيته ومين يقدر يوقفه؛ وجوده هنا مش إثبات إن الترقية إجبارية.`,square:runner.square,piece:'p'});

  if(phase==='opening'){
    const queen=own.find(p=>p.type==='q'), minors=own.filter(p=>['n','b'].includes(p.type)&&p.square[1]===(color==='w'?'1':'8'));
    if(queen && queen.square!==(color==='w'?'d1':'d8') && minors.length>=2)facts.push({topic:'early-queen',text:`وزيرك خرج إلى ${queen.square} ولسه ${minors.length} من الفيلة والأحصنة في صف البداية: ${minors.map(p=>p.square).join('، ')}. قارن إكمال التطوير بتحريك الوزير تاني؛ خروجه بدري مش غلطة في كل موقف.`,square:queen.square,piece:'q'});
    const history=game.history({verbose:true}).filter(m=>m.color===color), last=history.at(-1);
    if(last && ['n','b','q'].includes(last.piece) && history.at(-2)?.piece===last.piece && history.at(-2)?.to===last.from && minors.length){
      facts.push({topic:`repeat-piece:${last.to}`,text:`حرّكت ${names[last.piece]} أكتر من مرة، وهو دلوقتي على ${last.to}، ولسه قطع ما اتطورتش على ${minors.map(p=>p.square).join('، ')}. شوف لو فيه سبب للحركة المتكررة قبل ما تسيب التطوير.`,square:last.to,piece:last.piece});
    }
    for(const bishop of own.filter(p=>p.type==='b'&&p.square[1]===(color==='w'?'1':'8'))){
      const exits=[-1,1].map(dx=>({file:bishop.square.charCodeAt(0)+dx,rank:Number(bishop.square[1])+(color==='w'?1:-1)}))
        .filter(s=>s.file>=97&&s.file<=104).map(s=>(String.fromCharCode(s.file)+s.rank) as Square);
      if(exits.every(s=>game.get(s)?.type==='p'&&game.get(s)?.color===color))facts.push({topic:`blocked-bishop:${bishop.square}`,text:`الفيل على ${bishop.square} ملوش نقلة قانونية حاليًا؛ بيادقك على ${exits.join('، ')} قافلة أقطاره. قارن فتح طريقه بأمان المركز.`,square:bishop.square,piece:'b'});
    }
  }
  for(const rook of own.filter(p=>p.type==='r')){
    if(Number(rook.square[1])===(color==='w'?7:2))facts.push({topic:`seventh-rank:${rook.square}`,text:`رخك على ${rook.square} في الصف السابع بالنسبة لك. افحص البيادق اللي يهاجمها وطريق رجوعه؛ دخوله لوحده مش ضمان لكسبها.`,square:rook.square,piece:'r'});
    if(!pawns.some(p=>p.square[0]===rook.square[0])){
      const semi=enemyPawns.some(p=>p.square[0]===rook.square[0]);
      facts.push({topic:`rook-file:${rook.square[0]}`,text:`رخك على ${rook.square} في عمود ${semi?'نصف مفتوح: مفيش بيادق ليك عليه، لكن فيه بيدق للخصم':'مفتوح من بيادق الطرفين'}. افحص القطع اللي على الخط ومربعات الدخول قبل التوغل.`,square:rook.square,piece:'r'});
    }
  }
  for(const pawn of pawns){
    if(isPassedPawn(game,pawn.square))facts.push({topic:`passer:${pawn.square[0]}`,text:`بيدقك على ${pawn.square} سالك: مفيش بيدق خصم قدامه في عموده أو العمودين المجاورين. احسب دفعه وحمايته؛ ملك الخصم وقطعه لسه ممكن يوقفوه.`,square:pawn.square,piece:'p'});
  }
  const doubled=pawns.find(p=>pawns.some(q=>q.square!==p.square&&q.square[0]===p.square[0]));
  if(doubled){
    const squares=pawns.filter(p=>p.square[0]===doubled.square[0]).map(p=>p.square).join('، ');
    facts.push({topic:`doubled:${doubled.square[0]}`,text:`عندك بيادق مزدوجة في عمود ${doubled.square[0]}: ${squares}. ما يقدروش يحموا بعض بقطر بيدق؛ قارن حمايتهم بالخطوط اللي اتفتحت لقطعك. وجودهم مش حكم تلقائي إن موقفك أضعف.`,square:doubled.square,piece:'p'});
  }
  const isolated=pawns.find(p=>!pawns.some(q=>Math.abs(q.square.charCodeAt(0)-p.square.charCodeAt(0))===1));
  if(isolated)facts.push({topic:`isolated:${isolated.square[0]}`,text:`بيدقك على ${isolated.square} معزول: مفيش بيادق ليك في العمودين المجاورين تدعمه. شوف أنهي قطعة تقدر تحميه، وإيه النشاط اللي واخده قصاد ده.`,square:isolated.square,piece:'p'});
  const king=own.find(p=>p.type==='k'), opponentKing=enemy.find(p=>p.type==='k');
  if(king && opponentKing && ['b','c','g'].includes(king.square[0]) && ['b','c','g'].includes(opponentKing.square[0]) && king.square[1]===(color==='w'?'1':'8') && opponentKing.square[1]===(color==='w'?'8':'1') && (king.square[0]<'e')!==(opponentKing.square[0]<'e')){
    facts.push({topic:'opposite-kings',text:`الملكين على جناحين مختلفين: ملكك على ${king.square} وملك الخصم على ${opponentKing.square}. راجع أي جناح تفتحه بالبيادق، واحسب سرعة وصول القطع قبل الاندفاع.`,square:king.square,piece:'k'});
  }
  return facts;
}

/** Explain only the move that was played, never the motif of a different best move. */
export function moveFact(before:Chess, after:Chess, move:Move):PositionFact|null {
  if(!verifiedTransition(before,after,move))return null;
  if(move.captured==='r'){
    const color=move.color==='w'?'b':'w';
    const flank=move.to[0]==='h'?'king':'queen';
    if(verifyCoachClaim(before.fen(),{kind:'castling-right-lost',move:move.from+move.to+(move.promotion??''),color,flank}))return {topic:'castling-right',text:`أخذت رخ الخصم على ${move.to}، وسقط حق تبييته في ${flank==='king'?'ناحية الملك':'ناحية الوزير'}. ده فقدان للحق نفسه، مش مجرد إغلاق مؤقت لطريق التبييت.`,square:move.to,piece:move.promotion??move.piece};
  }
  const pattern=tacticalPattern(before,after,move);
  if(pattern){
    const squares=pattern.squares.map(s=>`${names[after.get(s as Square)?.type??move.piece]} على ${s}`).join('، ');
    return {topic:pattern.kind,text:`${pattern.title}: ${squares}. ${pattern.explanation}`,square:move.to,piece:move.piece};
  }
  if(move.isEnPassant()){
    const removed=move.to[0]+move.from[1];
    return {topic:'en-passant',text:`أخذ بالتجاوز: بيدقك اتحرك من ${move.from} إلى ${move.to}، وبيدق الخصم اتشال من ${removed}. الأخذ ده قانوني في الرد المباشر على دفعة البيدق خطوتين.`,square:move.to,piece:'p'};
  }
  if(move.piece==='p' && !move.promotion && isPassedPawn(after,move.to))return {topic:'passed-advance',text:`دفعت بيدقك السالك من ${move.from} إلى ${move.to}. مفيش بيدق خصم قدامه في نفس العمود أو العمودين المجاورين؛ احسب حماية مربع التقدم ورد قطع الخصم.`,square:move.to,piece:'p'};
  if(move.piece==='r' && !after.board().flat().some(p=>p?.type==='p'&&p.square[0]===move.to[0]))return {topic:'open-file',text:`نقلت الرخ إلى ${move.to} في عمود مفتوح من بيادق الطرفين. شوف خطوطه ومربعات دخوله؛ ممكن تكون فيه قطع قافلة الطريق.`,square:move.to,piece:'r'};
  return null;
}

/** A replayable sample continuation is evidence of events, not proof of forced play. */
export function reviewContinuation(review:Review):string|null {
  if(!verifiedReview(review) || review.loss<60 || review.actual.pv.length<2)return null;
  const game=new Chess(review.fen), events:string[]=[];
  try{
    playUci(game,review.played);
    for(const raw of review.actual.pv.slice(1,3)){
      if(game.isGameOver())return null;
      const move=playUci(game,raw), actor=move.color===review.color?'أنت':'الخصم';
      const action=move.captured?`بياخد ${names[move.captured]}${move.isEnPassant()?' بالتجاوز':''}`:`بيحرّك ${names[move.piece]}`;
      const end=game.isCheckmate()?' بكش مات':game.isCheck()?' بكش':game.isDraw()?' والموقف ينتهي بتعادل':'';
      events.push(`${actor} ${move.san}: ${action} من ${move.from} إلى ${move.to}${move.promotion?` ويترقّى إلى ${names[move.promotion]}`:''}${end}`);
    }
  }catch{return null;}
  return `بعد ${review.san}، أحد الاستمرارات في البحث الحالي: ${events.join('؛ ثم ')}. ده خط محسوب، مش معناه إن كل الردود إجبارية أو إننا أثبتنا سبب فرق التقييم بالكامل.`;
}
