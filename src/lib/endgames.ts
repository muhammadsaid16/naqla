import { Chess, type Color } from 'chess.js';
import type { EndgameRun, Progress } from './types';
import { completeDaily } from './learning';
import { localDate } from './progress';

export type EndgameDrill = { id: string; name: string; piece: 'q' | 'r'; color: Color; fen: string; description: string };
export const endgameDrills: EndgameDrill[] = [
  { id:'queen-close', name:'الوزير: اقفل الحصار', piece:'q', color:'w', fen:'7k/8/5K2/3Q4/8/8/8/8 w - - 0 1', description:'حوّل شبكة قريبة إلى مات، مع الانتباه للخنق.' },
  { id:'queen-full', name:'الوزير: من الوسط للمات', piece:'q', color:'w', fen:'6k1/8/8/8/3Q4/2K5/8/8 w - - 0 1', description:'ضيّق مساحة الملك من موقف مفتوح، وقرّب ملكك للمساندة.' },
  { id:'queen-black', name:'الوزير بالأسود', piece:'q', color:'b', fen:'8/8/5k2/3q4/8/8/8/K7 b - - 0 1', description:'طبّق الحصار والمساندة من ناحية الأسود.' },
  { id:'rook-close', name:'الرخ: ابنِ شبكة المات', piece:'r', color:'w', fen:'6k1/8/8/5K2/8/8/1R6/8 w - - 0 1', description:'استخدم الرخ كحاجز وقرّب الملك لحد ما تقدر تعمل مات.' },
  { id:'rook-full', name:'الرخ: من الوسط للمات', piece:'r', color:'w', fen:'6k1/8/8/8/8/2K5/8/R7 w - - 0 1', description:'نهاية كاملة من موقف مفتوح؛ حاصر الملك واحمِ الرخ.' },
  { id:'rook-black', name:'الرخ بالأسود', piece:'r', color:'b', fen:'r7/8/5k2/8/8/8/8/1K6 b - - 0 1', description:'حوّل زيادة الرخ إلى مات مع دفاع فعلي من المحرك.' },
];
export function endgamePosition(run: EndgameRun): Chess {
  const drill=endgameDrills.find(d=>d.id===run.drillId);
  if(!drill)throw new Error('تدريب نهاية غير معروف.');
  const game=new Chess();game.loadPgn(run.pgn);
  const root=game.history({verbose:true})[0]?.before ?? game.fen();
  if(root!==drill.fen || game.history().length>240)throw new Error('الموقف المحفوظ لا يطابق بداية التدريب.');
  return game;
}
export function newEndgameRun(drill: EndgameDrill): EndgameRun { return { id:crypto.randomUUID(),drillId:drill.id,pgn:new Chess(drill.fen).pgn(),assisted:false,finished:false }; }
export function saveEndgameRun(progress: Progress, run: EndgameRun, now=Date.now()): Progress {
  const game=endgamePosition(run);
  const drill=endgameDrills.find(d=>d.id===run.drillId)!;
  const previous=progress.endgameRun;
  if(previous?.id===run.id && previous.finished)return progress;
  const finished=game.isGameOver();
  const assisted=run.assisted || (previous?.id===run.id && previous.assisted);
  game.setHeader('Result',game.isCheckmate()?(game.turn()==='w'?'0-1':'1-0'):game.isDraw()?'1/2-1/2':'*');
  let next: Progress={...progress,endgameRun:{...run,assisted,pgn:game.pgn(),finished},sessions:[...new Set([...progress.sessions,localDate(now)])].slice(-366)};
  if(!finished)return next;
  const won=game.isCheckmate() && game.turn()!==drill.color;
  const count=game.history({verbose:true}).filter(m=>m.color===drill.color).length;
  const old=progress.endgames[drill.id]??{attempts:0,wins:0,cleanWins:0,bestMoves:null,lastAt:0};
  next={...next,endgames:{...next.endgames,[drill.id]:{attempts:old.attempts+1,wins:old.wins+Number(won),cleanWins:old.cleanWins+Number(won&&!assisted),bestMoves:won?Math.min(old.bestMoves??Infinity,count):old.bestMoves,lastAt:now}}};
  return won?completeDaily(next,'endgame',drill.id,now):next;
}
export function endgameAdvice(game: Chess, side: Color): string {
  if(game.isCheckmate())return game.turn()!==side?'كش مات. الملك محاصر ومفيش رد قانوني.':'ملكك اتعمل له مات. راجع خط اللعب.';
  if(game.isStalemate())return 'تعادل بالخنق: الملك مش في كش ومفيش نقلة قانونية. سيب للملك مساحة لحد ما شبكة المات تبقى جاهزة.';
  if(game.isInsufficientMaterial())return 'اتاخدت قطعة المات وبقيت مادة غير كافية للفوز. جرّب تاني واحمِ قطعتك من الملك.';
  if(game.isDraw())return 'انتهى التدريب بالتعادل. راجع تكرار النقلات وقاعدة الخمسين نقلة، وحاول تحرز تقدمًا في الحصار.';
  const pieces=game.board().flat().filter(p=>p!==null);
  const ownKing=pieces.find(p=>p.color===side&&p.type==='k')!;
  const otherKing=pieces.find(p=>p.color!==side&&p.type==='k')!;
  const heavy=pieces.find(p=>p.color===side&&(p.type==='q'||p.type==='r'));
  if(!heavy)return 'قطعة المات مش موجودة. تقدر تراجع النقلات أو تبدأ من جديد.';
  const distance=(a:string,b:string)=>Math.max(Math.abs(a.charCodeAt(0)-b.charCodeAt(0)),Math.abs(Number(a[1])-Number(b[1])));
  if(distance(heavy.square,otherKing.square)===1&&!game.isAttacked(heavy.square,side))return 'قطعتك جنب ملك الخصم ومن غير حماية مباشرة من ملكك. افحص هل يقدر ياخدها قبل ما تكمل.';
  if(distance(ownKing.square,otherKing.square)>3)return 'ملكك لسه بعيد. استخدم القطعة كحاجز وقرّب الملك بأمان عشان يساند الحصار.';
  return heavy.type==='r'?'الملكان قريبان. استخدم الرخ لقطع صف أو عمود، وراجع مربعات هروب الملك قبل الكش.':'ضيّق مساحة ملك الخصم، وراجع الفرق بين الكش مات والخنق قبل كل نقلة.';
}
