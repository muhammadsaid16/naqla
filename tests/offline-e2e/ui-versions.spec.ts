import {test,expect} from '@playwright/test';

test('Studio home and all three comparison paths survive a cold offline load and keep a playable board',async({page,context})=>{
 await page.goto('/v1');await page.getByRole('button',{name:'التطبيق والتعلم أوفلاين',exact:true}).click();await page.getByRole('button',{name:'نزّل الدروس وStockfish للأوفلاين',exact:true}).click();await expect(page.getByText(/نسخة أوفلاين كاملة محفوظة/)).toBeVisible();
 await page.close();await context.setOffline(true);
 for(const version of ['','v1','v2','v3']){
  const offline=await context.newPage();await offline.goto(`http://127.0.0.1:4188/${version}`);await expect(offline.getByText('المحرك جاهز',{exact:true})).toBeVisible();await expect(offline.locator('.version-mode-card')).toHaveCount(8);if(!version){await expect(offline.locator('html')).toHaveCSS('color-scheme','light');await expect(offline.locator('.ui-version-switcher')).toHaveCount(0);}
  await offline.getByRole('button',{name:/استكشف الرقعة|كمّل مباراتك/,exact:true}).click();await expect(offline.locator('.game-column .board')).toBeVisible();await expect(offline.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();await offline.close();
 }
});
