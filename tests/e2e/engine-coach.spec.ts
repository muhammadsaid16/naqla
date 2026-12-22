import {test,expect,type Page} from '@playwright/test';
const ready=async(page:Page)=>expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
async function settings(page:Page){await page.getByRole('button',{name:'التطبيق والتعلم أوفلاين',exact:true}).click();return page.getByRole('region',{name:'قوة محرك التحليل',exact:true});}
test('opening coach help describes development and the strongest level survives reload',async({page})=>{
  await page.goto('/#play/game');await ready(page);
  await expect(page.locator('.thinking-prompt')).toContainText('الافتتاح');
  await expect(page.locator('.thinking-prompt')).not.toContainText('كش');
  await page.getByRole('button',{name:'اسأل مدربي',exact:true}).click();
  await expect(page.locator('.coach-conversation .inline-note')).toContainText('صف البداية');
  await page.getByRole('button',{name:'مباراة جديدة',exact:true}).click();
  await page.getByLabel('مستوى الخصم',{exact:true}).selectOption('20');
  await page.getByRole('button',{name:'ابدأ المباراة',exact:true}).click();
  await expect(page.locator('.game-match-header .player-details')).toContainText('قوة كاملة');
  await page.reload();await ready(page);await expect(page.locator('.game-match-header .player-details')).toContainText('قوة كاملة');
  await page.evaluate(()=>{
    const post=Worker.prototype.postMessage,commands:string[]=[];Object.assign(window,{strengthCommands:commands});
    Worker.prototype.postMessage=function(message,transfer=[]){if(typeof message==='string')commands.push(message);return Reflect.apply(post,this,[message,transfer]);};
  });
  await page.locator('[data-square=e2]').click();await page.locator('[data-square=e4]').click();
  await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();
  expect(await page.evaluate(()=>(window as any).strengthCommands)).toContain('go nodes 3000000 movetime 15000');
});
test('an incomplete Full download cannot replace the working engine',async({page})=>{
  await page.route('**/downloads/stockfish-19-full.wasm',route=>route.fulfill({body:'not a model',contentType:'application/wasm'}));
  await page.goto('/');await ready(page);const region=await settings(page);
  await region.getByRole('button',{name:'نزّل Stockfish الكامل',exact:true}).click();
  await expect(region).toContainText('التحقق من ملف المحرك فشل');
  await expect(region).toContainText('حاليًا: Stockfish 19 Lite');
  expect(await page.evaluate(async()=>!!await (await caches.open('naqlah-engine-19-full-v1')).match('/__stockfish_19_full__'))).toBe(false);
});
test('cancelling an engine download keeps Lite usable and stores no incomplete package',async({page})=>{
  await page.route('**/downloads/stockfish-19-full.wasm',async route=>{await new Promise(resolve=>setTimeout(resolve,1500));await route.fulfill({status:503,body:'unavailable'}).catch(()=>{});});
  await page.goto('/');await ready(page);const region=await settings(page);
  await region.getByRole('button',{name:'نزّل Stockfish الكامل',exact:true}).click();
  await region.getByRole('button',{name:'إلغاء تنزيل المحرك',exact:true}).click();
  await expect(region).toContainText('التنزيل اتلغى');
  await expect(region.getByRole('button',{name:'نزّل Stockfish الكامل',exact:true})).toBeEnabled();
  expect(await page.evaluate(()=>localStorage.getItem('naqlah:engine:v1'))).not.toBe('full');
});
test('real Full NNUE downloads, solves mate, cold-starts without network, and switches back to Lite',async({page,context})=>{
  test.setTimeout(180000);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/');await ready(page);const region=await settings(page);
  await region.getByRole('button',{name:'نزّل Stockfish الكامل',exact:true}).click();
  await expect(region).toContainText('المحرك الكامل جاهز',{timeout:90000});
  await page.reload();await ready(page);
  const solve=()=>page.evaluate(async()=>{
    const path='/src/lib/engine.ts';const {engine}=await import(path);
    const result=await engine.search('6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',{nodes:240000});
    return {edition:engine.edition,...result};
  });
  const result=await solve();expect(result.edition).toBe('full');expect(result.move).toBe('e1e8');expect(result.score.kind).toBe('mate');
  const sacrifice=await page.evaluate(async()=>{
    const enginePath='/src/lib/engine.ts',analysisPath='/src/lib/analysis.ts';
    const {engine}=await import(enginePath),{reviewMove,brilliantEvidence}=await import(analysisPath);
    const review=await reviewMove(engine,'4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16','b3b8',31);
    return {edition:engine.edition,stable:review.stable,best:review.best.move,brilliant:!!brilliantEvidence(review)};
  });
  expect(sacrifice).toEqual({edition:'full',stable:true,best:'b3b8',brilliant:true});
  await context.route('**/*',async route=>{if(new URL(route.request().url()).pathname.endsWith('.wasm'))return route.abort();return route.continue();});
  await page.reload();await ready(page);expect((await solve()).edition).toBe('full');
  await context.unroute('**/*');const again=await settings(page);
  await again.getByRole('button',{name:'استخدم Lite',exact:true}).click();
  await expect(again).toContainText('المحرك الخفيف جاهز');
  expect((await solve()).edition).toBe('lite');
  await again.getByRole('button',{name:'امسح تنزيل المحرك الكامل',exact:true}).click();
  await expect(again.getByRole('button',{name:'نزّل Stockfish الكامل',exact:true})).toBeVisible();
  expect(errors).toEqual([]);
});
