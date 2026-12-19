import {test,expect,type Page} from '@playwright/test';

async function invite(page:Page){
 await page.goto('/#play/online');
 await page.locator('#online-name').fill('محمد سعيد عبد اللطيف');
 await page.locator('#online-time').selectOption('600000');
 await page.getByRole('button',{name:'اعمل دعوة لصديق',exact:true}).click();
 const url=await page.getByRole('textbox',{name:'رابط دعوة المباراة',exact:true}).inputValue();
 await expect(page).toHaveURL(url);
 return url;
}
async function move(page:Page,uci:string){
 await expect(page.locator('.online-board .board-instruction')).toHaveText('دورك.');
 await page.locator(`[data-square=${uci.slice(0,2)}]`).click();
 await page.locator(`[data-square=${uci.slice(2,4)}]`).click();
}
async function usableRoom(page:Page,minimum:number){
 const board=page.locator('main .online-board .board');
 await expect(page.locator('dialog[open]')).toHaveCount(0);
 await expect(page.locator('.board')).toHaveCount(1);
 await expect(page.locator('.game-column')).toHaveCount(0);
 await expect(board.locator('[data-square]')).toHaveCount(64);
 await expect.poll(()=>board.evaluate((el,min)=>{
  const r=el.getBoundingClientRect(),nav=document.querySelector('.sidebar')!.getBoundingClientRect();
  const bottom=nav.width>nav.height&&nav.top>innerHeight/2?nav.top:innerHeight;
  return r.width>=min&&r.top>=0&&r.bottom<=bottom&&r.left>=0&&r.right<=innerWidth;
 },minimum)).toBe(true);
 await expect.poll(()=>board.locator('img.piece').evaluateAll(images=>images.length===32&&images.every(el=>(el as HTMLImageElement).complete&&(el as HTMLImageElement).naturalWidth>0))).toBe(true);
 const clocks=page.locator('.online-player [role=timer]');
 await expect(clocks).toHaveCount(2);
 for(const clock of await clocks.all())await expect(clock).toBeInViewport({ratio:1});
 for(const name of ['اعرض تعادل','استسلام'])await expect(page.getByRole('button',{name,exact:true})).toBeInViewport({ratio:1});
 expect(await page.locator('.online-board').evaluate(el=>{
  const nav=document.querySelector('.sidebar')!.getBoundingClientRect(),bottom=nav.width>nav.height&&nav.top>innerHeight/2?nav.top:innerHeight;
  return [...el.querySelectorAll('[role=timer],.online-controls button')].every(control=>{const r=control.getBoundingClientRect();return r.top>=0&&r.bottom<=bottom;});
 })).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
}
for(const [width,height,minimum] of [[1366,768,440],[1920,1080,700],[390,844,360],[320,667,290],[520,723,420],[844,390,220],[754,369,220]]){
 test(`online games use a large main-page board at ${width}x${height}`,async({browser})=>{
  const first=await browser.newContext({viewport:{width,height}}),second=await browser.newContext({viewport:{width,height}});
  try{
   const a=await first.newPage(),b=await second.newPage(),url=await invite(a);
   await b.goto(url);await expect(a.getByRole('button',{name:'استسلام',exact:true})).toBeVisible();
   await usableRoom(a,minimum);await usableRoom(b,minimum);
   if(height<500){
    await a.getByRole('button',{name:'استسلام',exact:true}).click();
    await expect(a.getByRole('button',{name:'أكد الاستسلام',exact:true})).toBeInViewport({ratio:1});
    await expect(a.getByRole('button',{name:'كمّل اللعب',exact:true})).toBeInViewport({ratio:1});
    await a.getByRole('button',{name:'كمّل اللعب',exact:true}).click();
   }
  }finally{await first.close();await second.close();}
 });
}
test('both players move, capture, reload, navigate and confirm a result in the main workspace',async({browser})=>{
 const first=await browser.newContext({viewport:{width:520,height:723}}),second=await browser.newContext({viewport:{width:520,height:723}});
 try{
  const a=await first.newPage(),b=await second.newPage();
  // A separate local match must survive entering and leaving online play.
  await a.addInitScript(()=>{if(!localStorage.getItem('naqlah:game:v1'))localStorage.setItem('naqlah:game:v1',JSON.stringify({mode:'friend',started:true,pgn:'1. d4 d5 *',color:'w',level:0,reviews:[]}));});
  await a.goto('/');await a.getByRole('button',{name:/العب أونلاين/}).click();
  await a.locator('#online-name').fill('صاحب الدعوة');await a.locator('#online-time').selectOption('600000');
  await a.getByRole('button',{name:'اعمل دعوة لصديق',exact:true}).click();
  const url=await a.getByRole('textbox',{name:'رابط دعوة المباراة',exact:true}).inputValue();
  await expect(a).toHaveURL(url);await expect(a.getByRole('button',{name:'انسخ دعوة المباراة',exact:true}).first()).toBeInViewport({ratio:1});
  await b.goto(url);await move(a,'e2e4');await expect(b.locator('.variation')).toContainText('e4');
  await move(b,'d7d5');await expect(a.locator('.variation')).toContainText('d5');
  await move(a,'e4d5');await expect(b.locator('.variation')).toContainText('exd5');
  for(const page of [a,b]){
   await expect(page.getByLabel('مكاسب الأبيض',{exact:true}).locator('img')).toHaveAttribute('src','/pieces/bP.svg');
   await expect(page.getByLabel('مكاسب الأبيض',{exact:true})).toContainText('+1');
   await page.reload();await expect(page.locator('main .online-hub .variation')).toContainText('exd5');
   await expect(page.locator('.board')).toHaveCount(1);await expect(page.locator('dialog[open]')).toHaveCount(0);
  }
  await a.getByRole('navigation',{name:'أقسام الأونلاين',exact:true}).getByRole('button',{name:'اللعب',exact:true}).click();
  await expect(a.locator('#online-name')).toBeVisible();await a.goBack();
  await expect(a.locator('main .online-hub .variation')).toContainText('exd5');
  await a.getByRole('button',{name:'أوضاع اللعب',exact:true}).click();
  await expect(a.getByRole('button',{name:/العب ضد بوت/})).toBeVisible();
  await a.goto('/#play/game');await expect(a.locator('.game-column [data-square=d4] .piece')).toBeVisible();
  await expect(a.locator('.game-column [data-square=d5] .piece')).toBeVisible();
  await a.goto(url);await expect(a.locator('.online-hub .variation')).toContainText('exd5');
  await b.getByRole('button',{name:'استسلام',exact:true}).click();
  await expect(b.getByRole('button',{name:'أكد الاستسلام',exact:true})).toBeInViewport({ratio:1});
  await b.getByRole('button',{name:'كمّل اللعب',exact:true}).click();
  await expect(b.getByRole('button',{name:'اعرض تعادل',exact:true})).toBeVisible();
  await b.getByRole('button',{name:'استسلام',exact:true}).click();await b.getByRole('button',{name:'أكد الاستسلام',exact:true}).click();
  await expect(a.locator('.online-result')).toContainText('مبروك');await expect(b.locator('.online-result')).toContainText('بخسارتك');
 }finally{await first.close();await second.close();}
});
