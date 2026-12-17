import {describe,it,expect} from 'vitest';
import {Chess} from 'chess.js';
import {legalTransition,materialFromPgn,moveDiagram,premoveTargets,threatDiagram} from '../src/lib/board-tools';
const from=(fen:string,san:string)=>{const g=new Chess(fen),m=g.move(san);return {g,m};};
describe('board evidence and move boundaries',()=>{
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
