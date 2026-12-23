import { describe,it,expect } from 'vitest';
import { Chess } from 'chess.js';
import { addComment,capturablePieces,loadComments,opponentComment,playerComments,terminalComment,type CoachComment } from '../src/lib/coach-commentary';
import { coachLines } from '../src/lib/coach-lines';
import { classifyLoss,detectMotif,playUci,uci } from '../src/lib/analysis';
import type {Review} from '../src/lib/types';

function review(fen:string,played:string,changes:Partial<Review>={}):Review {
 const game=new Chess(fen),m=playUci(game,played),line={move:played,pv:[played],score:{kind:'cp' as const,value:0},nodes:60000,depth:16};
 const loss=changes.loss??0,other=new Chess(fen).moves({verbose:true}).find(m=>uci(m)!==played),best=loss&&other?{...line,move:uci(other),pv:[uci(other)]}:line;
 return {id:'test',fen,played,san:m.san,color:m.color,ply:(Number(fen.split(' ')[5])-1)*2+(m.color==='w'?1:2),best,actual:{...line,score:{kind:'cp',value:-loss}},loss,grade:classifyLoss(loss),stable:true,motif:detectMotif(fen,[played]),createdAt:0,...changes};
}
const warningFen='4k3/8/5p2/3p4/2N5/8/8/4K3 w - - 0 12';

