import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { gameSignature, openingEvidence, personalOpenings, saveGameReviews, simpleCoachSteps, validGameEvidence, weeklyCoachReport } from '../src/lib/coach-insights';
import { freshProgress } from '../src/lib/progress';
import { parseProgress } from '../src/lib/backup';
import { detectMotif, playUci } from '../src/lib/analysis';
import { scenarioStatus, trainingScenarios } from '../src/lib/training-scenarios';
import type { EngineLine, Review } from '../src/lib/types';
const now = new Date(2026,11,16,12).getTime();
const line: EngineLine = {move:'e2e4',pv:['e2e4','e7e5'],score:{kind:'cp',value:20},depth:18,nodes:160000};
function review(id: string, at = now, extra: Partial<Review> = {}): Review {
  return {id,gameId:id,fen:new Chess().fen(),played:'e2e4',san:'e4',color:'w',ply:1,best:line,actual:line,loss:0,grade:'best',motif:detectMotif(new Chess().fen(),line.pv),stable:true,createdAt:at,...extra};
}
function italian() { const game = new Chess(); game.loadPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3'); return game; }
describe('weekly coach evidence',()=>{
  it('compares rates with denominators, rather than raw mistake counts',()=>{
    const p = freshProgress();
    p.reviews = [...Array.from({length:20},(_,i)=>review('past'+i,now-8*86400000,{loss:i<4?100:0})),...Array.from({length:10},(_,i)=>review('new'+i,now,{loss:i<3?100:0}))];
    const report = weeklyCoachReport(p,now);
    expect(report.comparable).toBe(true); expect(report.current.rate).toBe(30); expect(report.past.rate).toBe(20); expect(report.focus).toBeNull();
  });
  it('does not invent a comparison with sparse data or no past observations',()=>{
    const p = freshProgress();p.reviews=[review('one',now,{loss:100})];
    const r=weeklyCoachReport(p,now);expect(r.comparable).toBe(false);expect(r.past.rate).toBeNull();expect(r.focus).toBeNull();
  });
  it('excludes imports, scenario training, future dates, and unstable analyses',()=>{
    const p=freshProgress();p.reviews=[review('ok'),review('import',now,{source:'import',loss:100}),review('scenario',now,{source:'training'}),review('future',now+1),review('unstable',now,{stable:false,loss:500})];
    const r=weeklyCoachReport(p,now);expect(r.current.total).toBe(1);expect(r.current.mistakes).toBe(0);expect(r.current.excluded).toBe(1);
  });
  it('counts repeated analyses of one decision only once',()=>{
    const p=freshProgress();p.reviews=[review('first',now-1,{gameId:'same',loss:100}),review('repeat',now,{gameId:'same',loss:100})];
    expect(weeklyCoachReport(p,now).current.total).toBe(1);
  });
  it('uses local calendar boundaries and excludes observations outside the two windows',()=>{
    const p=freshProgress();const currentStart=new Date(2026,11,10).getTime();const previousStart=new Date(2026,11,3).getTime();
    p.reviews=[review('current',currentStart),review('previous',currentStart-1),review('firstPrevious',previousStart),review('tooOld',previousStart-1)];
    const r=weeklyCoachReport(p,now);expect(r.start).toBe(currentStart);expect(r.previous).toBe(previousStart);expect(r.current.total).toBe(1);expect(r.past.total).toBe(2);
  });
});
describe('openings from real saved games',()=>{
  it('groups games once and only attaches analyzed decisions on their actual branch',()=>{
    const game=italian(),history=game.history({verbose:true}),move=history[4];
    const r=review('italian-review',now,{gameId:'live',fen:move.before,played:move.from+move.to,san:move.san,ply:5,loss:100});
    const evidence=openingEvidence(game,'live','w','play',now)!;
    let p=saveGameReviews(freshProgress(),[r],evidence);p=saveGameReviews(p,[r],{...evidence,at:now+1000});
    expect(p.games).toHaveLength(1);expect(p.games[0].at).toBe(now);const groups=personalOpenings(p);expect(groups[0].games).toBe(1);expect(groups[0].analyzed).toBe(1);expect(groups[0].mistakes[0].id).toBe(r.id);
    const changed=new Chess();changed.loadPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5');
    p=saveGameReviews(p,[],openingEvidence(changed,'live','w','play'));
    expect(personalOpenings(p)[0].opening.id).toBe('ruy-lopez');expect(personalOpenings(p)[0].analyzed).toBe(0);
  });
  it('does not turn custom starting positions or unrecognized prefixes into opening claims',()=>{
    const game=new Chess('8/8/8/8/1k6/p7/8/K7 w - - 0 1');expect(openingEvidence(game,'custom','w','play')).toBeUndefined();
    const p=freshProgress();p.games=[openingEvidence(new Chess(),'empty','w','play')!];expect(personalOpenings(p)).toEqual([]);
  });
  it('deduplicates imported moves independent of PGN headers and date',()=>{
    const a=italian(),b=italian();b.setHeader('Event','Another export');b.setHeader('Date','2026.12.16');expect(gameSignature(a)).toBe(gameSignature(b));b.move('Nf6');expect(gameSignature(a)).not.toBe(gameSignature(b));
  });
  it('retains at most 100 game identities and migrates old backups without inventing games',()=>{
    let p=freshProgress();for(let i=0;i<102;i++)p=saveGameReviews(p,[],openingEvidence(italian(),'game'+i,'w','play',now));expect(p.games).toHaveLength(100);expect(parseProgress(p).games).toHaveLength(100);
    const legacy={...freshProgress()} as Record<string,unknown>;delete legacy.games;expect(parseProgress(legacy).games).toEqual([]);
  });
  it('rejects illegal prefixes, duplicate identities and invalid review game metadata in backups',()=>{
    const good=openingEvidence(italian(),'live','w','play')!;expect(validGameEvidence({...good,sans:['e5']})).toBe(false);
    expect(()=>parseProgress({...freshProgress(),games:[good,good]})).toThrow();expect(()=>parseProgress({...freshProgress(),games:[{...good,source:'guess'}]})).toThrow();expect(()=>parseProgress({...freshProgress(),reviews:[review('bad',now,{gameId:''})]})).toThrow();
  });
});
describe('stepwise explanation and defense outcomes',()=>{
  it('replays legal steps and explains captures, checks and terminal results from the board',()=>{
    const fen='7k/5Q2/6K1/8/8/8/8/8 w - - 0 1';const steps=simpleCoachSteps(fen,{...line,move:'f7g7',pv:['f7g7']});expect(steps).toHaveLength(2);expect(new Chess(steps[1].fen).isCheckmate()).toBe(true);expect(steps[1].text).toContain('كش مات');
    const capture=simpleCoachSteps('6k1/5ppp/8/8/8/6PP/5PK1/3r1R2 w - - 0 1',{...line,move:'f1d1',pv:['f1d1']});expect(capture[1].text).toContain('أخذ الرخ على d1');
  });
  it('stops safely at an illegal or truncated PV and never invents a threat',()=>{
    const steps=simpleCoachSteps(new Chess().fen(),{...line,pv:['e2e4','e2e5','d2d4']});expect(steps).toHaveLength(1);expect(steps[0].text).toContain('مش متحقق بالكامل');
  });
  it('needs an actual draw for both draw drills, and recognizes loss first',()=>{
    const draw=new Chess('8/8/8/8/8/8/2k5/K7 w - - 0 1');
    for(const id of ['save-draw','save-draw-black']){const drill=trainingScenarios.find(s=>s.id===id)!;expect(scenarioStatus(id,new Chess(drill.fen),[])?.state).toBe('playing');expect(scenarioStatus(id,draw,[])?.state).toBe('success');expect(scenarioStatus(id,draw,[],true)?.state).toBe('retry');}
  });
  it('allows measured resistance in a losing position without claiming a draw or accepting unstable decisions',()=>{
    const scenario=trainingScenarios.find(s=>s.id==='resist-rook')!,game=new Chess(scenario.fen);
    for(const move of ['g2f3','d1d2','f3e3','d2d3','e3e4','d3d4','e4e5'])playUci(game,move);
    const rows=Array.from({length:4},(_,i)=>review('resist'+i,now,{loss:0}));
    expect(scenarioStatus(scenario.id,game,rows)?.state).toBe('success');expect(game.isDraw()).toBe(false);expect(scenarioStatus(scenario.id,game,rows)?.message).toContain('قد يظل خاسرًا');expect(scenarioStatus(scenario.id,game,rows.map(r=>({...r,stable:false})))?.state).toBe('retry');expect(scenarioStatus(scenario.id,game,rows.map(r=>({...r,loss:61})))?.state).toBe('retry');
  });
});
