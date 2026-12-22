import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { positionFacts } from './coach-context';

const names: Record<PieceSymbol, string> = { k:'الملك', q:'الوزير', r:'الرخ', b:'الفيل', n:'الحصان', p:'البيدق' };
const values: Record<PieceSymbol, number> = { k:100, q:9, r:5, b:3, n:3, p:1 };
export type PositionAdvice = { kind:'check'|'threat'|'opening'|'middle'|'endgame'|'finished'; text:string; square?:Square; piece?:PieceSymbol; topic?:string };

/** Legal next-turn captures, not pseudo-legal attacks by pinned pieces. */
export function captureRisks(game:Chess, color:Color) {
  if(game.isGameOver() || game.turn()===color && game.isCheck())return [];
  const fields=game.fen().split(' '); fields[1]=color==='w'?'b':'w'; fields[3]='-';
  const attacker=new Chess(fields.join(' '));
  return attacker.moves({verbose:true}).filter(move=>{
    if(!move.captured || move.captured==='k')return false;
    // A defended equal trade is not an emergency. This is a warning to calculate,
    // not a claim that material is necessarily lost (zwischenzugs can exist).
    return !game.isAttacked(move.to,color) || values[move.piece]<values[move.captured];
  }).sort((a,b)=>values[b.captured!]-values[a.captured!]);
}

export function positionPhase(game:Chess):'opening'|'middle'|'endgame' {
  const pieces=game.board().flat().filter(p=>p&&p.type!=='k'&&p.type!=='p');
  const material=pieces.reduce((sum,p)=>sum+values[p!.type],0);
  if(pieces.length<=4 || !pieces.some(p=>p!.type==='q')&&material<=26)return 'endgame';
  const homeMinors=pieces.filter(p=>p&&['n','b'].includes(p.type)&&p.square[1]===(p.color==='w'?'1':'8')).length;
  return game.moveNumber()<=12 && homeMinors>=2 ? 'opening':'middle';
}

/** First hint: observable facts, no engine answer and no generic tactical alarm. */
function primaryAdvice(game:Chess):PositionAdvice {
  if(game.isGameOver())return {kind:'finished',text:'الموقف انتهى. نقدر نراجع النقلات ونختار موقفًا نتعلّم منه.'};
  const color=game.turn(), legal=game.moves({verbose:true});
  if(game.isCheck()){
    const king=game.board().flat().find(p=>p?.color===color&&p.type==='k')!;
    const checkers=game.attackers(king.square,color==='w'?'b':'w');
    const attackers=checkers.map(square=>`${names[game.get(square)!.type]} على ${square}`).join(' و');
    return {kind:'check',text:`ملكك على ${king.square} في ${checkers.length>1?'كش مزدوج':'كش'} من ${attackers}. ${legal.length===1?'عندك رد قانوني واحد بس':`عندك ${legal.length} رد قانوني`}${checkers.length>1?'؛ لازم تحرّك الملك.':'؛ قارن حركة الملك وأخذ المهاجم وحجب الخط حسب المتاح.'}`};
  }
  const risk=captureRisks(game,color)[0];
  if(risk)return {kind:'threat',text:`${names[risk.captured!]} على ${risk.to} تحت هجوم من ${names[risk.piece]} على ${risk.from}. احسب نتيجة الأخذ؛ ممكن تحمي القطعة أو تحرّكها أو تلاقي رد أقوى. الهجوم وحده مش إثبات إنك خسرتها.`,square:risk.to,piece:risk.captured};
  const promotion=legal.find(m=>m.promotion);
  if(promotion)return {kind:'endgame',text:`بيدقك على ${promotion.from} يقدر يترقّى بنقلة قانونية. قارن قطع الترقية ورد الخصم قبل الاختيار.`,square:promotion.from,piece:'p'};
  const phase=positionPhase(game);
  if(phase==='opening'){
    const own=game.board().flat().filter(p=>p&&p.color===color);
    const minors=own.filter(p=>p&&['n','b'].includes(p.type)&&p.square[1]===(color==='w'?'1':'8'));
    const center=own.filter(p=>p?.type==='p'&&['d4','e4','d5','e5'].includes(p.square));
    const castle=legal.some(m=>m.isKingsideCastle()||m.isQueensideCastle());
    if(castle)return {kind:'opening',text:`التبييت متاح قانونيًا دلوقتي. قارن أمان الملك وتوصيل الرخين مع استكمال تطوير ${minors.length?minors.map(p=>p!.square).join('، '):'باقي قطعك'}.`};
    if(minors.length)return {kind:'opening',text:`إحنا في الافتتاح. ${minors.length} من أحصنتك وفيلتك لسه في صف البداية: ${minors.map(p=>p!.square).join('، ')}. ${center.length?'عندك بيدق في المركز؛ فكّر مين يدعمه ويكمّل التطوير.':'فكّر في التأثير على الوسط وفتح طريق لتطوير قطعك.'}`};
    return {kind:'opening',text:'أحصنتك وفيلتك خرجت من صف البداية. راجع أمان الملك وتنسيق القطع قبل تحريك نفس القطعة مرة تانية.'};
  }
  if(phase==='endgame'){
    const pawns=game.board().flat().filter(p=>p?.color===color&&p.type==='p');
    const passed=pawns.find(p=>!game.board().flat().some(q=>q?.color!==color&&q?.type==='p'&&Math.abs(q.square.charCodeAt(0)-p!.square.charCodeAt(0))<=1&&(color==='w'?q.square[1]>p!.square[1]:q.square[1]<p!.square[1])));
    if(passed)return {kind:'endgame',text:`بيدقك على ${passed.square} سالك: مفيش بيدق خصم قدامه في عموده أو العمودين المجاورين. احسب دفعه وتأمينه بالملك؛ القطع التانية ممكن توقفه.`,square:passed.square,piece:'p'};
    return {kind:'endgame',text:'القطع قليلة دلوقتي. قارن نشاط الملك، وحماية البيادق، ومربعات دخول الرخ لو موجود؛ امنع الخنق قبل ما تستعجل الفوز.'};
  }
  const rooks=game.board().flat().filter(p=>p?.color===color&&p.type==='r');
  const open=rooks.find(r=>!game.board().flat().some(p=>p?.type==='p'&&p.square[0]===r!.square[0]));
  if(open)return {kind:'middle',text:`رخك على ${open.square} موجود في عمود مفتوح من البيادق. شوف مربعات دخوله وتعاون باقي القطع معاه، واحسب رد الخصم.`,square:open.square,piece:'r'};
  return {kind:'middle',text:'ملكك مش في كش، ومفيش أخذ مباشر يستدعي التنبيه بالمعيار الحالي. قارن نشاط قطعك والسيطرة على المركز، وبعدين اختبر فكرتك قدام أقوى رد للخصم.'};
}

