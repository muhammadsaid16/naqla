import {test,expect} from '@playwright/test';
import {Chess} from 'chess.js';

test('a cold offline checkmate computes phase accuracy and retains the result after reopening',async({page,context})=>{
  await page.setViewportSize({width:320,height:812});
  await page.goto('/');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'التطبيق والتعلم أوفلاين',exact:true}).click();
  await page.getByRole('button',{name:'نزّل الدروس وStockfish للأوفلاين',exact:true}).click();
  await expect(page.getByText(/نسخة أوفلاين كاملة محفوظة/)).toBeVisible();
  const game=new Chess('7k/5Q2/6K1/8/8/8/8/8 w - - 0 1');
  await context.addInitScript(pgn=>{if(!localStorage.getItem('phase-accuracy-seeded')){
    localStorage.setItem('naqlah:game:v1',JSON.stringify({started:true,pgn,color:'w',mode:'bots',level:0,reviews:[],comments:[]}));localStorage.setItem('phase-accuracy-seeded','1');
  }},game.pgn());
  await page.close();await context.setOffline(true);
  const cold=await context.newPage(),errors:string[]=[];cold.on('pageerror',e=>errors.push(e.message));
  await cold.goto('/#play/game');await expect(cold.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await cold.locator('[data-square=f7]').click();await cold.locator('[data-square=g7]').click();
  const summary=cold.getByRole('region',{name:'دقتك حسب مراحل المباراة',exact:true});
  await expect(summary).toBeVisible();await expect(summary.locator('[data-phase=endgame] strong')).toHaveText('١٠٠٪');
  await expect(summary.locator('[data-phase=endgame]')).toContainText('١ من ١ نقلة');
  await expect(summary.locator('[data-phase=opening] strong')).toHaveText('—');
  await expect(summary.locator('[data-phase=middle]')).toContainText('لم تلعب هذه المرحلة');
  await cold.reload();await expect(cold.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await expect(summary.locator('[data-phase=endgame] strong')).toHaveText('١٠٠٪');
  expect(await cold.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
