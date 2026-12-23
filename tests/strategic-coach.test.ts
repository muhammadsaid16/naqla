import {describe,it,expect} from 'vitest';
import {Chess} from 'chess.js';
import {classifyLoss,detectMotif,playUci,uci} from '../src/lib/analysis';
import {strategicFeature,strategicFocus,reviewStrategy} from '../src/lib/strategic-coach';
import {coachExplanation} from '../src/lib/coach-explanation';
import {verifiedRecapture,verifiedReview,verifiedTransition,verifyCoachClaim} from '../src/lib/coach-verification';
import {addComment,capturablePieces,opponentComment,playerComments} from '../src/lib/coach-commentary';
import {moveFact,reviewContinuation} from '../src/lib/coach-context';
import {compareReview} from '../src/lib/move-comparison';
import type {Review,EngineLine} from '../src/lib/types';

const rookFen='6k1/pp3ppp/8/8/8/8/PP3PPP/R5K1 w - - 0 20';
const minorFen='6k1/pp3ppp/8/8/N7/8/PP3PPP/6K1 w - - 0 20';
const line=(pv:string[],score=0):EngineLine=>({move:pv[0],pv,score:{kind:'cp',value:score},depth:18,nodes:480000});
function review(fen=rookFen,pv=['a1d1','g8f8','d1d7']):Review{
  const game=new Chess(fen),move=playUci(game,pv[0]),best=line(pv);
  return {id:'strategy',fen,played:pv[0],san:move.san,color:move.color,ply:1,best,actual:best,loss:0,grade:'best',stable:true,motif:detectMotif(fen,pv),createdAt:1};
}

describe('quiet strategic plans backed by observable changes',()=>{
  it.each([
    [rookFen,'a1d1','rook-file','مفتوح من بيادق الطرفين'],
    ['r5k1/pp3ppp/8/8/8/8/PP3PPP/6K1 b - - 0 20','a8d8','rook-file','مفتوح من بيادق الطرفين'],
    ['6k1/pp1p1ppp/8/8/8/8/PP3PPP/R5K1 w - - 0 20','a1d1','rook-file','نصف مفتوح'],
    [minorFen,'a4c3','piece-activity','e4'],
    ['6k1/pp3ppp/8/7n/8/8/PP3PPP/6K1 b - - 0 20','h5f6','piece-activity','d5'],
    ['6k1/pp3ppp/8/8/8/8/PP1P1PPP/2B3K1 w - - 0 20','d2d3','bishop-release','c1'],
    ['2b3k1/pp1p1ppp/8/8/8/8/PP3PPP/6K1 b - - 0 20','d7d6','bishop-release','c8'],
    ['6k1/pp3ppp/8/4p3/8/8/PP1P1PPP/6K1 w - - 0 20','d2d4','pawn-break','e5'],
    ['6k1/pp2pppp/8/8/3P4/8/PP3PPP/6K1 b - - 0 20','e7e5','pawn-break','d4'],
    ['7k/7p/8/8/8/p7/P7/4K3 w - - 0 30','e1d2','king-activity','e1'],
    ['4k3/8/8/8/8/p6p/P6P/4K3 w - - 0 30','e1f2','king-activity','f2'],
    ['4k3/p7/P7/8/8/8/7P/7K b - - 0 30','e8d7','king-activity','e8'],
  ])('explains a legal %s %s plan without claiming it proves the evaluation',(fen,move,kind,text)=>{
    const before=new Chess(fen).fen(),plan=strategicFeature(fen,move);
    expect(plan).toMatchObject({kind});expect(plan!.fact).toContain(text);expect(new Chess(fen).fen()).toBe(before);
  });
  it('rejects closed files, a noncentralizing move, pawn moves without contact and tactical emergencies',()=>{
    expect(strategicFeature(rookFen.replace('PP3PPP','PP1P1PPP'),'a1d1')).toBeNull();
    expect(strategicFeature(minorFen,'a4b6')).toBeNull();
    expect(strategicFeature('6k1/pp3ppp/8/8/8/8/PP1P1PPP/6K1 w - - 0 20','d2d3')).toBeNull();
    expect(strategicFeature('4r1k1/pp3ppp/8/8/8/8/PP3PPP/R3K3 w - - 0 20','a1d1')).toBeNull();
    expect(strategicFeature('6k1/pp3ppp/8/8/8/8/PP3PPP/R5Kr w - - 0 20','a1d1')).toBeNull();
    expect(strategicFeature(rookFen.replace('R5K1','3R2K1'),'d1d8')).toBeNull(); // Checking move, not a quiet plan.
    expect(strategicFeature(rookFen,'a1z9')).toBeNull();
    const fork='6k1/8/8/1r1r4/8/8/N6P/6K1 w - - 0 20';
    expect(detectMotif(fork,['a2c3']).kind).toBe('fork');
    expect(strategicFeature(fork,'a2c3')).toBeNull();
  });
  it('uses a verified engine line and reply, preserving evaluation and not trusting saved prose',()=>{
    const r=review(),snapshot=JSON.stringify(r),plan=reviewStrategy(r);
    expect(plan?.text).toContain('Rd1 → Kf8');expect(plan?.text).toContain('مش إثبات إن الردود إجبارية');
    r.motif={...r.motif,title:'كسبت الوزير',explanation:'كسبت الوزير إجباريًا'};
    const explanation=coachExplanation(r);
    expect(explanation.title).toBe('استغلال عمود للرخ');expect(explanation.text).not.toContain('كسبت الوزير');
    r.motif=JSON.parse(snapshot).motif;expect(JSON.stringify(r)).toBe(snapshot);
    expect(reviewStrategy({...r,best:line(['a1d1'])})).toBeNull(); // No opponent reply.
  });
  it('provides live goals with real legal move counts and no engine move, rotates and records them as help-worthy comments',()=>{
    const game=new Chess('6k1/pp3ppp/8/8/8/P7/1P3PPP/N5K1 w - - 0 20'),snapshot=game.pgn();
    const focus=strategicFocus(game).find(f=>f.topic==='strategy:activity:a1')!;
    expect(focus.text).toContain(`${game.moves({square:'a1'}).length} وجهات`);
    expect(focus.text).toContain('مش توصية محرك');expect(focus.text).not.toContain('Nb3');
    const spec=opponentComment(game,'w')!;
    // Existing pawn facts remain eligible before the strategic focus in the rotation.
    const recent=opponentComment(game,'w',addComment([],'one',0,spec,'chatty'))!;
    expect(recent.topic).not.toBe(spec.topic);expect(game.pgn()).toBe(snapshot);
    expect(addComment([],'plan',0,{kind:'strategy',vars:{advice:focus.text}},'brief')).toHaveLength(1);
    expect(strategicFocus(new Chess())).toEqual([]);
  });
});

