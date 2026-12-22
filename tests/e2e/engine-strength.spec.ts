import {test,expect} from '@playwright/test';

test('real review uses independent single-root evidence and equally funded played-move searches',async({page})=>{
  await page.goto('/');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  const result=await page.evaluate(async()=>{
    const enginePath='/src/lib/engine.ts',analysisPath='/src/lib/analysis.ts';
    const {engine}=await import(enginePath),{reviewMove}=await import(analysisPath);
    const commands:string[]=[],post=Worker.prototype.postMessage;
    Worker.prototype.postMessage=function(message,transfer=[]){
      if(typeof message==='string')commands.push(message);
      return Reflect.apply(post,this,[message,transfer]);
    };
    try{
      const review=await reviewMove(engine,'3r2k1/7p/8/8/8/8/4Q2P/4K3 w - - 0 20','e2d2',1);
      return {review,commands};
    }finally{Worker.prototype.postMessage=post;}
  });
  expect(result.review.grade).toBe('blunder');expect(result.review.stable).toBe(true);
  expect(result.review.actual.pv[0]).toBe('e2d2');expect(result.review.actual.pv[1]).toBe('d8d2');
  const searches=result.commands.filter(c=>c.startsWith('go '));
  expect(searches).toContain('go nodes 480000 movetime 10000');
  expect(searches).toContain('go nodes 480000 movetime 10000 searchmoves e2d2');
  expect(searches).toContain('go nodes 1600000 movetime 18000');
  expect(searches).toContain('go nodes 1600000 movetime 18000 searchmoves e2d2');
  expect(result.commands).toContain('setoption name MultiPV value 2');
});

test('bounded real MultiPV returns legal alternatives at one depth, and weakened play remains legal',async({page})=>{
  await page.goto('/');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  const result=await page.evaluate(async()=>{
    const enginePath='/src/lib/engine.ts',evidencePath='/src/lib/line-evidence.ts';
    const {engine}=await import(enginePath),{replayEvidence}=await import(evidencePath);
    const fen='r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const alternatives=await engine.searchMany(fen,{nodes:60000,count:3});
    const weakened=await engine.search(fen,{nodes:10000,skill:0});
    return {alternatives,legal:alternatives.every((line:any)=>!!replayEvidence(fen,line)),weakenedLegal:!!replayEvidence(fen,weakened)};
  });
  expect(result.legal).toBe(true);expect(result.weakenedLegal).toBe(true);
  expect(result.alternatives.length).toBeGreaterThan(0);
  expect(new Set(result.alternatives.map((l:any)=>l.depth)).size).toBe(1);
});

test('a real bound-only change of best root is verified before returning a coaching score',async({page})=>{
  await page.goto('/');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  const result=await page.evaluate(async()=>{
    const enginePath='/src/lib/engine.ts',evidencePath='/src/lib/line-evidence.ts';
    const {StockfishEngine}=await import(enginePath),{reliableLine}=await import(evidencePath);
    const fen='2r1k3/2p1rpp1/1p1p1b1p/p2P1P1P/P1P5/3KB3/5PR1/6R1 w - - 1 30';
    const commands:string[]=[],post=Worker.prototype.postMessage;
    Worker.prototype.postMessage=function(message,transfer=[]){if(typeof message==='string')commands.push(message);return Reflect.apply(post,this,[message,transfer]);};
    try{
      const line=await new StockfishEngine().search(fen,{nodes:240000});
      return {line,commands,reliable:reliableLine(fen,line)};
    }finally{Worker.prototype.postMessage=post;}
  });
  expect(result.line.move).toBe('g2g3');expect(result.line.pv[0]).toBe('g2g3');expect(result.reliable).toBe(true);
  expect(result.commands).toContain('go nodes 160000 movetime 8000 searchmoves g2g3');
});
