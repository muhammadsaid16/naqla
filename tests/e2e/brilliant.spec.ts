import { test, expect } from '@playwright/test';

const opera = '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7';

for (const reduced of [false, true]) {
  test(`real Stockfish queen sacrifice celebrates once${reduced ? ' with reduced motion on mobile' : ''}`, async ({ page }) => {
    if (reduced) { await page.setViewportSize({ width: 320, height: 800 }); await page.emulateMedia({ reducedMotion: 'reduce' }); }
    await page.addInitScript(pgn => {
      // Seed only the first navigation. Reload must read the game's own persisted result.
      if (!localStorage.getItem('naqlah:game:v1')) localStorage.setItem('naqlah:game:v1', JSON.stringify({ pgn, color: 'w', level: 0, reviews: [] }));
    }, opera);
    await page.goto('/#play/game');
    await expect(page.getByText('المحرك جاهز', { exact: true })).toBeVisible();
    await page.evaluate(() => {
      const state = { found: false, animation: '', square: '' };
      Object.assign(window, { brilliantObserved: state });
      new MutationObserver(() => {
        const badge = document.querySelector('.brilliant-caption.celebrating');
        if (badge) { state.found = true; state.animation = getComputedStyle(badge).animationName; state.square = document.querySelector('.brilliant-moment')!.closest('[data-square]')!.getAttribute('data-square')!; }
      }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    });
    await page.locator('[data-square=b3]').click(); await page.locator('[data-square=b8]').click();
    await expect(page.locator('.grade-badge.brilliant')).toHaveText('!!نقلة عبقرية');
    if(reduced)await page.getByRole('button',{name:'تحليل نقلتي',exact:true}).click();
    await expect(page.getByRole('heading', { name: 'تضحية قوية، وحساب أبعد.' })).toBeVisible();
    const observed = await page.evaluate(() => (window as unknown as { brilliantObserved: { found: boolean; animation: string; square: string } }).brilliantObserved);
    expect(observed).toMatchObject({ found: true, square: 'b8', animation: reduced ? 'none' : 'brilliant-caption' });
    await expect(page.locator('.brilliant-caption')).toContainText('Qb8+');
    if(reduced)await page.getByRole('button',{name:'الرقعة',exact:true}).click();
    await expect(page.locator('[data-square=b8] img')).toHaveAttribute('src', '/pieces/bN.svg');
    await expect(page.locator('[data-square=b8] .brilliant-mark')).toHaveCount(0);
    await expect(page.locator('.brilliant-moment, .brilliant-caption')).toHaveCount(0);
    if(reduced)await page.getByRole('button',{name:'تحليل نقلتي',exact:true}).click();
    await page.getByRole('button', {name:'افهم النقلة',exact:true}).click();
    await page.locator('.variation button').first().click();
    await page.getByRole('button', {name:'ارجع للمباراة'}).click();
    await expect(page.locator('.brilliant-moment, .brilliant-caption')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.reload();
    await expect(page.getByText('المحرك جاهز', { exact: true })).toBeVisible();
    if(reduced)await page.getByRole('button',{name:'تحليل نقلتي',exact:true}).click();
    await expect(page.locator('.grade-badge.brilliant')).toBeVisible();
    if(reduced)await page.getByRole('button',{name:'الرقعة',exact:true}).click();
    await expect(page.locator('.brilliant-moment')).toHaveCount(0);
    await page.getByRole('button', { name: 'مباراة جديدة', exact: true }).click();
    await page.getByRole('button', { name: 'ابدأ المباراة', exact: true }).click();
    await page.locator('[data-square=e2]').click(); await page.locator('[data-square=e4]').click();
    await expect(page.getByRole('button', { name: 'تلميح صغير', exact: true })).toBeEnabled();
    await expect(page.locator('.grade-badge.brilliant, .brilliant-moment')).toHaveCount(0);
  });
}
