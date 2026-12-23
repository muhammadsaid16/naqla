import { captureRisks, positionAdvice } from './position-coach';
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import { brilliantEvidence, playUci } from './analysis';
import {reviewBookMove} from './opening-book';
import {trickyEvidence} from './tricky-move';
import { coachLines, type CoachLineKind } from './coach-lines';
import { moveFact, reviewContinuation } from './coach-context';
import type { Review } from './types';
import {captureSquare,legalCapturesAgainst,verifiedRecapture,verifiedReview,verifyCoachClaim} from './coach-verification';

export type CommentaryFrequency = 'chatty' | 'brief' | 'off';
export type CoachComment = {
  key: string; ply: number; kind: CoachLineKind; text: string; template: string;
  square?: Square; piece?: PieceSymbol; topic?:string;
};
type CommentSpec = { kind: CoachLineKind; vars?: Record<string, string>; square?: Square; piece?: PieceSymbol; topic?:string };
const names: Record<PieceSymbol, string> = { k:'الملك', q:'الوزير', r:'الرخ', b:'الفيل', n:'الحصان', p:'البيدق' };
const values: Record<PieceSymbol, number> = { k:100, q:9, r:5, b:3, n:3, p:1 };
const important = new Set<CoachLineKind>(['uncertain','mistake','blunder','check','threat','castle','promotion','escape-check','save-piece','brilliant','tricky','strategy','win','loss','draw','resign','timeout','undo','welcome','tactic','continuation']);
const hash = (value:string) => { let n=2166136261; for(const char of value)n=Math.imul(n^char.charCodeAt(0),16777619); return n>>>0; };

/** Bound and validate untrusted saved game data. React renders text without HTML. */
export function loadComments(raw:unknown, maxPly:number):CoachComment[] {
  if(!Array.isArray(raw))return [];
  const keys=new Set<string>();
  return raw.slice(-40).filter((c):c is CoachComment=>{
    if(!c||typeof c!=='object'||typeof c.key!=='string'||!c.key||c.key.length>240||keys.has(c.key)||!Number.isInteger(c.ply)||c.ply<0||c.ply>maxPly||typeof c.kind!=='string'||!Object.hasOwn(coachLines,c.kind)||typeof c.text!=='string'||!c.text||c.text.length>700||typeof c.template!=='string'||c.template.length>60)return false;
    if(c.square!==undefined&&(typeof c.square!=='string'||!/^[a-h][1-8]$/.test(c.square))||c.piece!==undefined&&!['p','n','b','r','q','k'].includes(c.piece))return false;
    if(c.topic!==undefined&&(typeof c.topic!=='string'||c.topic.length>80||!c.topic))return false;
    keys.add(c.key);return true;
  });
}

export function addComment(feed:CoachComment[], event:string, ply:number, spec:CommentSpec, frequency:CommentaryFrequency):CoachComment[] {
  if(frequency==='off'||frequency==='brief'&&!important.has(spec.kind))return feed;
  const key=`${event}:${spec.kind}`;if(feed.some(c=>c.key===key))return feed;
  const lines=coachLines[spec.kind],recentTemplates=feed.slice(-30).map(c=>c.template),recent=new Set(recentTemplates);
  const start=hash(event+spec.kind)%lines.length;
  let index=start,found=false;
  for(let offset=0;offset<lines.length;offset++){const candidate=(start+offset)%lines.length;if(!recent.has(`${spec.kind}:${candidate}`)){index=candidate;found=true;break;}}
  if(!found)for(let candidate=0;candidate<lines.length;candidate++)if(recentTemplates.lastIndexOf(`${spec.kind}:${candidate}`)<recentTemplates.lastIndexOf(`${spec.kind}:${index}`))index=candidate;
  const text=lines[index].replace(/\{(\w+)\}/g,(_,token:string)=>spec.vars?.[token]??(token==='advice'?'اختار فكرة واحسب رد الخصم عليها.':''));
  return [...feed,{key,ply,kind:spec.kind,text,template:`${spec.kind}:${index}`,...(spec.square?{square:spec.square,piece:spec.piece}:{}),...(spec.topic?{topic:spec.topic}:{})}].slice(-40);
}

/** Hypothetical next-turn captures; legal generation excludes pinned attackers.
 * Do not use during check: the king response is the only priority then.
 * Clear en passant because changing the side must not invent a right to capture.
 */
export function capturablePieces(game:Chess, color:Color) {
  const captures=new Set(legalCapturesAgainst(game,color).map(captureSquare));
  return game.board().flat().filter(p=>p&&p.color===color&&p.type!=='k'&&captures.has(p.square)).sort((a,b)=>values[b!.type]-values[a!.type]) as {square:Square;type:PieceSymbol;color:Color}[];
}

