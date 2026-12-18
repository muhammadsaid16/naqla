import {describe,it,expect} from 'vitest';
import {Chess} from 'chess.js';
import {legalTransition,materialFromPgn,moveDiagram,premoveTargets,resolveBoardMove,reviewSquare,threatDiagram} from '../src/lib/board-tools';
const from=(fen:string,san:string)=>{const g=new Chess(fen),m=g.move(san);return {g,m};};
describe('board evidence and move boundaries',()=>{
 it('normalizes king-to-rook input for legal castling on both sides and colors',()=>{
  for(const color of ['w','b'])for(const side of ['king','queen']){
   const game=new Chess(`r3k2r/8/8/8/8/8/8/R3K2R ${color} KQkq - 0 1`),rank=color==='w'?'1':'8';
   const from=`e${rank}` as const,rook=`${side==='king'?'h':'a'}${rank}` as const,target=`${side==='king'?'g':'c'}${rank}` as const;
   expect(resolveBoardMove(game,from,rook)?.to).toBe(target);expect(resolveBoardMove(game,from,target)?.san).toBe(side==='king'?'O-O':'O-O-O');
  }
 });
 it('rejects rook-target castling without rights, through pieces, in check or through attacked squares',()=>{
  for(const fen of ['r3k2r/8/8/8/8/8/8/R3K2R w - - 0 1','4k3/8/8/8/8/8/8/4KB1R w K - 0 1','k3r3/8/8/8/8/8/8/4K2R w K - 0 1','k4r2/8/8/8/8/8/8/4K2R w K - 0 1','k5r1/8/8/8/8/8/8/4K2R w K - 0 1'])expect(resolveBoardMove(new Chess(fen),'e1','h1')).toBeUndefined();
  expect(resolveBoardMove(new Chess(),'e2','e4')?.san).toBe('e4');
  expect(resolveBoardMove(new Chess('4k3/8/8/8/8/8/8/4K2r w - - 0 1'),'e1','h1')).toBeUndefined();
 });
 it('recognizes complete legal transitions including castling, en passant and underpromotion',()=>{
  for(const [fen,san] of [['r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1','O-O'],['4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1','exd6'],['4k3/P7/8/8/8/8/8/4K3 w - - 0 1','a8=N']]){const {g,m}=from(fen,san);expect(legalTransition(fen,g.fen())?.san).toBe(m.san);}
  const a=new Chess(),before=a.fen();a.move('e4');a.move('e5');expect(legalTransition(before,a.fen())).toBeUndefined();
 });
 it('counts captures from move history and material from actual position, including promotion',()=>{
  const g=new Chess();for(const m of ['e4','d5','exd5','Qxd5'])g.move(m);const result=materialFromPgn(g.pgn());expect(result.w).toEqual(['p']);expect(result.b).toEqual(['p']);expect(result.balance).toBe(0);
  const ep=new Chess('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');ep.move('exd6');expect(materialFromPgn(ep.pgn()).w).toEqual(['p']);
  const prom=new Chess('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');prom.move('a8=N');expect(materialFromPgn(prom.pgn())).toEqual({w:[],b:[],balance:3});
  expect(materialFromPgn(g.pgn(),new Chess().fen()).w).toEqual([]);
 });
 it('premove geometry allows future pawn captures but blocks own pieces and sliding through pieces',()=>{
  const g=new Chess();expect(premoveTargets(g.fen(),'g1','w')).toEqual(expect.arrayContaining(['f3','h3']));expect(premoveTargets(g.fen(),'g1','b')).toEqual([]);expect(premoveTargets(g.fen(),'a1','w')).toEqual([]);
  expect(premoveTargets(g.fen(),'e2','w').sort()).toEqual(['d3','e3','e4','f3']);
  const castle='r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1';expect(premoveTargets(castle,'e1','w')).toEqual(expect.arrayContaining(['c1','g1']));
 });
 it('shows knight fork targets only after the legal move, with verifiable attack arrows',()=>{
  const fen='4k3/8/8/8/8/5N2/8/4K3 w - - 0 1';expect(moveDiagram(fen,'f3g5')).toMatchObject({fen,arrows:[{from:'f3',to:'g5',color:'green'}]});
  const fork='2r1k3/8/8/5N2/8/8/8/4K3 w - - 0 1',d=moveDiagram(fork,'f5d6');expect(d?.fen).not.toBe(fork);expect(d?.arrows).toEqual(expect.arrayContaining([{from:'d6',to:'c8',color:'orange'},{from:'d6',to:'e8',color:'orange'}]));
  const after=new Chess(d!.fen);for(const arrow of d!.arrows)expect(after.attackers(arrow.to,'w')).toContain(arrow.from);expect(moveDiagram(fork,'f5e8')).toBeNull();
 });
 it('draws legal capture threats and rejects pinned attackers',()=>{
  expect(threatDiagram('4k3/8/5p2/3p4/2N5/8/8/4K3 w - - 0 12','c4')?.arrows).toContainEqual({from:'d5',to:'c4',color:'red'});
  expect(threatDiagram('4k3/4n3/8/5N2/8/8/8/K3R3 w - - 0 1','f5')).toBeNull();
 });
});

describe('grade marks follow the reviewed piece',()=>{
 it('keeps the mark for the move and its opponent reply, but rejects earlier and later positions',()=>{
  const game=new Chess(),before=game.fen();game.move('e4');const review={fen:before,played:'e2e4'};
  expect(reviewSquare(review,before)).toBeNull();expect(reviewSquare(review,game.fen())).toBe('e4');
  game.move('e5');expect(reviewSquare(review,game.fen())).toBe('e4');game.move('Nf3');expect(reviewSquare(review,game.fen())).toBeNull();
 });
 it('removes a mark when the opponent captures that piece, even if its square remains occupied',()=>{
  const game=new Chess('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1'),review={fen:game.fen(),played:'e2e4'};game.move('e4');game.move('dxe3');
  expect(reviewSquare(review,game.fen())).toBeNull();
  const capture=new Chess();capture.move('e4');capture.move('d5');const taken={fen:capture.fen(),played:'e4d5'};capture.move('exd5');capture.move('Qxd5');expect(reviewSquare(taken,capture.fen())).toBeNull();
 });
 it('marks the king after castling and the promoted piece after promotion, and ignores malformed reviews',()=>{
  for(const [fen,played,to]of [['r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1','e1g1','g1'],['4k3/P7/8/8/8/8/8/4K3 w - - 0 1','a7a8n','a8']]){
   const game=new Chess(fen);game.move({from:played.slice(0,2),to:played.slice(2,4),...(played[4]?{promotion:played[4]}:{})});expect(reviewSquare({fen,played},game.fen())).toBe(to);
  }
  expect(reviewSquare({fen:'bad',played:'e2e4'},new Chess().fen())).toBeNull();
 });
});
