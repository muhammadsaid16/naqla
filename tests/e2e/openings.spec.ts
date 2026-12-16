import {progressSection} from './navigation';
import { test, expect, type Page } from '@playwright/test';

async function library(page: Page) { await page.goto('/#openings'); await expect(page.getByRole('heading', { name: 'افهم البداية. وابني عليها.' })).toBeVisible(); }
async function open(page: Page, name: string, mode: 'learn' | 'train' = 'learn') {
  const card = page.locator('.opening-card').filter({ has: page.getByRole('heading', { name, exact: true }) });
  await card.getByRole('button', { name: mode === 'learn' ? 'افهم الافتتاح' : 'اختبر نفسك', exact: true }).click();
}
async function move(page: Page, uci: string) { await page.locator(`[data-square=${uci.slice(0, 2)}]`).click(); await page.locator(`[data-square=${uci.slice(2, 4)}]`).click(); }
async function ply(page: Page, value: number) { await expect(page.getByRole('progressbar', { name: 'تقدم خط الافتتاح' })).toHaveAttribute('aria-valuenow', String(value)); }
const italian = ['e2e4', 'g1f3', 'f1c4', 'd2d3', 'c2c3', 'e1g1'];
async function playItalian(page: Page) { for (const [i, uci] of italian.entries()) { await move(page, uci); await ply(page, (i + 1) * 2); } }

test('opening library has searchable white and black courses and empty-state recovery', async ({ page }) => {
  await library(page); await expect(page.locator('.opening-card')).toHaveCount(7);
  await page.getByRole('button', { name: 'بالأسود', exact: true }).click();
  await expect(page.locator('.opening-card')).toHaveCount(3);
  await page.getByRole('searchbox', { name: 'ابحث عن افتتاح' }).fill('Najdorf');
  await expect(page.locator('.opening-card')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'الدفاع الصقلي', exact: true })).toBeVisible();
  await page.getByRole('searchbox', { name: 'ابحث عن افتتاح' }).fill('غير موجود');
  await expect(page.getByText('مفيش افتتاح بالبحث ده.')).toBeVisible();
  await page.getByRole('button', { name: 'اعرض كل الافتتاحيات' }).click();
  await expect(page.locator('.opening-card')).toHaveCount(7);
});

test('guided learning explains moves, supports review, exports PGN, and persists completion', async ({ page }) => {
  await library(page); await open(page, 'الافتتاح الإيطالي');
  await page.getByRole('button', { name: 'النقلة الجاية', exact: true }).click(); await ply(page, 1);
  await expect(page.getByText('البيدق بياخد مساحة في الوسط وبيفتح الطريق للفيل والوزير.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'النقلة السابقة', exact: true }).click(); await ply(page, 0);
  for (let i = 0; i < 12; i++) await page.getByRole('button', { name: 'النقلة الجاية', exact: true }).click();
  await expect(page.getByText('فهمت شكل الخط.', { exact: true })).toBeVisible();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(stored.openings.italian.studied).toBe(true); expect(stored.openings.italian.cleanRuns).toBe(0);
  const downloaded = page.waitForEvent('download'); await page.getByRole('button', { name: 'نزّل الخط PGN' }).click();
  expect((await downloaded).suggestedFilename()).toBe('naqlah-italian.pgn');
  await page.reload(); await expect(page.locator('.opening-card').first().getByText('راجعت الدرس', { exact: true })).toBeVisible();
});

test('white-side training hides future moves, responds automatically and records a clean run once', async ({ page }) => {
  await library(page); await open(page, 'الافتتاح الإيطالي', 'train');
  await expect(page.locator('.opening-notation button')).toHaveCount(0);
  await playItalian(page);
  await expect(page.getByText('لعبت الخط من غير مساعدة.', { exact: true })).toBeVisible();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(stored.openings.italian.attempts).toBe(1); expect(stored.openings.italian.cleanRuns).toBe(1);
  await page.getByRole('button', { name: 'اقلب الرقعة' }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!).openings.italian.attempts)).toBe(1);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'تقدّمك', exact: true }).click();
  await progressSection(page,'نشاطي ومساري');await expect(page.getByText(/ولعبت 1 خطوط من غير مساعدة/)).toBeVisible();
});

test('legal deviations can be engine-evaluated and hints never count as independent training', async ({ page }) => {
  await library(page); await open(page, 'الافتتاح الإيطالي', 'train');
  await move(page, 'd2d4'); await ply(page, 0);
  await expect(page.getByText(/نقلة d4 قانونية، لكنها خارج خط الدرس/)).toBeVisible();
  await expect(page.getByText('المحرك جاهز', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'قيّم نقلتي بـ Stockfish' }).click();
  await expect(page.getByText(/تقييم الموقف بعد اختيارك/)).toBeVisible();
  await page.getByRole('button', { name: 'تلميح للفكرة', exact: true }).click();
  await expect(page.locator('[data-square=e2]')).toHaveClass(/hinted/);
  await playItalian(page);
  await expect(page.getByText('وصلت للنهاية. ثبّت الفكرة.', { exact: true })).toBeVisible();
  const record = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!).openings.italian);
  expect(record.attempts).toBe(1); expect(record.cleanRuns).toBe(0);
});

test('black-side training handles initial opponent move and stops stale replies after switching mode', async ({ page }) => {
  await library(page); await open(page, 'الدفاع الصقلي', 'train');
  await page.getByRole('button', { name: 'افهم الخط', exact: true }).click();
  await page.waitForTimeout(800); await ply(page, 0);
  await page.getByRole('button', { name: 'اختبر نفسك', exact: true }).click(); await ply(page, 1);
  for (const [i, uci] of ['c7c5', 'd7d6', 'c5d4', 'g8f6', 'a7a6'].entries()) {
    await move(page, uci); await ply(page, i === 4 ? 10 : (i + 1) * 2 + 1);
  }
  await expect(page.getByText('لعبت الخط من غير مساعدة.', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!).openings.sicilian.cleanRuns)).toBe(1);
});

test('opening navigation and lessons fit a small phone and preserve existing progress', async ({ page }) => {
  await page.addInitScript(() => {
    const legacy = { version: 1, puzzles: [], reviews: [], schedules: {}, skills: { tactics: { successes: 8, failures: 3 }, safety: { successes: 0, failures: 0 }, calculation: { successes: 0, failures: 0 }, endgame: { successes: 0, failures: 0 } }, sessions: ['2026-12-14'] };
    localStorage.setItem('naqlah:progress:v1', JSON.stringify(legacy));
  });
  await page.setViewportSize({ width: 375, height: 812 }); await library(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الافتتاحيات', exact: true })).toBeVisible();
  await open(page, 'نظام لندن');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'النقلة الجاية', exact: true }).click(); await ply(page, 1);
  const p = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(p.skills.tactics.successes).toBe(8); expect(p.openings).toEqual({});
});
