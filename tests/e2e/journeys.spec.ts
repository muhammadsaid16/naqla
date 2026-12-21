import { test, expect, type Page } from '@playwright/test';

async function ready(page: Page, hash = '#play/game') {
  await page.goto('/' + hash);
  await expect(page.getByText('المحرك جاهز', { exact: true })).toBeVisible();
}
async function move(page: Page, from: string, to: string) {
  await page.locator(`[data-square="${from}"]`).click();
  await page.locator(`[data-square="${to}"]`).click();
}
async function gamePly(page: Page, count: number) {
  await expect.poll(() => page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('naqlah:game:v1') ?? 'null');
    return saved?.pgn?.replace(/\[[^\]]*\]/g, '').trim().split(/\s+/).filter((m: string) => !/^\d+\./.test(m) && m !== '*').length ?? 0;
  })).toBe(count);
}

test('plays a legal turn, gives grounded feedback, and resumes after reload', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await ready(page); expect(await page.evaluate(() => scrollY)).toBe(0);
  await move(page, 'e2', 'e4'); await gamePly(page, 2);
  await expect(page.getByRole('button', { name: 'تلميح صغير', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'افهم النقلة', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'افهم النقلة', exact: true }).click();
  await expect(page.getByText('الفكرة على الرقعة', { exact: true })).toBeVisible();
  await expect(page.getByText('اختيار المحرك', { exact: true })).toBeVisible();
  await page.locator('.variation button').first().click();
  await expect(page.getByRole('button', { name: 'ارجع للمباراة' })).toBeVisible();
  await page.getByRole('button', { name: 'ارجع للمباراة' }).click();
  await page.reload(); await expect(page.getByText('المحرك جاهز', { exact: true })).toBeVisible();
  await gamePly(page, 2); await expect(page.locator('.history-move')).toHaveCount(2);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(stored.reviews).toHaveLength(1); expect(errors).toEqual([]);
});

test('new black games trigger the opening move, including restarting as black', async ({ page }) => {
  await ready(page);
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'مباراة جديدة', exact: true }).click();
    await page.getByRole('button', { name: 'الأسود', exact: true }).click();
    await page.getByRole('button', { name: 'ابدأ المباراة', exact: true }).click();
    await gamePly(page, 1);
    await expect(page.getByText('دورك دلوقتي', { exact: true })).toBeVisible();
  }
});

test('a verified game mistake becomes a playable personal exercise', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('naqlah:game:v1', JSON.stringify({ pgn: '[SetUp "1"]\n[FEN "6k1/5ppp/8/8/4q3/8/4RPPP/6K1 w - - 0 1"]\n\n*', color: 'w', level: 6, reviews: [] }));
  });
  await ready(page); await move(page, 'g1', 'f1');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!).puzzles.length)).toBe(1);
  const exercise = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!).puzzles[0]);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: /تمارينك/ }).click();
  // Adaptive practice may start with a different difficulty; select the saved personal exercise.
  await page.locator('.puzzle-item').filter({ hasText: exercise.title }).click();
  await expect(page.getByText('من نقلاتك أنت', { exact: true })).toBeVisible();
  await expect(page.locator('.board')).toHaveAttribute('data-fen', exercise.fen);
  await move(page, 'e2', 'e4');
  const success = page.getByText('نقلة قوية. المراجعة الجاية اتحددت حسب سجلّك في التمرين.', { exact: true });
  for(let step=1;step<3;step++) {
    if(await success.isVisible()) break;
    await expect(page.getByText(new RegExp('^كمّل الحساب\\. خلصت '+step+' من'))).toBeVisible();
    const fen=await page.locator('.board').getAttribute('data-fen');
    const uci=await page.evaluate(async fen=>{const path='/src/lib/';const {engine}=await import(path+'engine.ts');return(await engine.search(fen,{nodes:160000})).move;},fen);
    await move(page,uci.slice(0,2),uci.slice(2,4));
  }
  await expect(success).toBeVisible();
});