describe('original contextual coach commentary',()=>{
 it('has a broad original bank and fills every dynamic token',()=>{
  expect(Object.values(coachLines).flat().length).toBeGreaterThanOrEqual(150);
  for(const [kind,lines] of Object.entries(coachLines)){
   expect(new Set(lines).size).toBe(lines.length);expect(lines.length).toBeGreaterThanOrEqual(4);
   const c=addComment([],'game',0,{kind:kind as keyof typeof coachLines,vars:{move:'Nf3',piece:'الحصان',captured:'الفيل',square:'f3',from:'g1',attacker:'الفيل',advice:'تفصيلة متحققة على الرقعة.'}},'chatty')[0];
   expect(c.text).not.toMatch(/\{\w+\}/);expect(c.text.length).toBeLessThan(700);
  }
 });
 it('does not repeat a template until its category variants have been used',()=>{
  let feed:CoachComment[]=[];
  for(let i=0;i<coachLines.best.length;i++)feed=addComment(feed,`game-${i}`,i,{kind:'best',vars:{move:'e4'}},'chatty');
  expect(new Set(feed.map(c=>c.template)).size).toBe(coachLines.best.length);
  expect(addComment(feed,'game-0',0,{kind:'best'},'chatty')).toBe(feed);
  for(let i=6;i<100;i++){const previous=feed.at(-1)!.template;feed=addComment(feed,`game-${i}`,i,{kind:'best',vars:{move:'e4'}},'chatty');expect(feed.at(-1)!.template).not.toBe(previous);}
 });
 it('caps restored history, rejects malformed fields and removes future/duplicate entries',()=>{
  let feed:CoachComment[]=[];for(let i=0;i<70;i++)feed=addComment(feed,`g-${i}`,i,{kind:'middle'},'chatty');
  expect(feed).toHaveLength(40);expect(loadComments([...feed,{...feed.at(-1),kind:'__proto__'}],69)).toHaveLength(39);
  expect(loadComments([feed[0],feed[0],{...feed[1],text:8},{...feed[1],ply:200},{...feed[1],square:'z9'}],69)).toHaveLength(1);
  expect(loadComments(null,5)).toEqual([]);
 });
 it('honours off and brief while retaining important safety comments',()=>{
  expect(addComment([],'g',0,{kind:'welcome'},'off')).toEqual([]);
  expect(addComment([],'g',2,{kind:'good'},'brief')).toEqual([]);
  expect(addComment([],'g',2,{kind:'check'},'brief')).toHaveLength(1);
 });
 it('uses legal captures, excluding a pinned knight and restoring the threat when unpinned',()=>{
  const pinned=new Chess('4k3/4n3/2R5/8/8/8/8/K3R3 w - - 0 1');
  expect(pinned.isAttacked('c6','b')).toBe(true);
  expect(capturablePieces(pinned,'w').some(p=>p.square==='c6')).toBe(false);
  const free=new Chess('4k3/4n3/2R5/8/8/8/8/K6R w - - 0 1');
  expect(capturablePieces(free,'w').some(p=>p.square==='c6')).toBe(true);
 });
 it('warns about a real attacked piece, with its correct square, but prioritizes check',()=>{
  expect(opponentComment(new Chess(warningFen),'w')).toMatchObject({kind:'threat',square:'c4',piece:'n',vars:{square:'c4',piece:'الحصان'}});
  const checked=new Chess('4r1k1/8/5p2/3p4/2N5/8/8/4K3 w - - 0 12');
  expect(opponentComment(checked,'w')).toMatchObject({kind:'check',vars:{advice:expect.stringContaining('الرخ على e8')}});
 });
 it('praises a piece escape only after an actual warning and when no legal capture remains',()=>{
  const feed=addComment([],'opponent',22,{kind:'threat',square:'c4',piece:'n'},'chatty');
  expect(playerComments(review(warningFen,'c4b6'),undefined,feed).map(c=>c.kind)).toEqual(['best','save-piece']);
  expect(playerComments(review(warningFen,'c4e5'),undefined,feed).map(c=>c.kind)).not.toContain('save-piece');
  expect(playerComments(review(warningFen,'c4b6'),undefined,[]).map(c=>c.kind)).not.toContain('save-piece');
 });
 it('does not confuse giving check with saving an attacked piece that can still be captured',()=>{
  const fen='8/4k3/8/7b/8/8/4R3/4K3 w - - 0 12';
  const feed=addComment([],'opponent',22,{kind:'threat',square:'e2',piece:'r'},'chatty');
  const r=review(fen,'e2e6');
  const after=new Chess(fen);playUci(after,'e2e6');expect(after.isCheck()).toBe(true);
  expect(capturablePieces(after,'w').some(p=>p.square==='e6')).toBe(true);
  expect(playerComments(r,undefined,feed).map(c=>c.kind)).toEqual(['best','give-check']);
 });
 it('does not praise development or captures on bad or unstable decisions',()=>{
  const initial=new Chess().fen();
  expect(playerComments(review(initial,'g1f3',{loss:300,grade:'blunder'}),undefined,[]).map(c=>c.kind)).toEqual(['blunder']);
  expect(playerComments(review(initial,'g1f3',{stable:false}),undefined,[]).map(c=>c.kind)).toEqual(['uncertain']);
  expect(playerComments(review(initial,'g1f3'),undefined,[]).map(c=>c.kind)).toEqual(['best','develop']);
 });
 it('calls a close alternative good without claiming it was the best move',()=>{
  const r=review(new Chess().fen(),'a2a3',{loss:30});r.best={...r.best,move:'d2d4',pv:['d2d4']};
  expect(playerComments(r,undefined,[])[0].kind).toBe('good');
 });
 it('explains a known opening move as Book while keeping engine mistakes visible',()=>{
  const initial=new Chess().fen();expect(playerComments(review(initial,'e2e4'),undefined,[])[0]).toMatchObject({kind:'book',vars:{advice:expect.any(String)}});
  expect(playerComments(review(initial,'e2e4',{loss:300,grade:'blunder'}),undefined,[])[0].kind).toBe('blunder');
 });
 it('uses the actual move number for a custom starting position instead of treating it as a new opening',()=>{
  const game=new Chess(new Chess().fen().replace(' 0 1',' 0 40'));for(const san of ['e4','e5','Nf3','Nc6'])game.move(san);
  expect(opponentComment(game,'w')?.kind).toBe('strategy');
 });
 it('recognizes actual castling, recaptures and promotion',()=>{
  expect(playerComments(review('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1','e1g1'),undefined,[]).map(c=>c.kind)).toContain('castle');
  const game=new Chess();for(const san of ['e4','d5','exd5'])game.move(san);
  expect(playerComments(review(game.fen(),'d8d5'),game.history({verbose:true}).at(-1),[]).map(c=>c.kind)).toContain('recapture');
  expect(playerComments(review('7k/P7/8/8/8/8/8/4K3 w - - 0 1','a7a8q'),undefined,[]).map(c=>c.kind)).toContain('promotion');
 });
 it('emits terminal outcomes instead of ordinary feedback on mate and draw',()=>{
  const mate=new Chess();for(const san of ['f3','e5','g4','Qh4#'])mate.move(san);
  expect(terminalComment(mate,'w',false,false)).toBe('loss');expect(terminalComment(mate,'b',false,false)).toBe('win');
  const before=new Chess();for(const san of ['f3','e5','g4'])before.move(san);
  expect(playerComments(review(before.fen(),'d8h4'),undefined,[])).toEqual([]);
  expect(terminalComment(new Chess('7k/8/5KQ1/8/8/8/8/8 b - - 0 1'),'w',false,false)).toBe('draw');
  expect(terminalComment(new Chess(),'w',true,false)).toBe('resign');expect(terminalComment(new Chess(),'w',false,true)).toBe('timeout');
 });
});
