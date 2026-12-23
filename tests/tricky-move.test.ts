import {describe,it,expect,vi} from 'vitest';
import {Chess} from 'chess.js';
import {analyseTricky,trickyCandidate,trickyEvidence} from '../src/lib/tricky-move';
import {classifyLoss,detectMotif,playUci} from '../src/lib/analysis';
import {freshProgress} from '../src/lib/progress';
import {parseProgress,validReview} from '../src/lib/backup';
import {playerComments,addComment,loadComments} from '../src/lib/coach-commentary';
import {engineHistory} from '../src/lib/engine-position';
import obvious from './fixtures/tricky-obvious-defense.json';
import recorded from './fixtures/tricky-review.json';
import type {EngineLine,Review} from '../src/lib/types';
import type {StockfishEngine} from '../src/lib/engine';

const line=(move:string,score:number,pv=[move],depth=18):EngineLine=>({move,pv,score:{kind:'cp',value:score},depth,nodes:960000});
// Scores below are controlled policy inputs; actual engine cases live in E2E.
function fixture():Review {
  const fen='2r1k3/8/8/5N2/8/8/8/4K3 w - - 0 1',played='f5d6';
  const best=line('f5g3',140,['f5g3','c8c1','e1d2']),actual=line(played,100,[played,'e8f8','d6c8']);
  const responses=[line('e8f8',-100),line('e8d7',-300),line('e8e7',-400)];
  return {id:'tricky-policy',fen,played,san:'Nd6+',color:'w',ply:1,best,actual,loss:40,grade:'good',stable:true,createdAt:1,motif:detectMotif(fen,best.pv),tricky:{version:1,responses,confirmation:responses.map(l=>({...l,depth:21}))}};
}

describe('conservative Tricky annotations',()=>{
  it('validates the stored cold-engine Rxb4+ evidence and its quiet Kc3 defense',()=>{
    expect(trickyEvidence(recorded as Review)).toMatchObject({reply:'b2c3',replySan:'Kc3'});
    expect((recorded as Review).grade).toBe('inaccuracy');expect(validReview(recorded as Review)).toBe(true);
  });
  it('requires a legal tactical idea and two confirmed narrow-defense searches, preserving the original grade',()=>{
    const review=fixture(),original=JSON.stringify(review);
    expect(trickyEvidence(review)).toMatchObject({kind:'fork',reply:'e8f8',replySan:'Kf8'});
    expect(JSON.stringify(review)).toBe(original);expect(classifyLoss(review.loss)).toBe('good');
    expect(trickyEvidence({...review,tricky:undefined})).toBeNull();
  });
  it('works for the black learner without reversing the defender evaluation twice',()=>{
    const review=fixture(),fen='3k4/8/8/8/2n5/8/8/3K1R2 b - - 0 1';
    const responses=[line('d1c1',-100),line('d1e2',-300),line('d1d2',-400)];
    expect(trickyEvidence({...review,fen,color:'b',played:'c4e3',san:'Ne3+',best:line('c4b6',140,['c4b6','f1f8','d8e7']),actual:line('c4e3',100,['c4e3','d1c1','e3f1']),tricky:{version:1,responses,confirmation:responses}})).toMatchObject({reply:'d1c1'});
  });
  it('refuses best moves, losing tricks, quiet moves, unstable or mismatched grades and illegal PVs',()=>{
    const r=fixture();
    for(const patch of [{stable:false},{grade:'best',loss:0},{grade:'mistake',loss:160},{color:'b'},{actual:{...r.actual,score:{kind:'cp',value:-200}}},{actual:{...r.actual,pv:[r.played,'e8e9']}},{best:{...r.best,move:r.played,pv:r.actual.pv}}] as Partial<Review>[])expect(trickyEvidence({...r,...patch})).toBeNull();
    const quiet={...r,played:r.best.move,actual:r.best,best:r.actual};
    expect(trickyCandidate(quiet)).toBeNull();
    expect(trickyCandidate(obvious as Review)).not.toBeNull();
    expect(trickyEvidence(obvious as Review)).toBeNull(); // Direct Nxf4 defense is too obvious.
  });
  it('invalidates cached evidence if the second search refutes the gap, changes defense, or has mixed depths',()=>{
    const r=fixture();expect(trickyEvidence(r)).not.toBeNull();
    r.tricky!.confirmation[1].score.value=-130;expect(trickyEvidence(r)).toBeNull();
    const mixed=fixture();mixed.tricky!.confirmation[1].depth=15;expect(trickyEvidence(mixed)).toBeNull();
    const changed=fixture();changed.tricky!.confirmation[0].move='e8d8';changed.tricky!.confirmation[0].pv=['e8d8'];expect(trickyEvidence(changed)).toBeNull();
    const duplicate=fixture();duplicate.tricky!.responses[1]=duplicate.tricky!.responses[0];expect(trickyEvidence(duplicate)).toBeNull();
  });
  it('preserves the annotation and underlying grade in backups and rejects malformed optional evidence',()=>{
    const r=fixture(),p=freshProgress();p.reviews=[r];
    const restored=parseProgress(JSON.parse(JSON.stringify(p))).reviews[0];
    expect(restored.grade).toBe('good');expect(trickyEvidence(restored)).not.toBeNull();expect(validReview({...r,tricky:undefined})).toBe(true);
    for(const tricky of [{version:2,responses:[],confirmation:[]},{version:1,responses:[],confirmation:[]},null])expect(validReview({...r,tricky} as Review)).toBe(false);
  });
  it('comments on the practical idea without leaking the precise defense in live coaching',()=>{
    const specs=playerComments(fixture(),undefined,[]);
    expect(specs.map(s=>s.kind)).toEqual(['tricky']);
    const feed=addComment([],'tricky',1,specs[0],'brief');
    expect(feed).toHaveLength(1);expect(feed[0].text).not.toContain('Kf8');
    expect(loadComments(feed,1)).toEqual(feed);
  });
});

describe('Tricky search integration',()=>{
  it('checks the opponent position twice, preserving known history and raising the budget',async()=>{
    const r=fixture(),history=engineHistory(new Chess(r.fen));
    const searchMany=vi.fn().mockResolvedValueOnce(r.tricky!.responses).mockResolvedValueOnce(r.tricky!.confirmation);
    const data=await analyseTricky({edition:'lite',searchMany} as unknown as StockfishEngine,{...r,tricky:undefined},undefined,history);
    expect(data).toEqual(r.tricky);expect(searchMany.mock.calls.map(c=>c[1].nodes)).toEqual([320000,960000]);
    const after=new Chess(r.fen);playUci(after,r.played);
    for(const call of searchMany.mock.calls){expect(call[0]).toBe(after.fen());expect(call[1]).toMatchObject({count:3,history:{...history,moves:[r.played]}});}
  });
  it('does not award refuted defenses or turn optional analysis failures into fabricated evidence',async()=>{
    const r=fixture(),broad=r.tricky!.responses.map(l=>({...l,score:{kind:'cp',value:-100}}));
    const searchMany=vi.fn().mockResolvedValueOnce(r.tricky!.responses).mockResolvedValueOnce(broad);
    expect(await analyseTricky({searchMany} as unknown as StockfishEngine,r)).toBeUndefined();
    const failed=vi.fn().mockRejectedValue(new Error('bounded search unavailable'));
    expect(await analyseTricky({searchMany:failed} as unknown as StockfishEngine,r)).toBeUndefined();
    const ctrl=new AbortController();ctrl.abort();
    await expect(analyseTricky({searchMany:failed} as unknown as StockfishEngine,r,ctrl.signal)).rejects.toMatchObject({name:'AbortError'});
  });
});
