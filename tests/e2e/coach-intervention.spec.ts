import {test,expect,type Page} from '@playwright/test';
import {Chess} from 'chess.js';

const startFen='3rk3/8/8/8/8/8/4P3/3QK3 w - - 0 1';
async function saved(page:Page){return page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!));}
async function move(page:Page,uci:string){await page.locator(`[data-square=${uci.slice(0,2)}]`).click();await page.locator(`[data-square=${uci.slice(2,4)}]`).click();}
async function pauseOnMistake(page:Page){
 await page.addInitScript(fen=>{if(!localStorage.getItem('naqlah:game:v1'))localStorage.setItem('naqlah:game:v1',JSON.stringify({started:true,mode:'coach',assistance:'auto',pgn:`[SetUp "1"]\n[FEN "${fen}"]\n\n*`,color:'w',level:0,reviews:[]}));},startFen);
 await page.goto('/#play/game');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();await move(page,'d1d4');
 const panel=page.locator('.coach-intervention');await expect(panel).toBeVisible();await expect(panel.getByRole('button',{name:'ارجع وجرّب نقلة تانية',exact:true})).toBeInViewport();await expect(panel.getByRole('button',{name:'كمّل المباراة',exact:true})).toBeInViewport();
 await expect(panel.getByRole('button',{name:'ارجع وجرّب نقلة تانية',exact:true})).toBeEnabled();const data=await saved(page),game=new Chess();game.loadPgn(data.pgn);expect(game.history()).toEqual(['Qd4']);expect(data.reviews.at(-1).loss).toBeGreaterThanOrEqual(60);expect(data.reviews.at(-1).stable).toBe(true);
 await page.screenshot({path:`artifacts/coach-choice-${page.viewportSize()!.width}.png`});
 await expect(page.locator('.grade-badge')).toHaveCount(1);await expect(page.locator('.move-mark')).toHaveCount(1);await expect(page.locator('.brilliant-moment,.brilliant-caption')).toHaveCount(0);
 return panel;
}

for(const mobile of [false,true]){
 test(`${mobile?'phone':'desktop'} coach lets the learner take back the mistake and choose another move`,async({page})=>{
  await page.setViewportSize(mobile?{width:390,height:844}:{width:1440,height:960});
  const panel=await pauseOnMistake(page);await panel.getByRole('button',{name:'ارجع وجرّب نقلة تانية',exact:true}).click();
  await expect(panel).toHaveCount(0);await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',startFen);await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();
  await expect.poll(async()=>{const game=new Chess();game.loadPgn((await saved(page)).pgn);return game.history().length;}).toBe(0);
  const data=await saved(page);expect(data.assisted).toBe(true);expect(data.reviews).toEqual([]);expect(data.comments.every((c:{ply:number})=>c.ply===0)).toBe(true);
  // The same position is playable immediately, including after a cold component mount.
  await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',startFen);
  await page.locator('[data-square=d1]').click();await expect(page.locator('[data-square=d1]')).toHaveAttribute('aria-pressed','true');await expect(page.locator('[data-square=c1] .move-dot')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
}

test('continuing after exploring the coach explanation keeps the move and plays one real engine reply',async({page})=>{
 await page.setViewportSize({width:1440,height:960});const panel=await pauseOnMistake(page);
 const position=await page.locator('.board').getAttribute('data-fen');await page.getByRole('button',{name:'افتح مراجعة النقلات',exact:true}).click();await page.getByRole('button',{name:'افهم النقلة',exact:true}).click();await page.getByRole('button',{name:'ورّيني الفكرة على الرقعة',exact:true}).click();await expect(page.locator('.board-arrows')).toBeVisible();
 // Continuing must leave the explanation and return to the live position as well.
 await panel.getByRole('button',{name:'كمّل المباراة',exact:true}).click();await expect(panel).toHaveCount(0);await expect(page.locator('.history-move')).toHaveCount(2);await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();await expect(page.locator('.board-arrows')).toHaveCount(0);
 const game=new Chess();game.loadPgn((await saved(page)).pgn);expect(game.history()[0]).toBe('Qd4');expect(game.history()).toHaveLength(2);expect(game.turn()).toBe('w');await expect(page.locator('.board')).toHaveAttribute('data-fen',game.fen());expect(game.fen()).not.toBe(position);
});
