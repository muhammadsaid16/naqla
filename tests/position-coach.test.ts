import { describe,it,expect,vi } from 'vitest';
import { Chess } from 'chess.js';
import { captureRisks,movePurpose,positionAdvice,positionPhase } from '../src/lib/position-coach';
import { coachHint } from '../src/lib/coach';
import { opponentComment } from '../src/lib/coach-commentary';
import type { EngineLine } from '../src/lib/types';
import { reviewMove } from '../src/lib/analysis';
import type { StockfishEngine } from '../src/lib/engine';
const line:EngineLine={move:'e2e4',pv:['e2e4','e7e5'],depth:14,nodes:240000,score:{kind:'cp',value:20}};
describe('position-grounded coach priorities',()=>{
  it('does not treat a shallow search as a confident coaching judgment',async()=>{
    const search=vi.fn(async()=>({...line,depth:5}));
    const review=await reviewMove({search} as unknown as StockfishEngine,new Chess().fen(),'e2e4',1);
    expect(review.stable).toBe(false);
  });
  it('starts with actual undeveloped pieces, for either color, without tactical alarms or revealing the engine move',()=>{
    for(const color of ['w','b']){
      const game=new Chess(new Chess().fen().replace(' w ',' '+color+' '));
      const advice=positionAdvice(game);
      expect(advice.kind).toBe('opening');expect(advice.text).toContain(color==='w'?'b1':'b8');
      expect(advice.text).not.toMatch(/كش|أخذ|تهديد/);
      expect(coachHint(game.fen(),line,1).text).toContain('الافتتاح');
      expect(coachHint(game.fen(),line,1).text).not.toContain('e4');
    }
  });
  it('keeps actual checks higher priority than development, even on the first move',()=>{
    const game=new Chess('4r1k1/8/8/8/8/8/PPPP1PPP/RNBQKBNR w KQ - 0 1');
    expect(positionAdvice(game)).toMatchObject({kind:'check'});
    expect(positionAdvice(game).text).toContain(String(game.moves().length));
  });
  it('does not turn a defended equal pawn trade into a danger warning',()=>{
    const game=new Chess();for(const san of ['e4','e5','Nf3','Nc6','d4'])game.move(san);
    expect(captureRisks(game,'b').some(m=>m.to==='e5')).toBe(false);
    expect(positionAdvice(game).kind).toBe('opening');
  });
  it('detects a cheap attacker and names both actual squares',()=>{
    const game=new Chess('4k3/8/5p2/3p4/2N5/8/8/4K3 w - - 0 12');
    expect(positionAdvice(game)).toMatchObject({kind:'threat',square:'c4',piece:'n'});
    expect(positionAdvice(game).text).toContain('d5');
  });
  it('does not invent a capture by a pinned attacker',()=>{
    const game=new Chess('4k3/4n3/2R5/8/8/8/8/K3R3 w - - 0 1');
    expect(captureRisks(game,'w').some(m=>m.to==='c6')).toBe(false);
    expect(positionAdvice(game).kind).toBe('endgame');
  });
  it('uses board material as well as move number; custom endgames are not openings',()=>{
    const game=new Chess('7k/7p/8/8/3P4/8/8/K7 w - - 0 1');
    expect(positionPhase(game)).toBe('endgame');expect(positionAdvice(game).text).toContain('d4');
    expect(positionPhase(new Chess(new Chess().fen().replace(' 0 1',' 0 40')))).toBe('middle');
  });
  it('only describes castling when it is legal, and bases development on the engine move',()=>{
    const game=new Chess();for(const san of ['e4','e5','Nf3','Nc6','Bc4','Bc5'])game.move(san);
    expect(positionAdvice(game).text).toContain('التبييت متاح');
    expect(positionAdvice(new Chess()).text).not.toContain('التبييت متاح');
    expect(movePurpose(new Chess().fen(),'g1f3')).toContain('g1');
    expect(movePurpose(new Chess().fen(),'e2e4')).toContain('الوسط');
    expect(movePurpose(new Chess().fen(),'e2e5')).toBeNull();
  });
  it('supplies position facts to ongoing narration and handles finished games',()=>{
    const game=new Chess();for(const san of ['e4','e5','Nf3','Nc6'])game.move(san);
    expect(opponentComment(game,'w')?.vars?.advice).toContain('b1');
    expect(positionAdvice(new Chess('7k/8/5KQ1/8/8/8/8/8 b - - 0 1')).kind).toBe('finished');
  });
});
