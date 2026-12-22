import {taskDetails,taskBoard} from './navigation';
import { test, expect, type Page } from '@playwright/test';

async function move(page: Page, uci: string, modal = false) {
  if(!modal)await taskBoard(page);
  const region = modal ? page.locator('.coach-explorer') : page.locator('.coach-exercise');
  await region.locator(`[data-square=${uci.slice(0, 2)}]`).click();
  await region.locator(`[data-square=${uci.slice(2, 4)}]`).click();
  if (uci[4]) await page.getByRole('button', { name: 'ترقية إلى ' + ({ q: 'وزير', r: 'رخ', b: 'فيل', n: 'حصان' }[uci[4]]), exact: true }).click();
}
async function start(page: Page) {
  await page.goto('/#learn'); await expect(page.getByText('المحرك جاهز', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ابدأ جلستي مع المدرب', exact: true }).click();
  await taskDetails(page);await page.getByLabel('تهديد الخصم وردّه', { exact: true }).check();
}
async function options(page: Page, modal = false, nodes = 160000) {
  const fen = await page.locator(modal ? '.coach-explorer .board' : '.coach-exercise .board').getAttribute('data-fen');
  return page.evaluate(async ({fen, nodes}) => {
    const path = '/src/lib/'; const { engine } = await import(path + 'engine.ts');
    const chessPath = '/node_modules/chess.js/dist/esm/chess.js'; const { Chess } = await import(chessPath);
    const game = new Chess(fen); const best = await engine.search(fen, { nodes });
    const moves = game.moves({ verbose: true }).map((m: { from: string; to: string; promotion?: string }) => m.from + m.to + (m.promotion ?? ''));
    return { best: best.move, other: moves.find((m: string) => m !== best.move) };
  }, {fen, nodes});
}
async function solve(page: Page) {
  const choice = await options(page); await move(page, choice.other); await taskDetails(page);
  await page.getByRole('button', {name: 'إضافة نقلة', exact: true}).click(); await move(page, choice.best);
  await taskDetails(page);await page.getByRole('button', { name: 'اختار المرشح 2', exact: true }).click();
  const needsReply = await page.getByText('النقلة أنهت الموقف؛ تقدر تراجع قرارك.', { exact: true }).count() === 0;
  if (needsReply) await move(page, (await options(page)).best);
  await taskDetails(page);await page.getByRole('button', { name: 'راجع قراري وتوقّعي', exact: true }).click();
  await expect(page.locator('.coach-dialogue .eyebrow')).toHaveText('مراجعة مدرّبك');
}
test('coach requires a committed prediction, compares candidates, checks transfer and preserves evidence on reload', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await start(page);
  await expect(page.getByRole('button', { name: 'راجع قراري وتوقّعي', exact: true })).toHaveCount(0);
  await solve(page); await expect(page.getByRole('heading', { name: 'قرار وحساب مستقلّان.', exact: true })).toBeVisible();
  let saved = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(saved.coachAttempts).toHaveLength(1); expect(saved.coachAttempts[0].prediction).toBeNull(); expect(saved.coachAttempts[0].candidateLosses).toHaveLength(2); expect(saved.practical).toBeNull();
  await page.getByRole('button', { name: 'اختبر الفهم في موقف مختلف', exact: true }).click();
  await taskDetails(page);await page.getByLabel('تهديد الخصم وردّه', { exact: true }).check(); await solve(page);
  saved = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(saved.coachAttempts).toHaveLength(2); expect(saved.coachAttempts[1].kind).toBe('transfer');
  expect(saved.coachAttempts[1].fen.split(' ').slice(0, 4)).not.toEqual(saved.coachAttempts[0].fen.split(' ').slice(0, 4));
  expect(Object.values(saved.plans).some((p: any) => p.done.includes('coach:session'))).toBe(true);
  await page.getByRole('button', { name: 'أنهِ جلسة المدرب', exact: true }).click(); await page.reload();
  await page.getByText('الأدلة وراء خطة مدرّبك', { exact: true }).click();
  await expect(page.locator('.coach-profile')).toContainText('1 توقعًا لرد الخصم');
  expect(errors).toEqual([]);
});
test('one candidate can be committed, still requires a reply, and survives reload', async ({page}) => {
  await start(page);
  const choice = await options(page);
  await move(page, choice.other);
  await taskDetails(page);
  await expect(page.locator('.coach-candidates > div')).toHaveCount(1);
  await expect(page.getByRole('button', {name:'اختار المرشح 1',exact:true})).toBeEnabled();
  await page.locator('.coach-hub').screenshot({path:'artifacts/coach-single-candidate.png'});
  await page.getByRole('button', {name:'اختار المرشح 1',exact:true}).click();
  await expect(page.getByRole('button', {name:'راجع قراري وتوقّعي',exact:true})).toBeDisabled();
  await move(page, (await options(page, false, 640000)).best);
  await taskDetails(page);
  await page.getByRole('button', {name:'راجع قراري وتوقّعي',exact:true}).click();
  const uncertain = page.getByRole('alert').filter({hasText: 'التحليل لسه غير كافي'});
  await expect(page.locator('.coach-dialogue .eyebrow').or(uncertain)).toBeVisible();
  if (await uncertain.isVisible()) {
    // A borderline prediction may change after deeper analysis; it must remain unscored.
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!).coachAttempts)).toHaveLength(0);
    await page.getByRole('button', {name:'غيّر توقع الرد',exact:true}).click();
    await move(page, (await options(page, false, 1600000)).best);
    await taskDetails(page);
    await page.getByRole('button', {name:'راجع قراري وتوقّعي',exact:true}).click();
  }
  await expect(page.locator('.coach-dialogue .eyebrow')).toHaveText('مراجعة مدرّبك');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!).coachAttempts);
  expect(saved).toHaveLength(1);
  expect(saved[0].candidates).toEqual([choice.other]);
  expect(saved[0].candidateLosses).toHaveLength(1);
  expect(saved[0].played).toBe(choice.other);
  expect(saved[0].prediction).not.toBeNull();
  await page.reload();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!).coachAttempts)).toEqual(saved);
  await expect(page.locator('.storage-notice')).toHaveCount(0);
});
test('adding an optional candidate resets the mobile board, preserves hints and never replaces a saved choice silently', async ({page}) => {
  await page.setViewportSize({width:320,height:667});
  await start(page);
  await page.getByRole('button',{name:'ساعدني بسؤال',exact:true}).click();
  const board = page.locator('.coach-exercise .board');
  const root = await board.getAttribute('data-fen');
  await move(page,'e1e7');
  await expect(board).not.toHaveAttribute('data-fen',root!);
  await expect(page.getByRole('button',{name:'إضافة نقلة',exact:true})).toBeVisible();
  const preview = await board.getAttribute('data-fen');
  await expect(board.locator('[data-square=e7]')).toHaveAttribute('aria-disabled','true');
  await page.getByRole('button',{name:'إضافة نقلة',exact:true}).click();
  await expect(board).toBeVisible();
  await expect(board).toHaveAttribute('data-fen',root!);
  const box = await board.boundingBox();expect(box!.y).toBeGreaterThanOrEqual(0);expect(box!.y+box!.height).toBeLessThanOrEqual(667);
  await taskDetails(page);
  await page.getByRole('button',{name:'إلغاء إضافة النقلة',exact:true}).click();
  await expect(board).toHaveAttribute('data-fen',preview!);
  await page.getByRole('button',{name:'إضافة نقلة',exact:true}).click();
  await move(page,'e1e7');await taskDetails(page);
  await expect(page.getByRole('alert')).toContainText('النقلة دي موجودة بالفعل');
  await expect(page.locator('.coach-candidates > div')).toHaveCount(1);
  await move(page,'e1e8');
  await expect(page.locator('.coach-candidates > div')).toHaveCount(2);
  await expect(page.locator('.coach-candidates')).toContainText('Re7');
  await expect(page.locator('.coach-candidates')).toContainText('Re8#');
  await expect(page.getByRole('button',{name:'إضافة نقلة',exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'artifacts/coach-two-candidates-mobile.png'});
  await page.getByRole('button',{name:'اختار المرشح 1',exact:true}).click();
  await expect(board).toHaveAttribute('data-fen',preview!);
  await taskDetails(page);
  await page.getByRole('button',{name:'غيّر اختيارك',exact:true}).click();
  await page.getByRole('button',{name:'حذف المرشح 1',exact:true}).click();
  await expect(page.locator('.coach-candidates > div')).toHaveCount(1);
  await expect(page.getByRole('button',{name:'إضافة نقلة',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'اختار المرشح 1',exact:true}).click();
  await page.getByRole('button',{name:'غيّر اختيارك',exact:true}).click();
  await expect(page.locator('.coach-candidates > div')).toHaveCount(1);
  await page.getByRole('button',{name:'اختار المرشح 1',exact:true}).click();
  await page.getByRole('button',{name:'راجع قراري وتوقّعي',exact:true}).click();
  await expect(page.locator('.coach-dialogue .eyebrow')).toHaveText('مراجعة مدرّبك');
  const attempt = await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).coachAttempts[0]);
  expect(attempt.candidates).toEqual(['e1e8']);expect(attempt.hintLevel).toBe(1);
  await page.locator('.coach-hub').screenshot({path:'artifacts/coach-optional-mobile.png'});
});
test('coach hints progress from a question to a piece and full reveal without awarding mastery', async ({ page }) => {
  await start(page); await page.getByRole('button', { name: 'ساعدني بسؤال', exact: true }).click();
  await expect(page.locator('.coach-exercise .inline-note')).toContainText('تلميح 1 / ٤');
  expect(await page.locator('.coach-exercise .square.hinted').count()).toBe(0);
  await page.getByRole('button', { name: 'التلميح التالي', exact: true }).click();
  await page.getByRole('button', { name: 'التلميح التالي', exact: true }).click();
  await expect(page.locator('.coach-exercise .inline-note')).toContainText('تلميح 3 / ٤');
  await page.getByRole('button', { name: 'اكشف النقلة وسجّل مساعدة', exact: true }).click();
  if (!(await page.getByText('النقلة أنهت الموقف؛ تقدر تراجع قرارك.', { exact: true }).count())) await move(page, (await options(page)).best);
  await taskDetails(page);await page.getByRole('button', { name: 'راجع قراري وتوقّعي', exact: true }).click();
  await expect(page.locator('.coach-dialogue .eyebrow')).toHaveText('مراجعة مدرّبك');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(saved.coachAttempts[0].hintLevel).toBe(4); expect(saved.skills[saved.coachAttempts[0].skill].successes).toBe(0);
  expect(saved.schedules[saved.coachAttempts[0].puzzleId].interval).toBe(0);
});
test('coach explores an alternative legally and closing it preserves the current match', async ({ page }) => {
  await start(page); await solve(page);
  await page.getByRole('button', { name: 'اسأل عن نقلتي والبدائل', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible(); await page.getByRole('button', { name: 'ليه نقلتي؟', exact: true }).click();
  const alternative = await options(page, true);
  await page.getByRole('button', { name: 'ولو لعبنا نقلة تانية؟', exact: true }).click(); await move(page, alternative.other, true);
  await expect(page.locator('.coach-explorer h3')).toContainText('لو لعبت');
  await expect(page.locator('.coach-explorer .variation button').first()).toBeVisible();
  await page.getByRole('button', { name: 'إغلاق', exact: true }).click();
  await expect(page.locator('.coach-dialogue .eyebrow')).toHaveText('مراجعة مدرّبك');
});
test('revealing and leaving a draft cannot turn the same answer into independent mastery on return',async({page})=>{
  await start(page);await page.getByRole('button',{name:'اكشف النقلة وسجّل مساعدة',exact:true}).click();
  await expect(page.locator('.coach-exercise .inline-note')).toContainText('تلميح 4');
  await page.getByRole('button',{name:'ارجع لملف المدرب',exact:true}).click();await page.reload();
  await page.getByRole('button',{name:'ابدأ جلستي مع المدرب',exact:true}).click();
  await expect(page.locator('.coach-exercise .inline-note')).toContainText('سبق استخدمت مساعدة');
  await taskDetails(page);await page.getByLabel('تهديد الخصم وردّه',{exact:true}).check();await solve(page);
  const progress=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(progress.coachAttempts).toHaveLength(1);expect(progress.coachAttempts[0].hintLevel).toBe(4);expect(progress.skills.tactics.successes).toBe(0);
});
test('small-screen coach fits at 320px and abandoning a draft records no observations', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 }); await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page); await move(page, (await options(page)).best);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('.coach-hub').screenshot({path:'artifacts/coach-mobile.png'});
  await page.getByRole('button', { name: 'ارجع لملف المدرب', exact: true }).click();
  const progress = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(progress.coachAttempts).toEqual([]); expect(progress.skills.tactics.successes).toBe(0);
  await page.getByRole('button', { name: 'ابدأ جلستي مع المدرب', exact: true }).click();
  await expect(page.locator('.coach-candidates > div')).toHaveCount(0);
});
test('a real game mistake produces a concrete lesson and opens its source in the coach', async ({page}) => {
  await page.goto('/#play/game');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  const original=await page.evaluate(async()=>{
    const path='/src/lib/';const {engine}=await import(path+'engine.ts');const {reviewMove}=await import(path+'analysis.ts');const {freshProgress,addReview}=await import(path+'progress.ts');
    const chessPath='/node_modules/chess.js/dist/esm/chess.js';const {Chess}=await import(chessPath);
    const fen='6k1/5ppp/8/8/4q3/8/4RPPP/6K1 w - - 0 1';
    const review=await reviewMove(engine,fen,'e2e3',1);const game=new Chess(fen);game.move({from:'e2',to:'e3'});
    localStorage.setItem('naqlah:progress:v1',JSON.stringify(addReview(freshProgress(),review)));
    localStorage.setItem('naqlah:game:v1',JSON.stringify({pgn:game.pgn(),color:'w',level:0,reviews:[review],resigned:true}));
    return {fen,stable:review.stable,loss:review.loss};
  });
  expect(original.stable).toBe(true);expect(original.loss).toBeGreaterThanOrEqual(60);
  await page.reload();
  await expect(page.locator('[aria-label="درس المدرب من المباراة"]')).toBeVisible();
  await page.getByRole('button',{name:'تدرّب مع المدرب على درس المباراة',exact:true}).click();
  await expect(page.locator('.coach-exercise .board')).toHaveAttribute('data-fen',original.fen);
  await expect(page.locator('.coach-task-heading')).toContainText('راجع قرارًا من لعبك');
  await page.locator('.coach-hub').screenshot({path:'artifacts/coach-desktop.png'});
});
