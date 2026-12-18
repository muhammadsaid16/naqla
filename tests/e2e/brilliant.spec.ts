import {test,expect} from '@playwright/test';

const opera='1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7';
for(const reduced of [false,true]){
 test(`real Brilliant stays hidden during play and celebrates only in review${reduced?' on mobile with reduced motion':''}`,async({page})=>{
  if(reduced){await page.setViewportSize({width:320,height:800});await page.emulateMedia({reducedMotion:'reduce'});}
  await page.addInitScript(pgn=>{if(!localStorage.getItem('naqlah:game:v1'))localStorage.setItem('naqlah:game:v1',JSON.stringify({mode:'bots',pgn,color:'w',level:0,reviews:[]}));},opera);
  await page.goto('/#play/game');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await page.evaluate(()=>{
   const state={found:false,animation:'',square:''};Object.assign(window,{brilliantObserved:state});
   new MutationObserver(()=>{const badge=document.querySelector('.brilliant-caption.celebrating'),moment=document.querySelector('.brilliant-moment');if(badge&&moment){state.found=true;state.animation=getComputedStyle(badge).animationName;state.square=moment.closest('[data-square]')!.getAttribute('data-square')!;}}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  });
  await page.locator('[data-square=b3]').click();await page.locator('[data-square=b8]').click();
  await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();
  await expect(page.locator('.board-move-grade,.grade-badge,.move-mark,.brilliant-moment,.brilliant-caption')).toHaveCount(0);
  expect(await page.evaluate(()=>(window as any).brilliantObserved.found)).toBe(false);
  await expect(page.locator('.coach-bubble[data-kind=brilliant],.coach-bubble[data-kind=best]')).toHaveCount(0);
  await expect(page.locator('[data-square=b8] .piece')).toHaveAttribute('src','/pieces/bN.svg');
  if(reduced)await page.getByRole('button',{name:'تحليل نقلتي',exact:true}).click();else await page.getByRole('button',{name:'المراجعة',exact:true}).click();
  await expect(page.locator('.grade-badge.brilliant')).toHaveText('!!Brilliant');await expect(page.getByRole('heading',{name:'تضحية قوية، وحساب أبعد.'})).toBeVisible();
  expect(await page.evaluate(()=>(window as any).brilliantObserved)).toMatchObject({found:true,square:'b8',animation:reduced?'none':'brilliant-caption'});
  await expect(page.locator('.move-mark.brilliant')).toContainText('!!');
  await expect(page.locator('[data-square=b8] .board-move-grade[data-grade=brilliant]')).toHaveText('!!');await expect(page.locator('.brilliant-mark')).toHaveCount(0);
  if(reduced)await page.getByRole('button',{name:'الرقعة',exact:true}).click();
  await page.getByRole('button',{name:'ارجع للمباراة',exact:false}).click();await expect(page.locator('.board-move-grade,.grade-badge,.move-mark,.brilliant-moment,.brilliant-caption')).toHaveCount(0);
  await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();await expect(page.locator('.board-move-grade,.grade-badge,.move-mark,.brilliant-moment')).toHaveCount(0);
  if(reduced)await page.getByRole('button',{name:'تحليل نقلتي',exact:true}).click();else await page.getByRole('button',{name:'المراجعة',exact:true}).click();
  await expect(page.locator('.grade-badge.brilliant')).toBeVisible();if(reduced)await page.getByRole('button',{name:'الرقعة',exact:true}).click();
  await page.getByRole('button',{name:'مباراة جديدة',exact:true}).click();await page.getByRole('button',{name:'ابدأ المباراة',exact:true}).click();
  await page.locator('[data-square=e2]').click();await page.locator('[data-square=e4]').click();await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();await expect(page.locator('.grade-badge.brilliant,.brilliant-moment')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
}

test('a genuine Brilliant celebrates during live Coach play and keeps its grade after reload without replaying the celebration',async({page})=>{
 await page.addInitScript(pgn=>{if(!localStorage.getItem('naqlah:game:v1'))localStorage.setItem('naqlah:game:v1',JSON.stringify({mode:'coach',assistance:'request',pgn,color:'w',level:0,reviews:[]}));},opera);
 await page.goto('/#play/game');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
 await page.evaluate(()=>{
  Object.assign(window,{liveBrilliantObserved:false});
  new MutationObserver(()=>{if(document.querySelector('.brilliant-caption.celebrating'))(window as any).liveBrilliantObserved=true;}).observe(document.body,{childList:true,subtree:true});
 });
 await page.locator('[data-square=b3]').click();await page.locator('[data-square=b8]').click();
 await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();
 await expect(page.locator('.grade-badge.brilliant')).toHaveText('!!Brilliant');await expect(page.locator('.move-mark.brilliant')).toHaveCount(1);
 expect(await page.evaluate(()=>(window as any).liveBrilliantObserved)).toBe(true);
 await expect(page.getByRole('button',{name:'المباراة',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
 await expect(page.locator('.grade-badge.brilliant')).toHaveText('!!Brilliant');await expect(page.locator('.move-mark.brilliant')).toHaveCount(1);
 await expect(page.locator('.brilliant-caption.celebrating,.brilliant-moment')).toHaveCount(0);
});
