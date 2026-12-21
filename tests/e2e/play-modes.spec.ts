import {test,expect,type Page} from '@playwright/test';
import {Chess} from 'chess.js';
async function eloLabel(page:Page,rank:number):Promise<string>{return page.evaluate(async rank=>{const path='/src/lib/bots.ts';const {botEloLabel}=await import(path);return botEloLabel(rank);},rank);}
const ready=async(page:any)=>{await page.goto('/');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();};
async function move(page:any,from:string,to:string){await page.locator(`[data-square=${from}]`).click();await page.locator(`[data-square=${to}]`).click();}
test('70 bots have working categories, search, favourites and a persisted real bot game',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await ready(page);const salmaElo=await eloLabel(page,6);
 await page.getByRole('button',{name:'العب ضد بوت',exact:false}).click();await expect(page.locator('.bot-tile')).toHaveCount(70);
 await page.locator('.bot-category-list').getByRole('button',{name:'مبتدئ',exact:false}).click();await expect(page.locator('.bot-tile')).toHaveCount(15);
 await page.getByRole('searchbox',{name:'ابحث عن بوت',exact:true}).fill('سلمى');await expect(page.locator('.bot-tile')).toHaveCount(1);await expect(page.locator('.bot-tile')).toContainText(salmaElo);await expect(page.locator('.play-menu')).not.toContainText('درجة');await page.getByRole('button',{name:'ضيف سلمى لـ المفضلة',exact:true}).click();
 await page.getByRole('button',{name:'اختار سلمى',exact:true}).click();await expect(page.locator('.setup-opponent')).toContainText('سلمى');await expect(page.locator('.setup-opponent')).toContainText(salmaElo);await page.getByRole('button',{name:'ابدأ اللعب',exact:true}).click();await move(page,'e2','e4');await expect(page.locator('.history-move')).toHaveCount(2);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(saved.favoriteBots).toEqual(['bot-06']);expect(saved.matches).toHaveLength(1);expect(saved.matches[0].botId).toBe('bot-06');expect(saved.matches[0].botRank).toBe(6);
 await page.reload();await expect(page.locator('.player-row').first()).toContainText('سلمى');await expect(page.locator('.game-match-header .player-details')).toContainText(salmaElo);await expect(page.locator('.history-move')).toHaveCount(2);await page.getByRole('button',{name:'سجل المباريات',exact:true}).click();await expect(page.locator('.history-match')).toContainText(salmaElo);expect(errors).toEqual([]);
});
test('coach mode starts without a goal, records help immediately, and keeps the current match on return',async({page})=>{
 await ready(page);await page.getByRole('button',{name:'العب مع المدرب',exact:false}).click();await expect(page.locator('.match-setup')).toContainText('مفيش هدف مطلوب');await page.getByRole('button',{name:'ابدأ اللعب',exact:true}).click();await page.getByRole('button',{name:'اسأل مدربي',exact:true}).click();await expect(page.locator('.live-coach')).toContainText('المساعدة مسجلة');
 await move(page,'e2','e4');await expect(page.locator('.history-move')).toHaveCount(2);const data=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(data.matches[0].mode).toBe('coach');expect(data.matches[0].assisted).toBe(true);await page.reload();expect((await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!))).assisted).toBe(true);
});
test('a friend can play both colours offline and actual mate is archived with PGN review',async({page,context})=>{
 await ready(page);await page.getByRole('button',{name:'العب مع صديق',exact:false}).click();await page.getByRole('button',{name:'ابدأ مباراة على نفس الجهاز',exact:true}).click();await context.setOffline(true);
 for(const [from,to]of[['f2','f3'],['e7','e5'],['g2','g4'],['d8','h4']])await move(page,from,to);
 await expect(page.locator('.game-status')).toContainText('كش مات');const data=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(data.matches).toHaveLength(1);expect(data.matches[0].result).toBe('0-1');expect(data.matches[0].mode).toBe('friend');
 await page.getByRole('button',{name:'سجل المباريات',exact:true}).click();await page.locator('.history-match').click();await expect(page.locator('.match-history').getByRole('button',{name:'نزّل المباراة PGN',exact:true})).toBeVisible();await page.getByRole('button',{name:'النقلة التالية',exact:true}).last().click();await expect(page.locator('.match-history .board')).not.toHaveAttribute('data-fen',new RegExp(' w KQkq - 0 1$'));
});
test('cup and variant choices use real settings and the mobile shell has no horizontal overflow',async({page})=>{
 await page.setViewportSize({width:320,height:812});await ready(page);await page.getByRole('button',{name:'البطولات',exact:false}).click();await page.getByRole('button',{name:'ابدأ كأسًا جديدًا',exact:true}).click();await expect(page.locator('.cup-rounds li')).toHaveCount(3);await page.getByRole('button',{name:'العب الجولة 1',exact:true}).click();expect((await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!))).mode).toBe('cup');
 await page.getByRole('button',{name:'أوضاع اللعب',exact:true}).click();await page.getByRole('button',{name:'أوضاع مختلفة',exact:false}).click();await page.getByRole('button',{name:'ثلاث كشّات',exact:false}).click();await page.getByRole('button',{name:'ابدأ اللعب',exact:true}).click();expect((await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!))).variant).toBe('three-check');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('adaptive Elo follows saved results and stays consistent across phone setup, live play, variants and cups',async({page})=>{
 const game=new Chess();for(const san of ['f3','e5','g4','Qh4#'])game.move(san);
 await page.setViewportSize({width:390,height:844});await ready(page);const adaptiveElo=await eloLabel(page,9),firstElo=await eloLabel(page,1);
 await page.evaluate(async(pgn)=>{const path='/src/lib/progress.ts';const {freshProgress}=await import(path);const progress=freshProgress();progress.matches=[{id:'previous-loss',at:1,updatedAt:2,pgn,color:'w',mode:'bots',botId:'bot-12',botRank:12,result:'0-1',assisted:false,variant:'standard'}];localStorage.setItem('naqlah:progress:v1',JSON.stringify(progress));},game.pgn());await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'العب ضد بوت',exact:false}).click();await page.locator('.bot-category-list').getByRole('button',{name:/يتأقلم معاك/}).click();await expect(page.locator('.bot-tile')).toHaveCount(5);for(const tile of await page.locator('.bot-tile').all())await expect(tile).toContainText(adaptiveElo);
 await page.screenshot({path:'artifacts/bot-elo-phone.png'});
 await page.getByRole('button',{name:'اختار رفيق',exact:true}).click();await expect(page.locator('.setup-opponent')).toContainText(adaptiveElo);await page.getByRole('button',{name:'ابدأ اللعب',exact:true}).click();await expect(page.locator('.game-match-header .player-details')).toContainText(adaptiveElo);
 expect((await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!))).botRank).toBe(9);await page.reload();await expect(page.locator('.game-match-header .player-details')).toContainText(adaptiveElo);
 await page.getByRole('button',{name:'أوضاع اللعب',exact:true}).click();await page.getByRole('button',{name:'أوضاع مختلفة',exact:false}).click();await expect(page.locator('#variant-bot option').first()).toHaveText(`آدم · ${firstElo}`);
 await page.getByRole('button',{name:'رجوع',exact:true}).click();await page.getByRole('button',{name:'البطولات',exact:false}).click();await page.getByRole('button',{name:'ابدأ كأسًا جديدًا',exact:true}).click();await expect(page.locator('.cup-rounds li')).toHaveCount(3);for(const round of await page.locator('.cup-rounds li').all())await expect(round).toContainText('Elo');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
