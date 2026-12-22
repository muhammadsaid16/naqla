import {test,expect,type Page} from '@playwright/test';

const ready=async(page:Page)=>expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
test('real coach compares the played and best branches in the existing explanation panel',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    if(!localStorage.getItem('naqlah:game:v1'))localStorage.setItem('naqlah:game:v1',JSON.stringify({started:true,mode:'coach',assistance:'auto',color:'w',level:0,reviews:[],pgn:'[SetUp "1"]\n[FEN "3r2k1/7p/8/8/8/8/4Q2P/4K3 w - - 0 20"]\n\n*'}));
  });
  await page.goto('/#play/game');await ready(page);
  await page.locator('[data-square=e2]').click();await page.locator('[data-square=d2]').click();
  await expect(page.locator('.coach-intervention')).toBeVisible();
  await page.getByRole('button',{name:'افتح مراجعة النقلات',exact:true}).click();await page.getByRole('button',{name:'افهم النقلة',exact:true}).click();
  const explanation=page.locator('.explanation');
  await expect(explanation).toContainText('نقلتك:');await expect(explanation).toContainText('الخصم Rxd2');
  await expect(explanation).toContainText('اختيار المحرك:');await expect(explanation).toContainText('بعد نفس عدد النقلات');
  const review=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!).reviews.at(-1));
  expect(review.alternatives.length).toBeGreaterThan(0);expect(review.assisted).toBe(false);expect(review.stable).toBe(true);
  expect(errors).toEqual([]);
});

test('the real engine accepts two different mating solutions in a generated exercise',async({page})=>{
  await page.goto('/');await ready(page);
  const result=await page.evaluate(async()=>{
    const enginePath='/src/lib/engine.ts',qualityPath='/src/lib/puzzle-quality.ts';
    const {engine}=await import(enginePath),{checkGeneratedAttempt}=await import(qualityPath);
    const fen='6k1/5ppp/8/8/8/8/5PPP/R3R1K1 w - - 0 1';
    const puzzle={id:'game-multiple',fen,solution:'e1e8',line:['e1e8'],title:'مات',description:'اختار نقلة قوية',skill:'tactics',source:'game',createdAt:0};
    const first=await checkGeneratedAttempt(engine,puzzle,fen,'e1e8',{nodes:240000});
    const second=await checkGeneratedAttempt(engine,puzzle,fen,'a1a8',{nodes:240000});
    return {first:first.losses,second:second.losses};
  });
  expect(result).toEqual({first:[0],second:[0]});
});

test('independent pattern evidence selects a specific coach focus and survives reload',async({page})=>{
  await page.goto('/');await ready(page);
  await page.evaluate(async()=>{
    const progressPath='/src/lib/progress.ts',transferPath='/src/lib/transfer.ts',profilePath='/src/lib/weakness-profile.ts';
    const {freshProgress,recordAttempt}=await import(progressPath),{transferPuzzles}=await import(transferPath),{puzzlePattern}=await import(profilePath);
    let progress=freshProgress();
    for(const puzzle of transferPuzzles.filter((p:any)=>puzzlePattern(p)==='fork').slice(0,3))progress=recordAttempt(progress,puzzle,false,false);
    localStorage.setItem('naqlah:progress:v1',JSON.stringify(progress));
  });
  await page.goto('/#learn');await page.reload();await ready(page);
  await expect(page.locator('.coach-overview .title-2')).toHaveText('الهجوم المزدوج');
  await expect(page.locator('.coach-overview')).toContainText('3 مواقف مختلفة');
  await page.getByRole('button',{name:'ابدأ جلستي مع المدرب',exact:true}).click();
  await expect(page.locator('.coach-exercise')).toContainText('تركيز على الهجوم المزدوج');
});

test('a real practice success saves FSRS memory once and restores it without another update',async({page})=>{
  await page.goto('/#practice');await ready(page);await page.getByRole('button',{name:/الصف الأخير/}).click();
  await page.locator('[data-square=e1]').click();await page.locator('[data-square=e8]').click();
  await expect(page.getByText('نقلة قوية. المراجعة الجاية اتحددت حسب سجلّك في التمرين.',{exact:true})).toBeVisible();
  const memory=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).schedules['mate-back-rank'].memory);
  expect(memory.version).toBe(1);expect(memory.reps).toBe(1);expect(memory.stability).toBeGreaterThan(0);
  await page.reload();await ready(page);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).schedules['mate-back-rank'].memory)).toEqual(memory);
});
