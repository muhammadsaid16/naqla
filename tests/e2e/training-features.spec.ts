import {learningSection,progressSection} from './navigation';
import { test, expect, type Page } from '@playwright/test';

async function ready(page: Page, hash = '#play/game') { await page.goto('/' + hash); await expect(page.getByText('المحرك جاهز', { exact: true })).toBeVisible(); }
async function move(page: Page, uci: string) { await page.locator(`[data-square=${uci.slice(0, 2)}]`).click(); await page.locator(`[data-square=${uci.slice(2, 4)}]`).click(); if (uci[4]) await page.getByRole('button', { name: 'ترقية إلى ' + ({q:'وزير',r:'رخ',b:'فيل',n:'حصان'}[uci[4]]), exact:true }).click(); }
async function engineMove(page: Page) {
  const fen = await page.locator('.game-column .board').getAttribute('data-fen');
  return page.evaluate(async fen => { const p = '/src/lib/'; const {engine} = await import(p+'engine.ts'); return (await engine.search(fen,{nodes:160000})).move; }, fen);
}
async function newGame(page: Page, scenario = '', clock = '0') {
  await page.getByRole('button', { name: 'مباراة جديدة', exact:true }).click(); await page.locator('#training-scenario').selectOption(scenario); await page.locator('#decision-clock').selectOption(clock); await page.getByRole('button', { name:'ابدأ المباراة',exact:true }).click();
}
test('a real Brilliant is archived, reviewed and exported as an actual image and playable video', async ({page}) => {
  await page.addInitScript(() => { localStorage.setItem('naqlah:game:v1',JSON.stringify({mode:'bots',pgn:'[SetUp "1"]\n[FEN "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16"]\n\n*',color:'w',level:0,reviews:[]})); });
  await ready(page); await move(page,'b3b8');await expect(page.getByRole('button',{name:'افتح مراجعة النقلات',exact:true})).toBeEnabled();await expect(page.locator('.grade-badge,.move-mark,.brilliant-moment')).toHaveCount(0);await page.getByRole('button',{name:'افتح مراجعة النقلات',exact:true}).click();await expect(page.locator('.grade-badge.brilliant')).toBeVisible();
  await page.getByRole('navigation').getByRole('button',{name:'تقدّمك',exact:true}).click();
  await progressSection(page,'أفضل نقلاتي');await page.locator('.highlight-item').first().click(); await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button',{name:'جهّز صورة للمشاركة',exact:true}).click(); await expect(page.locator('.share-preview img')).toBeVisible();
  const imageDownload=page.waitForEvent('download');await page.getByRole('button',{name:'نزّل الصورة',exact:true}).click();const image=await imageDownload;expect(image.suggestedFilename()).toBe('naqlah-move.png');
  const imageInfo=await page.locator('.share-preview img').evaluate((img:HTMLImageElement)=>({width:img.naturalWidth,height:img.naturalHeight}));expect(imageInfo).toEqual({width:960,height:1160});
  await page.getByRole('button',{name:'جهّز فيديو للمشاركة',exact:true}).click();await expect(page.locator('.share-preview video')).toBeVisible();
  await expect.poll(()=>page.locator('.share-preview video').evaluate((v:HTMLVideoElement)=>Number.isFinite(v.duration)&&v.duration>3&&v.videoWidth===960)).toBe(true);
  const file=page.waitForEvent('download');await page.getByRole('button',{name:'نزّل الفيديو',exact:true}).click();expect((await file).suggestedFilename()).toMatch(/^naqlah-move\.(mp4|webm)$/);
  await page.getByRole('button',{name:'إغلاق',exact:true}).click();await page.reload();await progressSection(page,'أفضل نقلاتي');await expect(page.locator('.highlight-item')).toHaveCount(1);
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(saved.highlights).toHaveLength(1);
});
test('calculation waits for a committed three-ply prediction and saves separate results without inflating mastery',async({page})=>{
  await ready(page,'#learn');await learningSection(page,'تدريبات إضافية');await page.getByRole('button',{name:'افتح تحدّي الحساب',exact:true}).click();
  for(const uci of ['b3b8','d7b8','d1d8']) { await move(page,uci);await expect(page.getByText('حسبت الخط كويس.',{exact:true})).toHaveCount(0); }
  await expect(page.locator('.calculation-lab .sequence-status')).toContainText('3 / 3');await page.getByRole('button',{name:'أكد حسابي',exact:true}).click();await expect(page.getByRole('heading',{name:'حسبت الخط كويس.',exact:true})).toBeVisible();
  const progress=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(progress.calculations).toHaveLength(1);expect(progress.calculations[0].losses.every((n:number)=>n<=30)).toBe(true);expect(progress.practical).toBeNull();expect(progress.skills.calculation).toEqual({successes:0,failures:0});
  await page.reload();await learningSection(page,'تدريبات إضافية');await expect(page.getByText('آخر حساب:',{exact:false})).toContainText('3 / 3');
});
test('the optional clock persists, pauses in dialogs and stops illegal late moves at expiry',async({page})=>{
  await ready(page);await page.clock.install();await newGame(page,'','180000');await expect(page.getByRole('timer')).toHaveText('3:00');
  await page.clock.fastForward(2100);await expect(page.getByRole('timer')).toHaveText('2:58');
  await page.getByRole('button',{name:'مباراة جديدة',exact:true}).click();const before=await page.getByRole('timer').textContent();await page.clock.fastForward(10000);await expect(page.getByRole('timer')).toHaveText(before!);await page.getByRole('button',{name:'إغلاق',exact:true}).click();
  await page.getByRole('button',{name:'التطبيق والتعلم أوفلاين',exact:true}).click();const paused=await page.getByRole('timer').textContent();await page.clock.fastForward(5000);await expect(page.getByRole('timer')).toHaveText(paused!);await page.getByRole('button',{name:'إغلاق',exact:true}).click();
  await page.clock.fastForward(1100);const remaining=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!).clock.remainingMs);expect(remaining).toBeLessThan(179000);expect(remaining).toBeGreaterThan(175000);
  await page.clock.fastForward(180000);await expect(page.getByRole('timer')).toHaveText('0:00');await expect(page.locator('.game-status')).toContainText('انتهى وقت تفكيرك');await page.locator('[data-square=e2]').dispatchEvent('click');await page.locator('[data-square=e4]').dispatchEvent('click');await expect(page.locator('.history-move')).toHaveCount(0);
  await page.reload();await expect(page.getByRole('timer')).toHaveText('0:00');
});
test('the draw scenario needs an actual drawn game and survives reload',async({page})=>{
  await ready(page);await newGame(page,'save-draw');await expect(page.locator('.scenario-goal')).toContainText('أنقذ التعادل');
  await page.reload();await expect(page.locator('.scenario-goal')).toContainText('أنقذ التعادل');
  for(let i=0;i<24;i++){
    if(await page.locator('.scenario-goal.success').count())break;
    await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();await move(page,await engineMove(page));
    await expect.poll(async()=>await page.getByRole('button',{name:'تلميح صغير',exact:true}).isEnabled() || await page.locator('.scenario-goal.success, .scenario-goal.retry').count()>0).toBe(true);
  }
  await expect(page.locator('.scenario-goal.success')).toContainText('تعادلًا فعليًا');
  const pgn=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!).pgn);expect(pgn).toContain('1/2-1/2');
});
test('the development scenario converts its active pieces into real checkmate',async({page})=>{
  test.setTimeout(150000);
  await ready(page);await newGame(page,'development');
  for(let i=0;i<60;i++){
    if(await page.locator('.scenario-goal.success').count())break;
    await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();await move(page,await engineMove(page));
    await expect.poll(async()=>await page.getByRole('button',{name:'تلميح صغير',exact:true}).isEnabled() || await page.locator('.scenario-goal.success, .scenario-goal.retry').count()>0).toBe(true);
  }
  await expect(page.locator('.scenario-goal.success')).toContainText('كش مات فعلي');
});
test('the exposed king goal counts six actual defensive decisions against real engine attacks',async({page})=>{
  await ready(page);await newGame(page,'exposed-king');
  for(let i=0;i<6;i++){
    await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();await move(page,await engineMove(page));
    await expect.poll(async()=>await page.getByRole('button',{name:'تلميح صغير',exact:true}).isEnabled() || await page.locator('.scenario-goal.success, .scenario-goal.retry').count()>0).toBe(true);
    if(await page.locator('.scenario-goal.success').count())break;
  }
  await expect(page.locator('.scenario-goal.success')).toContainText('ستة قرارات');
});
test('goal and calculation controls fit a small phone and leaving calculation discards an unfinished prediction',async({page})=>{
  await page.setViewportSize({width:320,height:812});await ready(page,'#learn');await learningSection(page,'تدريبات إضافية');await page.getByRole('button',{name:'افتح تحدّي الحساب',exact:true}).click();await move(page,'b3b8');await page.getByRole('button',{name:'ارجع لخطتك',exact:true}).click();await learningSection(page,'تدريبات إضافية');await page.getByRole('button',{name:'مباريات بهدف',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await expect(page.locator('#training-scenario')).toHaveValue('exposed-king');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.getByRole('button',{name:'ابدأ المباراة',exact:true}).click();await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();await expect(page.locator('.scenario-goal')).toContainText('احمِ الملك المكشوف');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