test('an independent puzzle solution raises mastery and survives reload', async ({ page }) => {
  await ready(page, '#practice');
  await page.getByRole('button', { name: /الصف الأخير/ }).click();
  await move(page, 'e1', 'e8');
  await expect(page.getByText('نقلة قوية. المراجعة الجاية اتحددت حسب سجلّك في التمرين.', { exact: true })).toBeVisible();
  const p = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(p.schedules['mate-back-rank'].successes).toBe(1);
  expect(p.skills.tactics).toMatchObject({ successes: 1, failures: 0, ratedAttempts: 1 });
  expect(p.skills.tactics.rating).toBeGreaterThan(600);
  expect(p.skills.tactics.ratingDeviation).toBeLessThan(300);
  await page.reload();
  const again = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(again.schedules['mate-back-rank'].successes).toBe(1);
  expect(again.skills.tactics).toEqual(p.skills.tactics);
});

test('a wrong attempt remains a learning failure after finding the solution', async ({ page }) => {
  await ready(page, '#practice');
  await page.getByRole('button', { name: /الصف الأخير/ }).click();
  await move(page, 'e1', 'e2');
  await expect(page.getByText(/فيه بديل أقوى/)).toBeVisible();
  await move(page, 'e1', 'e8');
  await expect(page.getByText(/وصلت للحل/)).toBeVisible();
  const p = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(p.schedules['mate-back-rank'].successes).toBe(0);
  expect(p.schedules['mate-back-rank'].attempts).toBe(1);
  expect(p.skills.tactics.failures).toBe(1);
});

test('revealing a solution schedules review and does not count as mastery', async ({ page }) => {
  await ready(page, '#practice');
  await page.getByRole('button', { name: 'اعرض الحل', exact: true }).click();
  await expect(page.getByText(/فتح الحل مش بيتحسب إتقان/)).toBeVisible();
  const p = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(p.schedules['mate-back-rank'].successes).toBe(0);
  expect(p.schedules['mate-back-rank'].due - Date.now()).toBeGreaterThan(550000);
});

test('all curated puzzle solutions are legal and supported by the real engine', async ({ page }) => {
  await ready(page, '#practice');
  const results = await page.evaluate(async () => {
    const source = '/src/lib/';
    const { engine } = await import(source + 'engine.ts');
    const { starterPuzzles } = await import(source + 'puzzles.ts');
    const out = [];
    for (const p of starterPuzzles) { const best = await engine.search(p.fen, { nodes: 160000 }); out.push({ id: p.id, expected: p.solution, actual: best.move }); }
    return out;
  });
  for (const result of results) expect(result.actual, result.id).toBe(result.expected);
});

test('keyboard movement, promotion choice, mobile layout and modal escape work', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('naqlah:game:v1', JSON.stringify({ pgn: '[SetUp "1"]\n[FEN "7k/P7/8/8/8/8/8/7K w - - 0 1"]\n\n*', color: 'w', level: 6, reviews: [] }));
  });
  await ready(page);
  await page.locator('[data-square=a7]').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'اختار قطعة الترقية' })).toBeVisible();
  await page.getByRole('button', { name: 'ترقية إلى حصان' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:game:v1')!).pgn)).toContain('a8=N');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'مباراة جديدة', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('reset, unknown routes, and local progress export have working controls', async ({ page }) => {
  await ready(page, '#missing');
  await expect(page.getByText('النقلة دي خارج الرقعة.')).toBeVisible();
  await page.getByRole('button', { name: 'ارجع للرقعة', exact: true }).click();
  await page.getByRole('button', { name: 'بياناتك وخصوصيتك', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'نزّل نسخة من تقدمك JSON' }).click();
  expect((await download).suggestedFilename()).toBe('naqlah-progress.json');
  await page.getByRole('button', { name: 'امسح سجل التدريب', exact: true }).click();
  await page.getByRole('button', { name: 'احتفظ بسجلي', exact: true }).click();
  await expect(page.getByText('بياناتك على جهازك')).toBeVisible();
});
