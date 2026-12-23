import {test,expect} from '@playwright/test';
import {Chess} from 'chess.js';

test('a cold offline coach computes a strategic plan, preserves help, and rejects a corrupted saved explanation',async({page,context})=>{
  await page.goto('/');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'التطبيق والتعلم أوفلاين',exact:true}).click();
  await page.getByRole('button',{name:'نزّل الدروس وStockfish للأوفلاين',exact:true}).click();
  await expect(page.getByText(/نسخة أوفلاين كاملة محفوظة/)).toBeVisible();
  const game=new Chess('4k3/8/8/8/8/p6p/P6P/4K3 w - - 0 30');
  await context.addInitScript(pgn=>{if(!localStorage.getItem('strategic-offline-seeded')){
    localStorage.setItem('naqlah:game:v1',JSON.stringify({started:true,pgn,color:'w',mode:'coach',level:0,assistance:'request',reviews:[],comments:[]}));localStorage.setItem('strategic-offline-seeded','1');
  }},game.pgn());
  await page.close();await context.setOffline(true);
  const cold=await context.newPage(),errors:string[]=[];cold.on('pageerror',e=>errors.push(e.message));
  await cold.goto('/#play/game');await expect(cold.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await cold.locator('[data-square=e1]').click();await cold.locator('[data-square=f2]').click();
  await expect(cold.getByRole('button',{name:'افهم النقلة',exact:true})).toBeEnabled();
  await cold.getByRole('button',{name:'افهم النقلة',exact:true}).click();
  await expect(cold.locator('.explanation')).toContainText('تنشيط الملك في النهاية');
  await expect(cold.locator('.explanation')).toContainText('مثال من بحث المحرك');
  await expect.poll(()=>cold.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!).assisted)).toBe(true);
  const saved=await cold.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!));
  expect(saved.reviews.at(-1).stable).toBe(true);
  await cold.reload();await expect(cold.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await cold.getByRole('button',{name:'افهم النقلة',exact:true}).click();
  await expect(cold.locator('.explanation')).toContainText('تنشيط الملك في النهاية');
  await cold.evaluate(()=>{const key='naqlah:game:v1',game=JSON.parse(localStorage.getItem(key)!);const review=game.reviews.at(-1);review.loss=800;review.grade='blunder';review.motif.explanation='كسبت الوزير إجباريًا';localStorage.setItem(key,JSON.stringify(game));});
  await cold.reload();await expect(cold.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await expect(cold.getByRole('heading',{name:'التفسير محتاج تحقق',exact:true})).toBeVisible();
  await cold.getByRole('button',{name:'افهم النقلة',exact:true}).click();
  await expect(cold.locator('.explanation')).toContainText('بيانات التحليل الحالية مش كافية');
  await expect(cold.locator('.coach-column')).not.toContainText('كسبت الوزير إجباريًا');
  expect(errors).toEqual([]);
});