/** Rotate verified topics; checks, capture risks and immediate promotions stay first. */
export function positionAdvice(game:Chess, recentTopics:readonly string[]=[]):PositionAdvice {
  const primary=primaryAdvice(game);
  if(['check','threat','finished'].includes(primary.kind) || game.moves({verbose:true}).some(m=>m.promotion))return primary;
  const phase=positionPhase(game), facts=positionFacts(game,phase);
  const base={...primary,topic:`phase:${phase}`};
  const candidates=phase==='opening'?[base,...facts.map(f=>({...f,kind:phase}))]:[...facts.map(f=>({...f,kind:phase})),base];
  // Least recently discussed topic, with board priority breaking ties.
  return candidates.reduce((best,next)=>recentTopics.lastIndexOf(next.topic)<recentTopics.lastIndexOf(best.topic)?next:best);
}

/** Explain the engine's legal first move, without inventing a positional cause. */
export function movePurpose(fen:string,uci:string):string|null {
  const game=new Chess(fen),phase=positionPhase(game);let move;
  try{move=game.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});}catch{return null;}
  if(game.isCheckmate())return 'النقلة بتنهي الموقف بكش مات: مفيش رد قانوني يزيل الكش.';
  if(move.promotion)return `النقلة بترقّي البيدق على ${move.to} إلى ${names[move.promotion]}.`;
  if(move.isKingsideCastle()||move.isQueensideCastle())return 'النقلة تبييت: بتنقل الملك والرخ معًا. راجع أمان الملك بعد الرد المحسوب.';
  if(move.captured)return `النقلة بتاخد ${names[move.captured]} على ${move.to}. نتيجة التبادل تتحدد من الردود التالية.`;
  if(game.isCheck())return `النقلة بتعمل كش بـ${names[move.piece]} على ${move.to}، والخصم لازم يرد عليه.`;
  if(phase==='opening'&&['n','b'].includes(move.piece)&&move.from[1]===(move.color==='w'?'1':'8'))return `النقلة بتطوّر ${names[move.piece]} من ${move.from} إلى ${move.to} بدل بقائه في صف البداية.`;
  if(phase==='opening'&&move.piece==='p'&&['d4','e4','d5','e5'].includes(move.to))return `النقلة بتحط بيدق في الوسط على ${move.to}. شوف بعد كده خطوط الفيلة ودعم المركز.`;
  return null;
}
