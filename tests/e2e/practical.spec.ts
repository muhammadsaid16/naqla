import {learningSection,taskDetails} from './navigation';
import {test,expect,type Page} from '@playwright/test';
async function ready(page:Page){await page.goto('/#learn');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();}
async function move(page:Page,uci:string){await page.locator(`[data-square=${uci.slice(0,2)}]`).click();await page.locator(`[data-square=${uci.slice(2,4)}]`).click();if(uci[4])await page.getByRole('button',{name:uci[4]==='q'?'ترقية إلى وزير':'ترقية إلى رخ',exact:true}).click();}
async function library(page:Page){await ready(page);await learningSection(page,'الاختبارات');await page.getByRole('button',{name:'تدرّب على نهاية كاملة',exact:true}).click();}
async function start(page:Page,name:string){await page.locator('.course-card').filter({has:page.getByRole('heading',{name,exact:true})}).getByRole('button',{name:'ابدأ النهاية',exact:true}).click();}
async function waitTurn(page:Page){
  const mate=page.getByRole('heading',{name:'حققت المات.',exact:true});
  const playerTurn=page.getByRole('button',{name:'تلميح من المحرك',exact:true,disabled:false});
  // On mobile, mate hides the board pane and its hint button. Resolve both states
  // together so that transition cannot strand a separate isDisabled() lookup.
  await expect(mate.or(playerTurn)).toBeVisible();
}
async function engineMove(page:Page){const fen=await page.locator('.board').getAttribute('data-fen');return page.evaluate(async fen=>{const path='/src/lib/';const{engine}=await import(path+'engine.ts');return(await engine.search(fen,{nodes:160000})).move;},fen);}
async function finishWithEngine(page:Page){for(let i=0;i<35;i++){await waitTurn(page);if(await page.getByRole('heading',{name:'حققت المات.',exact:true}).isVisible())return;await move(page,await engineMove(page));}throw new Error('No mate reached');}

test('practical test records first decisions, handles promotion and skips, and personalizes a fresh plan',async({page})=>{
  await ready(page);await learningSection(page,'الاختبارات');await page.getByRole('button',{name:'ابدأ الاختبار العملي',exact:true}).click();
  const moves=['f5d6','h2h6','a2a7','g7g8q','g4e3','f3d4','a7a2'];
  for(let i=0;i<8;i++){
    if(i===7){await taskDetails(page);await page.getByRole('button',{name:'مش عارف، تخطّى الموقف'}).click();}else await move(page,moves[i]);
    await expect(page.getByRole('button',{name:i===7?'احفظ نتيجتي وشوف الخطة':'الموقف اللي بعده',exact:true})).toBeVisible();
    if(i===0){expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).practical)).toBeNull();await expect(page.locator('.board [data-square=d6] img')).toBeVisible();}
    await page.getByRole('button',{name:i===7?'احفظ نتيجتي وشوف الخطة':'الموقف اللي بعده',exact:true}).click();
  }
  await expect(page.getByText(/نتيجتك العملية: 7 من ٨/)).toBeVisible();
  const p=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(p.practical.answers).toHaveLength(8);expect(p.practical.answers[7]).toMatchObject({played:null,correct:false,loss:null});expect(p.skills.tactics).toEqual({successes:0,failures:0});expect(Object.values(p.plans).some((plan:any)=>plan.items.some((i:any)=>i.kind==='endgame'))).toBe(true);
  await page.reload();await learningSection(page,'الاختبارات');await expect(page.getByRole('button',{name:'أعد الاختبار العملي',exact:true})).toBeVisible();
});

test('leaving an unfinished practical test preserves the previous result and cancels engine work',async({page})=>{
  await ready(page);await learningSection(page,'الاختبارات');await page.getByRole('button',{name:'ابدأ الاختبار العملي',exact:true}).click();
  for(let i=0;i<8;i++){await taskDetails(page);await page.getByRole('button',{name:'مش عارف، تخطّى الموقف'}).click();await page.getByRole('button',{name:i===7?'احفظ نتيجتي وشوف الخطة':'الموقف اللي بعده',exact:true}).click();}
  const previous=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).practical);
  await page.getByLabel('نموذج الاختبار',{exact:true}).selectOption('A');await page.getByRole('button',{name:'أعد الاختبار العملي',exact:true}).click();await move(page,'f5d6');await page.getByRole('button',{name:'ارجع لخطتك',exact:true}).click();expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).practical)).toEqual(previous);
  await page.getByRole('navigation',{name:'التنقل الرئيسي'}).getByRole('button',{name:'تمارينك',exact:true}).click();await move(page,'e1e8');await expect(page.getByText(/نقلة قوية\. المراجعة الجاية/)).toBeVisible();
});

test('a solved motif leads to a distinct board and repeated solves cannot inflate distinct-position progress',async({page})=>{
  await ready(page);await page.getByRole('navigation',{name:'التنقل الرئيسي'}).getByRole('button',{name:'تمارينك',exact:true}).click();await page.getByRole('button',{name:/هجوم مزدوج/}).click();await move(page,'f5e7');await expect(page.getByText(/نقلة قوية\. المراجعة الجاية/)).toBeVisible();const original=await page.locator('.board').getAttribute('data-fen');
  await page.getByRole('button',{name:'جرّب نفس الفكرة في موقف جديد',exact:true}).click();expect(await page.locator('.board').getAttribute('data-fen')).not.toBe(original);
  for(let run=0;run<2;run++){
    await move(page,'f4e6');await expect(page.getByText(/^كمّل الحساب\. خلصت 1 من 2/)).toBeVisible();await move(page,'e6d4');await expect(page.getByText(/نقلة قوية\. المراجعة الجاية/)).toBeVisible();await expect(page.locator('.transfer-prompt')).toContainText('في 1 من 15 مواقف');
    if(run===0)await page.getByRole('button',{name:'أعد التمرين من البداية',exact:true}).click();
  }
  await page.getByRole('button',{name:'جرّب نفس الفكرة في موقف جديد',exact:true}).click();await expect(page.locator('.practice-heading h2')).toContainText('2');
});