export function playerComments(review:Review, previousMove:Move|undefined, feed:CoachComment[]):CommentSpec[] {
  let before:Chess,after:Chess,move:Move;
  try{before=new Chess(review.fen);after=new Chess(review.fen);move=playUci(after,review.played);}catch{return [{kind:'uncertain'}];}
  const book=reviewBookMove(review);
  const tricky=trickyEvidence(review);
  const vars={...(book?{advice:book.note}:{}),move:move.san,piece:names[move.promotion??move.piece],captured:move.captured?names[move.captured]:'',square:move.to,from:move.from};
  if(after.isGameOver())return []; // The terminal message is emitted exactly once by the game lifecycle.
  if(!verifiedReview(review)&&!book)return [{kind:'uncertain',vars}];
  const quality:CoachLineKind=brilliantEvidence(review)?'brilliant':book?'book':tricky?'tricky':!review.stable?'uncertain':review.loss<60?(review.best.move===review.played&&review.loss<=15?'best':'good'):review.loss<130?'inaccuracy':review.loss<250?'mistake':'blunder';
  if(tricky)vars.advice='التقييم الأصلي للنقلة محفوظ؛ وجود الفكرة مش معناه إنها أفضل اختيار.';
  const result:CommentSpec[]=[{kind:quality,vars}];
  if(tricky)return result;
  // Never praise a tactical/positional cause on a move the search rejects.
  if(!review.stable||review.loss>=60){
    const continuation=reviewContinuation(review);
    if(continuation)result.push({kind:'continuation',vars:{advice:continuation}});
    return result;
  }
  const warning=feed.slice().reverse().find(c=>c.kind==='threat'&&c.ply===review.ply-1&&c.square===move.from&&c.piece===move.piece);
  let kind:CoachLineKind|undefined;
  if(before.isCheck())kind='escape-check';
  else if(warning&&capturablePieces(before,move.color).some(p=>p.square===move.from)&&!capturablePieces(after,move.color).some(p=>p.square===move.to))kind='save-piece';
  else if(move.promotion)kind='promotion';
  else if(move.isKingsideCastle()||move.isQueensideCastle())kind='castle';
  else {
    const fact=moveFact(before,after,move);
    const tactic=fact&&['fork','pin','skewer','discovered'].includes(fact.topic);
    if(fact&&(tactic||!after.isCheck()&&(!move.captured||['en-passant','castling-right'].includes(fact.topic))))return [...result,{kind:tactic?'tactic':'move-detail',vars:{advice:fact.text},square:fact.square,piece:fact.piece,topic:fact.topic}];
  }
  if(!kind){
    if(after.isCheck())kind='give-check';
    else if(move.captured)kind=verifiedRecapture(before,move,previousMove)?'recapture':'capture';
    else if(['n','b'].includes(move.piece)&&move.from[1]===(move.color==='w'?'1':'8')&&before.moveNumber()<=10)kind='develop';
    else if(move.piece==='p'&&['d4','e4','d5','e5'].includes(move.to)&&before.moveNumber()<=10)kind='center';
  }
  const claim=kind==='capture'||kind==='recapture'?{kind:'capture' as const,move:review.played,piece:move.captured!}:kind==='promotion'?{kind:'promotion' as const,move:review.played,piece:move.promotion!}:kind==='castle'?{kind:'castle' as const,move:review.played}:kind==='give-check'?{kind:'check' as const,move:review.played}:null;
  if(kind&&(!claim||verifyCoachClaim(review.fen,claim)))result.push({kind,vars});
  return result;
}

export function opponentComment(game:Chess,color:Color,feed:CoachComment[]=[]):CommentSpec|null {
  if(game.isGameOver()||game.turn()!==color)return null;
  if(game.isCheck())return {kind:'check',vars:{advice:positionAdvice(game).text}};
  const risk=captureRisks(game,color).find(m=>m.captured!=='p');
  const threatened=risk?{type:risk.captured!,square:risk.to}:undefined;
  if(threatened)return {kind:'threat',vars:{piece:names[threatened.type],square:threatened.square,attacker:names[risk!.piece],from:risk!.from},square:threatened.square,piece:threatened.type};
  const history=game.history({verbose:true}),last=history.at(-1);
  const advice=positionAdvice(game,feed.flatMap(c=>c.topic?[c.topic]:[]).slice(-6));
  if(advice.topic?.startsWith('strategy:'))return {kind:'strategy',vars:{advice:advice.text},square:advice.square,piece:advice.piece,topic:advice.topic};
  if(!last)return {kind:'position',vars:{advice:advice.text},square:advice.square,piece:advice.piece,topic:advice.topic};
  const vars={move:last.san,square:last.to,captured:last.captured?names[last.captured]:''};
  if(last.isKingsideCastle()||last.isQueensideCastle())return {kind:'opponent-castle',vars};
  if(last.captured)return {kind:'opponent-capture',vars};
  // Keep the existing phase kinds for the transcript; supply actual position facts.
  if(history.length%4===0)return {kind:advice.kind==='opening'?'opening':advice.kind==='endgame'?'endgame':'middle',vars:{advice:advice.text},topic:advice.topic};
  return {kind:'position',vars:{advice:advice.text},square:advice.square,piece:advice.piece,topic:advice.topic};
}

export function terminalComment(game:Chess,color:Color,resigned:boolean,timedOut:boolean):CoachLineKind|null {
  if(timedOut)return 'timeout';if(resigned)return 'resign';
  if(game.isCheckmate())return game.turn()===color?'loss':'win';
  return game.isDraw()?'draw':null;
}
