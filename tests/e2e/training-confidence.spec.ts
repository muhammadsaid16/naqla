import { test, expect } from '@playwright/test';

test('an untrusted practice search records no mastery and a later verified attempt still works', async ({page}) => {
  await page.goto('/#practice');
  await expect(page.getByText('المحرك جاهز', {exact: true})).toBeVisible();
  await page.getByRole('button', {name: /الصف الأخير/}).click();
  await page.evaluate(async () => {
    const path = '/src/lib/engine.ts';
    const {engine} = await import(path);
    const search = engine.search.bind(engine);
    // Exercise the real worker, but simulate a device returning insufficient search evidence.
    engine.search = async (fen: string, options: object) => ({
      ...await search(fen, {...options, nodes: 1000, movetime: 100}), depth: 1, nodes: 1, score: {kind: 'cp', value: 0},
    });
  });
  await page.locator('[data-square=e1]').click();await page.locator('[data-square=e8]').click();
  await expect(page.getByRole('alert')).toContainText('التحليل لسه غير كافي');
  const ungraded = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(ungraded.skills.tactics.successes).toBe(0);
  expect(ungraded.skills.tactics.failures).toBe(0);
  expect(ungraded.schedules['mate-back-rank']).toBeUndefined();
  await page.reload();await expect(page.getByText('المحرك جاهز', {exact: true})).toBeVisible();
  await page.getByRole('button', {name: /الصف الأخير/}).click();
  await page.locator('[data-square=e1]').click();await page.locator('[data-square=e8]').click();
  await expect(page.getByText('نقلة قوية. المراجعة الجاية اتحددت حسب سجلّك في التمرين.', {exact: true})).toBeVisible();
  const verified = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(verified.schedules['mate-back-rank']).toMatchObject({attempts: 1, successes: 1});
  expect(verified.skills.tactics.ratedAttempts).toBe(1);
});