describe('automatic verification of coach claims',()=>{
  it('accepts the real review, rejects inconsistent or insufficient evidence, and rechecks mutations',()=>{
    const r=review();expect(verifiedReview(r)).not.toBeNull();
    for(const patch of [{stable:false},{loss:70},{color:'b'},{san:'Rxd1'},{actual:line(['a1d1','g8g7'])},{best:{...r.best,nodes:10}},{best:{...r.best,score:{kind:'cp',value:-400}}}] as Partial<Review>[]){
      expect(verifiedReview({...r,...patch})).toBeNull();expect(coachExplanation({...r,...patch}).verified).toBe(false);
    }
    r.actual={...r.actual,pv:[...r.actual.pv,'h8h1']};expect(verifiedReview(r)).toBeNull();
    const zero=review();zero.best={...zero.best,score:{kind:'mate',value:0}};zero.actual=zero.best;
    expect(verifiedReview(zero)).toBeNull();
    expect(playerComments({...r,fen:'broken'},undefined,[])).toMatchObject([{kind:'uncertain'}]);
  });
  it('never praises a corrupt saved evaluation or prints its saved motif as fact',()=>{
    const r=review();r.loss=800;r.grade=classifyLoss(800);r.motif.explanation='كسبت وزير إجباري';
    expect(playerComments(r,undefined,[]).map(c=>c.kind)).toEqual(['uncertain']);
    expect(reviewContinuation(r)).toBeNull();expect(compareReview(r)).toBeNull();
    expect(coachExplanation(r).text).not.toContain('كسبت وزير');
  });
  it('checks the exact transition, not just a matching piece on the destination',()=>{
    const before=new Chess(rookFen),after=new Chess(rookFen),move=after.move('Rd1');
    expect(verifiedTransition(before,after,move)).not.toBeNull();
    after.move('Kf8');expect(verifiedTransition(before,after,move)).toBeNull();
    expect(moveFact(before,after,move)).toBeNull();
    const wrong=new Chess(rookFen);wrong.move('Rd1');expect(verifiedTransition(before,wrong,{...move,captured:'q'} as typeof move)).toBeNull();
  });
  it('verifies captures including en passant, promotions, checks and actual mate',()=>{
    const game=new Chess();for(const san of ['e4','a6','e5','d5'])game.move(san);
    expect(verifyCoachClaim(game.fen(),{kind:'capture',move:'e5d6',piece:'p'})).toBe(true);
    expect(verifyCoachClaim(game.fen(),{kind:'capture',move:'e5d6',piece:'q'})).toBe(false);
    const fen='7k/P7/8/8/8/8/8/4K3 w - - 0 1';
    expect(verifyCoachClaim(fen,{kind:'promotion',move:'a7a8n',piece:'n'})).toBe(true);
    expect(verifyCoachClaim(fen,{kind:'promotion',move:'a7a8n',piece:'q'})).toBe(false);
    const checked=rookFen.replace('R5K1','3R2K1').replace('pp3ppp','pp4pp');
    expect(verifyCoachClaim(checked,{kind:'check',move:'d1d8'})).toBe(true);
    expect(verifyCoachClaim(checked,{kind:'mate',move:'d1d8'})).toBe(false);
    expect(verifyCoachClaim('7k/5Q2/6K1/8/8/8/8/8 w - - 0 1',{kind:'mate',move:'f7g7'})).toBe(true);
  });
  it('distinguishes losing a castling right from castling being temporarily blocked',()=>{
    const fen='4k2r/8/8/8/8/8/8/4K2R w k - 0 20';
    expect(verifyCoachClaim(fen,{kind:'castling-right-lost',move:'h1h8',color:'b',flank:'king'})).toBe(true);
    const before=new Chess(fen),after=new Chess(fen),m=after.move('Rxh8+');
    expect(moveFact(before,after,m)?.text).toContain('سقط حق');
    expect(verifyCoachClaim(new Chess().fen(),{kind:'castling-right-lost',move:'e2e4',color:'b',flank:'king'})).toBe(false);
    expect(verifyCoachClaim(new Chess().fen(),{kind:'castle',move:'e2e4'})).toBe(false);
    expect(verifyCoachClaim('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',{kind:'castle',move:'e1c1'})).toBe(true);
  });
  it('does not call a pawn safe when the actual next player can capture it en passant',()=>{
    const game=new Chess();for(const san of ['a3','h5','a4','h4','g4'])game.move(san);
    expect(game.moves()).toContain('hxg3');
    expect(capturablePieces(game,'w').some(p=>p.square==='g4')).toBe(true);
    expect(capturablePieces(game,'w').some(p=>p.square==='g3')).toBe(false);
    const otherTurn=new Chess(game.fen().replace(' b ',' w ').replace(' g3 ',' - '));
    expect(capturablePieces(otherTurn,'w').some(p=>p.square==='g4')).toBe(false);
  });
  it('does not praise a rescue based only on a stale warning or a recapture based on an unrelated previous move',()=>{
    const r=review(minorFen,['a4c3','g8f8']);
    const warning=addComment([],'old',0,{kind:'threat',square:'a4',piece:'n'},'chatty');
    expect(playerComments(r,undefined,warning).map(c=>c.kind)).not.toContain('save-piece');
    const game=new Chess();for(const san of ['e4','d5','exd5'])game.move(san);
    const previous=game.history({verbose:true}).at(-1)!,before=new Chess(game.fen()),move=game.move('Qxd5');
    expect(verifiedRecapture(before,move,previous)).toBe(true);
    expect(verifiedRecapture(before,move,{...previous,after:new Chess().fen()} as typeof previous)).toBe(false);
    expect(verifiedRecapture(before,move,{...previous,captured:undefined} as typeof previous)).toBe(false);
  });
  it('checks material balance including promotion and newly open files instead of inferring gain from cp',()=>{
    const fen='7k/P7/8/8/8/8/8/4K3 w - - 0 1',promote=line(['a7a8q']);
    expect(verifyCoachClaim(fen,{kind:'material-change',line:promote,color:'w',plies:1,delta:8})).toBe(true);
    expect(verifyCoachClaim(fen,{kind:'material-change',line:promote,color:'b',plies:1,delta:-8})).toBe(true);
    expect(verifyCoachClaim(fen,{kind:'material-change',line:promote,color:'w',plies:1,delta:9})).toBe(false);
    expect(verifyCoachClaim(fen,{kind:'file-opened',move:'a7a8q',file:'a'})).toBe(true);
    expect(verifyCoachClaim(rookFen,{kind:'file-opened',move:'a1d1',file:'d'})).toBe(false); // Already open.
    expect(verifyCoachClaim(rookFen,{kind:'material-change',line:line(['a1d1','h8h1']),color:'w',plies:1,delta:0})).toBe(false);
  });
  it('does not change the source review, grade or legal move list while checking a plan',()=>{
    const r=review(),before=JSON.stringify(r),game=new Chess(r.fen),moves=game.moves({verbose:true}).map(uci);
    coachExplanation(r);reviewStrategy(r);strategicFocus(game);
    expect(JSON.stringify(r)).toBe(before);expect(game.moves({verbose:true}).map(uci)).toEqual(moves);
  });
});
