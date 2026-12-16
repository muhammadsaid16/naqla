import {learningSection,taskDetails} from './navigation';
import { test, expect, type Page } from '@playwright/test';

async function start(page: Page, form: 'D'|'E') {
  await page.goto('/#learn');
  await expect(page.getByText('المحرك جاهز', {exact:true})).toBeVisible();
  await learningSection(page,'الاختبارات');await page.locator('#practical-form').selectOption(form);
  await page.getByRole('button', {name:/^(ابدأ|أعد) الاختبار العملي$/}).click();
  await expect(page.getByRole('heading', {name:'كمّل السلسلة ضد Stockfish',exact:true})).toBeVisible();
}
async function move(page: Page, uci: string) {
  await page.locator(`[data-square=${uci.slice(0,2)}]`).click();
  await page.locator(`[data-square=${uci.slice(2,4)}]`).click();
  if (uci[4]) await page.getByRole('button',{name:'ترقية إلى '+({q:'وزير',r:'رخ',b:'فيل',n:'حصان'}[uci[4]]),exact:true}).click();
}
async function bestMove(page: Page, form: 'D'|'E') {
  const fen=await page.locator('.practical-test .board').getAttribute('data-fen');
  return page.evaluate(async ({fen,form})=>{
    const path='/src/lib/';
    const {engine}=await import(path+'engine.ts');const {practicalSettings}=await import(path+'transfer.ts');
    return (await engine.search(fen,{nodes:practicalSettings[form].nodes})).move;
  },{fen,form});
}
async function saveAfterFirst(page: Page) {
  for (let index=0;index<8;index++) {
    if(index){await taskDetails(page);await page.getByRole('button',{name:'مش عارف، تخطّى الموقف',exact:true}).click();}
    await page.getByRole('button',{name:index===7?'احفظ نتيجتي وشوف الخطة':'الموقف اللي بعده',exact:true}).click();
  }
  await expect(page.getByText(/آخر تحدي:/)).toBeVisible();
}

test('advanced assessment needs three real decisions, persists the full line and leaves the basic score intact', async ({page})=>{
  await page.goto('/#learn');
  await page.evaluate(async()=>{
    const path='/src/lib/';const {freshProgress}=await import(path+'progress.ts');const {recordPractical}=await import(path+'learning.ts');const {practicalForms}=await import(path+'transfer.ts');
    const progress=recordPractical(freshProgress(),{form:'A',at:Date.now()-1000,answers:practicalForms.A.map((p:any)=>({taskId:p.id,skill:p.skill,played:p.solution,correct:true,loss:0}))});
    localStorage.setItem('naqlah:progress:v1',JSON.stringify(progress));
  });
  await page.reload();
  await start(page,'D');
  for(let count=1;count<=3;count++) {
    await move(page,await bestMove(page,'D'));
    await expect(page.locator('.practical-test .sequence-status')).toContainText(`${count} / 3`);
    if(count<3) {
      await expect(page.getByText('سلسلة كاملة وصحيحة.',{exact:true})).toHaveCount(0);
      await expect(page.getByRole('button',{name:'الموقف اللي بعده',exact:true})).toHaveCount(0);
    }
  }
  await expect(page.getByText('سلسلة كاملة وصحيحة.',{exact:true})).toBeVisible();
  await saveAfterFirst(page);
  const progress=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(progress.practical.form).toBe('A');expect(progress.practical.answers.every((a:any)=>a.correct)).toBe(true);
  expect(progress.practicalHistory.at(-1).answers[0]).toMatchObject({correct:true,loss:0});
  expect(progress.practicalHistory.at(-1).answers[0].steps).toHaveLength(3);
  expect(progress.practicalHistory.at(-1).answers.filter((a:any)=>a.correct)).toHaveLength(1);
  await page.reload();await learningSection(page,'الاختبارات');await expect(page.getByText(/آخر تحدي: D · متقدم · 1 من ٨/)).toBeVisible();
  await expect(page.locator('.storage-notice')).toHaveCount(0);
});

test('a real mistake on the second decision cannot earn credit for a good first move',async({page})=>{
  await start(page,'D');await move(page,await bestMove(page,'D'));
  await expect(page.locator('.sequence-status')).toContainText('1 / 3');
  const fen=await page.locator('.board').getAttribute('data-fen');
  const wrong=await page.evaluate(async fen=>{
    const path='/src/lib/';const {engine}=await import(path+'engine.ts');const {scoreValue}=await import(path+'analysis.ts');
    const chessPath='/node_modules/.vite/deps/';const {Chess}=await import(chessPath+'chess__js.js');const game=new Chess(fen);
    const best=await engine.search(fen,{nodes:400000});
    for(const m of game.moves({verbose:true}).reverse()){
      const move=m.from+m.to+(m.promotion??'');const actual=await engine.search(fen,{nodes:400000,move});
      if(best.score.kind==='mate'&&best.score.value>0&&actual.score.kind==='mate'&&actual.score.value>0)continue;
      if(scoreValue(best.score)-scoreValue(actual.score)>100)return move;
    }
    throw new Error('No verified losing alternative.');
  },fen);
  await move(page,wrong);await expect(page.getByText('السلسلة دي محتاجة مراجعة.',{exact:true})).toBeVisible();
  await saveAfterFirst(page);
  const answer=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).practicalHistory.at(-1).answers[0]);
  expect(answer.correct).toBe(false);expect(answer.steps).toHaveLength(2);expect(answer.steps[0].loss).toBeLessThanOrEqual(30);expect(answer.loss).toBeGreaterThan(30);
});

test('expert tests fit a small phone, and skipping after a correct decision saves an incomplete attempt',async({page})=>{
  await page.setViewportSize({width:320,height:812});await start(page,'E');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await move(page,await bestMove(page,'E'));await expect(page.locator('.sequence-status')).toContainText('1 / 3');
  await taskDetails(page);await page.getByRole('button',{name:'مش عارف، تخطّى الموقف',exact:true}).click();
  await expect(page.getByText('السلسلة دي محتاجة مراجعة.',{exact:true})).toBeVisible();
  await saveAfterFirst(page);
  const progress=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(progress.practical).toBeNull();expect(progress.practicalHistory.at(-1).form).toBe('E');
  expect(progress.practicalHistory.at(-1).answers[0]).toMatchObject({correct:false,skipped:true,loss:0});
  expect(progress.practicalHistory.at(-1).answers[0].steps).toHaveLength(1);
  await page.reload();await learningSection(page,'الاختبارات');await expect(page.getByText(/آخر تحدي: E · خبير · 0 من ٨/)).toBeVisible();
  await expect(page.locator('.storage-notice')).toHaveCount(0);
});