test('a complete queen ending reaches actual mate and saves one clean result and a valid PGN',async({page})=>{
  await library(page);await start(page,'الوزير: من الوسط للمات');await finishWithEngine(page);
  const p=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(p.endgames['queen-full']).toMatchObject({attempts:1,wins:1,cleanWins:1});expect(p.endgameRun.finished).toBe(true);expect(p.endgameRun.pgn).toContain('1-0');expect(p.skills.endgame.successes).toBe(0);
  await page.getByRole('button',{name:'اقلب الرقعة',exact:true}).click();expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).endgames['queen-full'].attempts)).toBe(1);
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'نزّل النهاية PGN',exact:true}).click();expect((await download).suggestedFilename()).toBe('naqlah-endgame-queen-full.pgn');
});

test('hints and undo remain assisted after reload and a saved ending resumes at the right turn',async({page})=>{
  await library(page);await start(page,'الوزير: اقفل الحصار');await page.getByRole('button',{name:'تلميح من المحرك',exact:true}).click();await expect(page.getByText('محاولة بمساعدة',{exact:true})).toBeVisible();await move(page,'d5g5');await waitTurn(page);await page.getByRole('button',{name:'ارجع دورًا للتعلّم',exact:true}).click();await expect(page.locator('.endgame-history span')).toHaveCount(0);await move(page,'d5g5');await waitTurn(page);const before=await page.locator('.board').getAttribute('data-fen');
  await page.reload();await learningSection(page,'الاختبارات');await page.getByRole('button',{name:'تدرّب على نهاية كاملة',exact:true}).click();await page.getByRole('button',{name:'كمّل النهاية المحفوظة',exact:true}).click();await expect(page.locator('.board')).toHaveAttribute('data-fen',before!);await expect(page.getByText('محاولة بمساعدة',{exact:true})).toBeVisible();await finishWithEngine(page);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).endgames['queen-close'])).toMatchObject({attempts:1,wins:1,cleanWins:0});
});

test('losing the queen ends in a draw and cannot be recorded as mate',async({page})=>{
  await library(page);await start(page,'الوزير: اقفل الحصار');await move(page,'d5g8');await expect(page.getByRole('heading',{name:'راجع النهاية وجرّب تاني.',exact:true})).toBeVisible();await expect(page.getByRole('status').filter({hasText:'مادة غير كافية'})).toBeVisible();
  const p=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(p.endgames['queen-close']).toMatchObject({attempts:1,wins:0,cleanWins:0});expect(p.endgameRun.pgn).toContain('1/2-1/2');
});

test('practical and full-ending boards fit a small phone and black-side play completes correctly',async({page})=>{
  await page.setViewportSize({width:320,height:812});await ready(page);await learningSection(page,'الاختبارات');await page.getByRole('button',{name:'ابدأ الاختبار العملي',exact:true}).click();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.getByRole('button',{name:'ارجع لخطتك',exact:true}).click();await learningSection(page,'الاختبارات');await page.getByRole('button',{name:'تدرّب على نهاية كاملة',exact:true}).click();await start(page,'الوزير بالأسود');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await finishWithEngine(page);const p=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(p.endgames['queen-black'].cleanWins).toBe(1);expect(p.endgameRun.pgn).toContain('0-1');
});

test('all transfer and assessment targets are supported by Stockfish, and every full ending has a mating continuation',async({page})=>{
  test.setTimeout(240000);await ready(page);
  const results=await page.evaluate(async()=>{const path='/src/lib/';const{engine}=await import(path+'engine.ts');const{transferPuzzles,practicalForms,practicalSettings}=await import(path+'transfer.ts');const{endgameDrills}=await import(path+'endgames.ts');const{scoreValue,playUci}=await import(path+'analysis.ts');const chessPath='/node_modules/.vite/deps/';const{Chess}=await import(chessPath+'chess__js.js');const losses=[];for(const {task,nodes} of [...transferPuzzles.map((task:any)=>({task,nodes:160000})),...Object.entries(practicalForms).flatMap(([form,tasks])=>(tasks as any[]).map((task:any)=>({task,nodes:practicalSettings[form as keyof typeof practicalSettings].nodes})))]){const best=await engine.search(task.fen,{nodes});const actual=task.solution===best.move?best:await engine.search(task.fen,{nodes,move:task.solution});losses.push({id:task.id,loss:Math.max(0,scoreValue(best.score)-scoreValue(actual.score))});}const endings=[];for(const drill of endgameDrills){const game=new Chess(drill.fen);while(!game.isGameOver()&&game.history().length<80){const r=await engine.search(game.fen(),{nodes:160000});playUci(game,r.move);}endings.push({id:drill.id,mate:game.isCheckmate(),winner:game.turn()!==drill.color});}return{losses,endings};});for(const r of results.losses)expect(r.loss,r.id).toBeLessThanOrEqual(30);for(const r of results.endings){expect(r.mate,r.id).toBe(true);expect(r.winner,r.id).toBe(true);}
});
