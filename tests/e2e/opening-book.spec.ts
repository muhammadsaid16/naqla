import {test,expect} from '@playwright/test';

for(const phone of [false,true])test(`${phone?'phone':'desktop'} real opening move shows Book on the piece, card and history and retains engine evidence`,async({page})=>{
 await page.setViewportSize(phone?{width:390,height:844}:{width:1440,height:960});await page.goto('/#play/game');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
 await page.locator('[data-square=e2]').click();await page.locator('[data-square=e4]').click();await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();
 const mark=page.locator('[data-square=e4] .board-move-grade[data-grade=book]');await expect(mark).toBeVisible();await expect(mark.locator('svg')).toHaveCount(1);await expect(mark).toHaveCSS('color','rgb(255, 255, 255)');await expect(mark).toHaveAttribute('aria-label',/Book/);
 if(phone)await page.getByRole('button',{name:'تعليقات مدربي',exact:true}).click();
 await expect(page.locator('.coach-column .grade-badge[data-grade=book]')).toHaveText('Book');await expect(page.getByRole('heading',{name:'نقلة من كتاب الافتتاحيات.',exact:true})).toBeVisible();await expect(page.locator('.history-list .move-mark[data-grade=book] svg')).toHaveCount(1);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!));expect(['best','good']).toContain(saved.reviews[0].grade);expect(saved.reviews[0].best.depth).toBeGreaterThan(0);expect(saved.comments.some((comment:{kind:string})=>comment.kind==='book')).toBe(true);
 if(phone)await page.getByRole('button',{name:'الرقعة',exact:true}).click();await page.screenshot({path:`artifacts/opening-book-${phone?'phone':'desktop'}.png`});
 // Existing saved reviews derive the same book icon after reload; regular bot play still conceals grades.
 await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();await expect(mark).toBeVisible();
 await page.evaluate(()=>{const saved=JSON.parse(localStorage.getItem('naqlah:game:v1')!);saved.mode='bots';localStorage.setItem('naqlah:game:v1',JSON.stringify(saved));});await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();await expect(page.locator('[data-grade=book]')).toHaveCount(0);
 if(phone)await page.getByRole('button',{name:'تحليل نقلتي',exact:true}).click();else await page.getByRole('button',{name:'المراجعة',exact:true}).click();
 await expect(page.locator('.coach-column .grade-badge[data-grade=book]')).toHaveCount(1);await expect(mark).toHaveCount(1);
});
