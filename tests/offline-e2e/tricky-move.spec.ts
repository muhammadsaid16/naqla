import {test,expect} from '@playwright/test';
import {Chess} from 'chess.js';
import {readFileSync} from 'node:fs';
const recorded=JSON.parse(readFileSync(new URL('../fixtures/tricky-review.json',import.meta.url),'utf8'));

test('a cold offline coach computes a new Tricky annotation and retains it after reloading',async({page,context})=>{
  await page.goto('/');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'التطبيق والتعلم أوفلاين',exact:true}).click();
  await page.getByRole('button',{name:'نزّل الدروس وStockfish للأوفلاين',exact:true}).click();
  await expect(page.getByText(/نسخة أوفلاين كاملة محفوظة/)).toBeVisible();
  await page.evaluate(({pgn,color})=>localStorage.setItem('naqlah:game:v1',JSON.stringify({started:true,mode:'coach',assistance:'auto',color,level:0,reviews:[],pgn})),{pgn:new Chess(recorded.fen).pgn(),color:recorded.color});
  await page.close();await context.setOffline(true);
  const cold=await context.newPage(),errors:string[]=[];cold.on('pageerror',e=>errors.push(e.message));
  await cold.goto('/#play/game');await expect(cold.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await cold.locator(`[data-square=${recorded.played.slice(0,2)}]`).click();await cold.locator(`[data-square=${recorded.played.slice(2,4)}]`).click();
  await expect(cold.locator('.grade-badge[data-grade=tricky]')).toHaveText('!?Tricky');
  await expect(cold.locator('.history-list .move-mark[data-grade=tricky]')).toHaveCount(1);
  await expect(cold.locator('.coach-bubble[data-kind=tricky]')).toBeVisible();
  const review=await cold.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!).reviews.at(-1));
  expect(review.tricky.version).toBe(1);expect(['good','inaccuracy']).toContain(review.grade);
  await cold.reload();await expect(cold.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await expect(cold.locator('.grade-badge[data-grade=tricky]')).toHaveText('!?Tricky');
  expect(errors).toEqual([]);
});
