import {Chess, type Color, type PieceSymbol, type Square, type Move} from 'chess.js';
import {playUci} from './analysis';
import type {Review} from './types';

export type BoardSettings = {appearanceVersion:2;theme:'blue'|'green'|'wood'|'slate';pieces:'classic'|'minimal';motion:'normal'|'fast'|'off';sound:boolean;coordinates:boolean;legalMoves:boolean;premoves:boolean};
export const BOARD_SETTINGS_KEY='naqlah:board:v1';
export const defaultBoardSettings:BoardSettings={appearanceVersion:2,theme:'green',pieces:'classic',motion:'normal',sound:false,coordinates:true,legalMoves:true,premoves:false};
export function readBoardSettings():BoardSettings {
  try { const s=JSON.parse(localStorage.getItem(BOARD_SETTINGS_KEY)??'null');if(!s)return defaultBoardSettings;
    return {appearanceVersion:2,theme:s.appearanceVersion!==2&&s.theme==='blue'?'green':['blue','green','wood','slate'].includes(s.theme)?s.theme:defaultBoardSettings.theme,pieces:s.pieces==='minimal'?'minimal':'classic',motion:['normal','fast','off'].includes(s.motion)?s.motion:'normal',...Object.fromEntries(['sound','coordinates','legalMoves','premoves'].map(k=>[k,typeof s[k]==='boolean'?s[k]:defaultBoardSettings[k as keyof BoardSettings]]))} as BoardSettings;
  }catch{return defaultBoardSettings;}
}
export const pieceName:Record<PieceSymbol,string>={p:'بيدق',n:'حصان',b:'فيل',r:'رخ',q:'وزير',k:'ملك'};
export function pieceSource(color:Color,type:PieceSymbol,set:BoardSettings['pieces']){return `/pieces/${set==='minimal'?'minimal/':''}${color}${type.toUpperCase()}.svg`;}
/** Accept the king's destination or its rook as castling input; legality stays with chess.js. */
export function resolveBoardMove(game:Chess,from:Square,to:Square):Move|undefined {
  const moves=game.moves({square:from,verbose:true});
  const direct=moves.find(move=>move.to===to);if(direct)return direct;
  const rook=game.get(to);if(rook?.type!=='r'||rook.color!==game.turn())return;
  return moves.find(move=>(move.isKingsideCastle()&&to===`h${from[1]}`)||(move.isQueensideCastle()&&to===`a${from[1]}`));
}
export function legalTransition(before:string,after:string):Move|undefined {
  if(before===after)return;
  try{return new Chess(before).moves({verbose:true}).find(m=>m.after===after);}catch{return;}
}
/** Keep a move mark through one opponent reply, only while the reviewed piece still occupies its destination. */
export function reviewSquare(review:Pick<Review,'fen'|'played'>,fen:string):Square|null {
  try {
    const game=new Chess(review.fen),move=playUci(game,review.played),after=game.fen();
    if(after!==fen&&!legalTransition(after,fen))return null;
    const piece=new Chess(fen).get(move.to);
    return piece?.color===move.color&&piece.type===(move.promotion??move.piece)?move.to:null;
  }catch{return null;}
}
export function materialFromPgn(pgn:string,fen?:string){
  const game=new Chess();try{game.loadPgn(pgn);}catch{return {w:[],b:[],balance:0} as {w:PieceSymbol[];b:PieceSymbol[];balance:number};}
  const history=game.history({verbose:true});let limit=history.length;
  if(fen&&fen!==game.fen()){const i=history.findIndex(m=>m.after===fen);limit=i>=0?i+1:0;}
  const result:{w:PieceSymbol[];b:PieceSymbol[];balance:number}={w:[],b:[],balance:0};
  for(const m of history.slice(0,limit))if(m.captured)result[m.color].push(m.captured);
  // Current material includes promoted pieces. Missing pieces alone cannot distinguish promotion from capture.
  const position=new Chess(fen??game.fen()),values={p:1,n:3,b:3,r:5,q:9,k:0};
  for(const p of position.board().flat())if(p)result.balance+=(p.color==='w'?1:-1)*values[p.type];
  for(const side of ['w','b'] as Color[])result[side].sort((a,b)=>values[b]-values[a]);
  return result;
}

