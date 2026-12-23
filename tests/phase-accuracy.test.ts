import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {Chess,type Move} from 'chess.js';
import {classifyLoss,detectMotif,moveLoss,uci} from '../src/lib/analysis';
import {phaseAccuracy,reviewAccuracy} from '../src/lib/phase-accuracy';
import {positionPhase} from '../src/lib/position-coach';
import type {EngineScore,Review} from '../src/lib/types';

const pgn=readFileSync(new URL('./fixtures/phase-accuracy-game.pgn',import.meta.url),'utf8');
const game=new Chess();game.loadPgn(pgn);const moves=game.history({verbose:true});
// Controlled policy scores, not recorded Stockfish evaluations of the PGN.
function review(move:Move,ply:number,bestScore:EngineScore={kind:'cp',value:0},actualScore:EngineScore=bestScore):Review{
  const loss=moveLoss(bestScore,actualScore),alternative=new Chess(move.before).moves({verbose:true}).find(m=>uci(m)!==uci(move))!;
  const played=uci(move),bestMove=loss?uci(alternative):played;
  const best={move:bestMove,pv:[bestMove],score:bestScore,depth:18,nodes:480000};
  return {id:`phase-${ply}`,fen:move.before,played,san:move.san,color:move.color,ply,best,actual:{...best,move:played,pv:[played],score:actualScore},loss,grade:classifyLoss(loss),stable:true,createdAt:1,motif:detectMotif(move.before,[played])};
}

describe('evidence-based per-move accuracy',()=>{
  it.each([[0,0,100],[0,-100,66.2423635734574],[0,-300,31.401731429957565],[1000,900,95.3699641553684]])('maps %s to %s cp using the published move formula',(before,after,expected)=>{
    expect(reviewAccuracy(review(moves[0],1,{kind:'cp',value:before},{kind:'cp',value:after}))).toBeCloseTo(expected,10);
  });
  it('uses the mover perspective equally for white and black and does not penalize preserving mate',()=>{
    expect(reviewAccuracy(review(moves[0],1,{kind:'cp',value:0},{kind:'cp',value:-100}))).toBe(reviewAccuracy(review(moves[1],2,{kind:'cp',value:0},{kind:'cp',value:-100})));
    expect(reviewAccuracy(review(moves[0],1,{kind:'mate',value:3},{kind:'mate',value:8}))).toBe(100);
    expect(reviewAccuracy(review(moves[0],1,{kind:'mate',value:3},{kind:'mate',value:-3}))).toBe(0);
  });
  it('excludes unstable, shallow, inconsistent and illegal analysis instead of turning it into zero or perfect accuracy',()=>{
    const r=review(moves[0],1);
    for(const change of [{stable:false},{loss:500,grade:'blunder'},{actual:{...r.actual,nodes:1}},{actual:{...r.actual,pv:[r.played,'a1a8']}}] as Partial<Review>[])expect(reviewAccuracy({...r,...change})).toBeNull();
  });
});

describe('phase accuracy from the full saved game',()=>{
  it('counts the right side, uses the board before each move, and shows all three phases',()=>{
    expect(positionPhase(new Chess(moves[92].before))).toBe('middle');
    expect(positionPhase(new Chess(moves[93].before))).toBe('endgame');
    const reviews=moves.map((m,i)=>review(m,i+1));
    const white=phaseAccuracy(reviews,pgn,'w').phases;
    expect(white.map(p=>[p.phase,p.analyzed,p.total])).toEqual([['opening',4,4],['middle',43,43],['endgame',5,5]]);
    for(const phase of white)expect(phase.accuracy).toBeCloseTo(100,10);
    expect(phaseAccuracy(reviews,pgn,'b').phases.map(p=>[p.analyzed,p.total])).toEqual([[3,3],[43,43],[5,5]]);
  });
  it('uses a harmonic phase mean, weights each actual turn once and chooses its newest reliable analysis',()=>{
    const good=review(moves[0],1),bad=review(moves[2],3,{kind:'cp',value:0},{kind:'cp',value:-100});
    const expected=2/(1/100+1/66.2423635734574);
    expect(phaseAccuracy([good,bad,bad],pgn,'w').phases[0]).toMatchObject({analyzed:2,total:4,accuracy:expected});
    const replaced={...bad,createdAt:2,best:{...bad.actual},loss:0,grade:'best' as const};
    expect(phaseAccuracy([good,replaced,bad,{...bad,createdAt:3,stable:false}],pgn,'w').phases[0].accuracy).toBe(100);
    const zero=review(moves[2],3,{kind:'mate',value:3},{kind:'mate',value:-3});
    expect(phaseAccuracy([good,zero],pgn,'w').phases[0].accuracy).toBe(0);
  });
  it('reports partial coverage honestly and ignores other positions, sides and incorrect ply numbers',()=>{
    const r=review(moves[0],1),changed=new Chess(r.fen).fen().replace(' 1 5',' 2 5');
    const result=phaseAccuracy([r,{...r,ply:3},{...r,color:'b'},{...r,fen:changed},review(moves[1],2)],pgn,'w');
    expect(result.phases[0]).toMatchObject({accuracy:100,analyzed:1,total:4});
    expect(result.phases[1]).toMatchObject({accuracy:null,analyzed:0,total:43});
    expect(phaseAccuracy([],pgn,'w').phases.every(p=>p.accuracy===null)).toBe(true);
  });
  it('shows unplayed stages as absent, handles an empty game, and refuses invalid PGN',()=>{
    const short=new Chess();for(const san of ['f3','e5','g4','Qh4#'])short.move(san);
    const result=phaseAccuracy([],short.pgn(),'w');
    expect(result.phases.map(p=>[p.total,p.accuracy])).toEqual([[2,null],[0,null],[0,null]]);
    expect(phaseAccuracy([],'*','w').validGame).toBe(true);
    expect(phaseAccuracy([],'1. e5 *','w')).toMatchObject({validGame:false});
  });
  it('honors custom black-to-move FEN, move counters, and endgame starts without calling move one an opening',()=>{
    const custom=new Chess('4k3/8/8/8/8/p6p/P6P/4K3 b - - 0 30');custom.move('Kf7');custom.move('Kf2');
    const history=custom.history({verbose:true}),result=phaseAccuracy([review(history[0],1)],custom.pgn(),'b');
    expect(result.phases.map(p=>[p.phase,p.analyzed,p.total,p.accuracy])).toEqual([['opening',0,0,null],['middle',0,0,null],['endgame',1,1,100]]);
  });
  it('keeps endgame classification after promotion adds enough heavy material for the static heuristic to change',()=>{
    const custom=new Chess('8/P6k/8/3r1r2/8/8/7P/R1R3K1 w - - 0 30');for(const san of ['a8=Q','Kh6','Ra2'])custom.move(san);
    const history=custom.history({verbose:true});
    expect(positionPhase(new Chess(history[0].before))).toBe('endgame');expect(positionPhase(new Chess(history[1].before))).toBe('middle');
    expect(phaseAccuracy(history.map((m,i)=>review(m,i+1)),custom.pgn(),'w').phases.map(p=>[p.analyzed,p.total])).toEqual([[0,0],[0,0],[2,2]]);
  });
  it('does not mutate the game or saved reviews and accepts imported analyses without treating them as training results',()=>{
    const r={...review(moves[0],1),source:'import' as const},before=JSON.stringify(r);
    expect(phaseAccuracy([r],pgn,'w').phases[0].analyzed).toBe(1);
    expect(JSON.stringify(r)).toBe(before);expect(game.pgn().trim()).toBe(pgn.trim());
  });
});
