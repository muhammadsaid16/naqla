import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { isPassedPawn, moveFact, positionFacts, reviewContinuation } from '../src/lib/coach-context';
import { addComment, loadComments, opponentComment, playerComments, type CoachComment } from '../src/lib/coach-commentary';
import { classifyLoss,detectMotif, playUci,uci } from '../src/lib/analysis';
import { positionAdvice } from '../src/lib/position-coach';
import type { Review } from '../src/lib/types';

function review(fen:string, played:string, pv=[played], changes:Partial<Review>={}):Review {
  const game=new Chess(fen), move=playUci(game,played);
  const line={move:played,pv,score:{kind:'cp' as const,value:0},nodes:240000,depth:18};
  const loss=changes.loss??0,other=new Chess(fen).moves({verbose:true}).find(m=>uci(m)!==played),best=loss&&other?{...line,move:uci(other),pv:[uci(other)]}:line;
  return {id:'context',fen,played,san:move.san,color:move.color,ply:1,best,actual:{...line,score:{kind:'cp',value:-loss}},loss,grade:classifyLoss(loss),stable:true,motif:detectMotif(fen,[played]),createdAt:0,...changes};
}

describe('specific, verifiable coach observations',()=>{
  it.each([
    ['2r1k3/8/8/5N2/8/8/8/4K3 w - - 0 1','f5d6','fork',['d6','c8','e8']],
    ['7k/8/8/3q1r2/8/3BP3/8/K7 w - - 0 1','e3e4','fork',['e4','d5','f5']],
    ['4k3/3n4/8/1B6/8/8/8/K7 w - - 0 1','b5c6','pin',['c6','d7','e8']],
    ['8/5q2/4k3/1B6/8/8/8/K7 w - - 0 1','b5c4','skewer',['c4','e6','f7']],
    ['4q2k/8/8/8/8/8/4B3/K3R3 w - - 0 1','e2d3','discovered',['e1','e8']],
  ])('names the actual %s / %s pattern and its squares', (fen,uci,topic,squares)=>{
    const comments=playerComments(review(fen,uci),undefined,[]);
    expect(comments.at(-1)).toMatchObject({kind:'tactic',topic});
    for(const square of squares)expect(comments.at(-1)!.vars!.advice).toContain(square);
    expect(comments.at(-1)!.vars!.advice).not.toMatch(/كسبت|مكسب مضمون/);
  });

  it('does not borrow a tactic from the best alternative or praise a rejected move',()=>{
    const fen='2r1k3/8/8/5N2/8/8/8/4K3 w - - 0 1';
    const r=review(fen,'f5h4');r.motif=detectMotif(fen,['f5d6']);
    expect(r.motif.kind).toBe('fork');
    expect(playerComments(r,undefined,[]).some(c=>c.kind==='tactic')).toBe(false);
    for(const changes of [{loss:300,grade:'blunder' as const},{stable:false}]){
      expect(playerComments(review(fen,'f5d6',undefined,changes),undefined,[]).some(c=>c.kind==='tactic')).toBe(false);
    }
  });

  it('explains en passant using the square where the captured pawn actually stood',()=>{
    const game=new Chess();for(const san of ['e4','a6','e5','d5'])game.move(san);
    const c=playerComments(review(game.fen(),'e5d6'),undefined,[]).at(-1)!;
    expect(c).toMatchObject({kind:'move-detail',topic:'en-passant'});
    expect(c.vars!.advice).toContain('اتشال من d5');expect(c.vars!.advice).toContain('إلى d6');
  });

  it('describes an open rook file without saying every square on it is empty',()=>{
    const r=review('6k1/7p/8/8/8/8/7P/R5K1 w - - 0 20','a1a4');
    const c=playerComments(r,undefined,[]).at(-1)!;
    expect(c).toMatchObject({topic:'open-file'});expect(c.vars!.advice).toContain('a4');
    const closed=new Chess('6k1/7p/8/p7/8/8/7P/R5K1 w - - 0 20'),before=new Chess(closed.fen()),move=closed.move('Ra4');
    expect(moveFact(before,closed,move)?.topic).not.toBe('open-file');
  });

  it.each([
    ['7k/7p/8/3P4/8/8/P7/K7 w - - 0 30','d5','d5d6'],
    ['7k/7p/8/8/3p4/8/P7/K7 b - - 0 30','d4','d4d3'],
  ])('identifies passed advances for both colors (%s)',(fen,square,uci)=>{
    const game=new Chess(fen);expect(isPassedPawn(game,square as 'd5'|'d4')).toBe(true);
    expect(playerComments(review(fen,uci),undefined,[]).at(-1)).toMatchObject({topic:'passed-advance'});
    const blocked=new Chess(fen);blocked.put({type:'p',color:game.turn()==='w'?'b':'w'},game.turn()==='w'?'c7':'c2');
    expect(isPassedPawn(blocked,square as 'd5'|'d4')).toBe(false);
  });

  it('distinguishes semi-open files, doubled pawns, isolated pawns and advanced enemy passers',()=>{
    const semi=positionFacts(new Chess('6k1/p6p/8/8/8/8/7P/R5K1 w - - 0 20'),'middle');
    expect(semi.find(f=>f.topic==='rook-file:a')?.text).toContain('نصف مفتوح');
    const pawns=positionFacts(new Chess('6k1/7p/8/8/2P5/2P5/7P/6K1 w - - 0 30'),'endgame');
    expect(pawns.find(f=>f.topic==='doubled:c')?.text).toContain('c4');
    expect(pawns.find(f=>f.topic==='doubled:c')?.text).toContain('c3');
    expect(pawns.find(f=>f.topic==='isolated:c')?.text).toContain('معزول');
    const danger=positionAdvice(new Chess('6k1/7p/8/8/8/8/p6P/6K1 w - - 0 30'));
    expect(danger.topic).toBe('enemy-passer:a2');
    expect(danger.text).toContain('قبل الأخير');
  });

  it('observes early queen moves, repeated pieces, blocked bishops and kings on opposite wings',()=>{
    const queen=new Chess();for(const san of ['e4','e5','Qh5','Nc6'])queen.move(san);
    expect(positionFacts(queen,'opening').find(f=>f.topic==='early-queen')?.text).toContain('h5');
    const knight=new Chess();for(const san of ['Nf3','d5','Ng1','e5'])knight.move(san);
    expect(positionFacts(knight,'opening').find(f=>f.topic==='repeat-piece:g1')).toBeDefined();
    expect(positionFacts(new Chess(),'opening').filter(f=>f.topic.startsWith('blocked-bishop:'))).toHaveLength(2);
    const pinned=new Chess('4k3/8/8/8/8/8/8/r4BK1 w - - 0 1');
    expect(pinned.moves({square:'f1'})).toEqual([]);
    expect(positionFacts(pinned,'opening').some(f=>f.topic==='blocked-bishop:f1')).toBe(false);
    const opposite=positionFacts(new Chess('2kr3r/ppp2ppp/8/8/8/8/PPP2PPP/R4RK1 w - - 0 20'),'middle');
    expect(opposite.find(f=>f.topic==='opposite-kings')?.text).toContain('c8');
  });

  it('rotates topics across turns, keeps urgent check priority, and never mutates history',()=>{
    const game=new Chess();for(const san of ['e4','e5','Nf3','Nc6'])game.move(san);
    const before={fen:game.fen(),history:game.history()};let feed:CoachComment[]=[];
    const first=opponentComment(game,'w')!;
    feed=addComment(feed,'one',4,first,'chatty');
    const second=opponentComment(game,'w',feed)!;
    expect(second.topic).not.toBe(first.topic);expect(loadComments(feed,4)).toEqual(feed);
    const checked=new Chess('4r1k1/8/8/8/8/8/8/4K3 w - - 0 20');
    expect(opponentComment(checked,'w',feed)).toMatchObject({kind:'check',vars:{advice:expect.stringContaining('e8')}});
    expect({fen:game.fen(),history:game.history()}).toEqual(before);
    expect(loadComments([{...feed[0],topic:7}],4)).toEqual([]);
    const {topic:_,...legacy}=feed[0];expect(loadComments([legacy],4)).toEqual([legacy]);
  });

  it('names both double-check attackers and only counts legal responses',()=>{
    const game=new Chess('4r1k1/8/8/8/1b6/8/8/4K3 w - - 0 20');
    const advice=positionAdvice(game);
    expect(advice.kind).toBe('check');expect(advice.text).toContain('كش مزدوج');
    expect(advice.text).toContain('e8');expect(advice.text).toContain('b4');
    expect(advice.text).toContain(String(game.moves().length));
    expect(advice.text).toContain('لازم تحرّك الملك');
  });

  it('describes the actual searched reply after a mistake without claiming it is forced',()=>{
    const fen='3rk3/8/8/8/8/8/4P3/3QK3 w - - 0 1';
    const r=review(fen,'d1d4',['d1d4','d8d4','e2e3'],{loss:800,grade:'blunder'});
    const text=reviewContinuation(r)!;
    expect(text).toContain('الخصم Rxd4');expect(text).toContain('الوزير');expect(text).toContain('من d8 إلى d4');
    expect(text).toContain('مش معناه إن كل الردود إجبارية');
    const comments=playerComments(r,undefined,[]);expect(comments.map(c=>c.kind)).toEqual(['blunder','continuation']);
    expect(addComment([],'mistake',1,comments[1],'brief')).toHaveLength(1);
    for(const changes of [{stable:false},{actual:{...r.actual,pv:['d1d4','d8d5','a1a8']}},{actual:{...r.actual,pv:['d1d3','d8d4']}},{loss:15}]){
      expect(reviewContinuation({...r,...changes})).toBeNull();
    }
  });

  it('replays mate and black-side continuations correctly, rejecting a reply after terminal play',()=>{
    const game=new Chess();for(const san of ['f3','e5'])game.move(san);
    expect(reviewContinuation(review(game.fen(),'g2g4',['g2g4','d8h4'],{loss:1000}))).toContain('بكش مات');
    const black=new Chess();black.move('e4');
    expect(reviewContinuation(review(black.fen(),'d7d5',['d7d5','e4d5','d8d5'],{loss:100}))).toContain('الخصم exd5');
    for(const san of ['g4'])game.move(san);
    expect(reviewContinuation(review(game.fen(),'d8h4',['d8h4','e1e2'],{loss:1000}))).toBeNull();
  });
});