/** Premove geometry, deliberately independent of check or engine advice. Revalidate against the real next position. */
export function premoveTargets(fen:string,from:Square,color:Color):Square[]{
  const game=new Chess(fen),piece=game.get(from);if(piece?.color!==color)return [];
  const x=from.charCodeAt(0)-97,y=Number(from[1])-1,result:Square[]=[];
  const add=(dx:number,dy:number)=>{const a=x+dx,b=y+dy;if(a<0||a>7||b<0||b>7)return false;const to=(String.fromCharCode(97+a)+(b+1))as Square;const target=game.get(to);if(target?.color!==color)result.push(to);return !target;};
  if(piece.type==='p'){const step=color==='w'?1:-1;if(add(0,step)&&y===(color==='w'?1:6))add(0,step*2);add(-1,step);add(1,step);return result.filter(to=>to[0]!==from[0]||!game.get(to));}
  if(piece.type==='n'){for(const [dx,dy]of [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]])add(dx,dy);return result;}
  const directions=piece.type==='b'?[[1,1],[1,-1],[-1,1],[-1,-1]]:piece.type==='r'?[[1,0],[-1,0],[0,1],[0,-1]]:[[1,1],[1,-1],[-1,1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]];
  for(const [dx,dy]of directions)for(let d=1;d<=(piece.type==='k'?1:7);d++)if(!add(dx*d,dy*d))break;
  if(piece.type==='k'&&from===(color==='w'?'e1':'e8')){
    const rank=from[1],rights=fen.split(' ')[2];
    for(const [right,files,dest,rook]of [[color==='w'?'K':'k','fg','g','h'],[color==='w'?'Q':'q','bcd','c','a']])if(rights.includes(right)&&[...files].every(f=>!game.get((f+rank)as Square))&&game.get((rook+rank)as Square)?.type==='r')result.push((dest+rank)as Square);
  }
  return result;
}

export type BoardArrow={from:Square;to:Square;color?:'green'|'red'|'blue'|'orange'};
export type BoardDiagram={fen:string;arrows:BoardArrow[];squares:Square[];label:string};
/** Draw only a legal move and attacks verifiable in its resulting position. */
export function moveDiagram(fen:string,move:string):BoardDiagram|null {
  try {const game=new Chess(fen),m=playUci(game,move);
    const targets=game.board().flat().filter(p=>p&&p.color!==m.color&&['k','q','r','b','n'].includes(p.type)&&game.attackers(p.square,m.color).includes(m.to));
    if(m.piece==='n'&&targets.length>=2)return {fen:game.fen(),arrows:targets.map(p=>({from:m.to,to:p!.square,color:'orange'})),squares:[m.to,...targets.map(p=>p!.square)],label:'الخطوط بتوضح هجوم الحصان على أكتر من قطعة.'};
    return {fen,arrows:[{from:m.from,to:m.to,color:'green'}],squares:[m.to],label:`مسار ${pieceName[m.piece]} من ${m.from} إلى ${m.to}. جرّب الردود بعد النقلة.`};
  }catch{return null;}
}
export function threatDiagram(fen:string,target:Square):BoardDiagram|null {
  try{const game=new Chess(fen),piece=game.get(target);if(!piece)return null;const fields=fen.split(' ');fields[1]=piece.color==='w'?'b':'w';fields[3]='-';const enemy=new Chess(fields.join(' '));
    const captures=enemy.moves({verbose:true}).filter(m=>m.to===target&&m.captured);
    return captures.length?{fen,arrows:captures.map(m=>({from:m.from,to:target,color:'red'})),squares:[target],label:`الأسهم بتوضح القطع اللي تقدر تاخد ${pieceName[piece.type]} على ${target}.`}:null;
  }catch{return null;}
}
