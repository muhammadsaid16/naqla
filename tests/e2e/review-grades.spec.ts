import {test,expect,type Page} from '@playwright/test';
import {Chess} from 'chess.js';

function fixture(ended=false,mode:'bots'|'coach'='bots'){
 const game=new Chess(),grades=['best','good','inaccuracy','mistake','blunder']as const,losses=[0,25,80,180,400];
 // Deliberately leave the opening book so these fixtures exercise engine grades.
 for(const san of ['a3','a6','e4','h6','Bc4','b6'])game.move(san);
 const reviews=game.history({verbose:true}).slice(0,5).map((move,index)=>{
  const played=move.from+move.to+(move.promotion??''),alternative=new Chess(move.before).moves({verbose:true}).find(m=>m.from+m.to!==played)!,bestMove=index===0?played:alternative.from+alternative.to+(alternative.promotion??'');
  const line={move:bestMove,pv:[bestMove],score:{kind:'cp',value:500},nodes:800000,depth:16};
  return {id:`review-${index}`,fen:move.before,played,san:move.san,color:move.color,ply:index+1,best:line,actual:{...line,move:played,pv:[played],score:{kind:'cp',value:500-losses[index]}},loss:losses[index],grade:grades[index],stable:true,createdAt:Date.now(),motif:{kind:'calculation',skill:'calculation',title:'قارن الردود',explanation:'راجع النقلة ورد الخصم.',squares:[]}};
 });
 const comments=grades.map((kind,index)=>({key:`old-quality-${index}`,kind,ply:index+1,text:`تقييم قديم ${kind}`,template:`${kind}:0`}));
 return {started:true,mode,assistance:'request',pgn:game.pgn(),color:'w',level:0,reviews,comments,resigned:ended,clock:{limitMs:180000,remainingMs:180000}};
}
async function seed(page:Page,ended=false,mode:'bots'|'coach'='bots'){await page.addInitScript(value=>{if(!localStorage.getItem('naqlah:game:v1'))localStorage.setItem('naqlah:game:v1',JSON.stringify(value));},fixture(ended,mode));await page.goto('/#play/game');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();}
const quality='.board-move-grade,.grade-badge,.move-mark,.brilliant-moment,.brilliant-caption';
for(const phone of [false,true]){
 test(`${phone?'phone':'desktop'} hides saved evaluations in live play and reveals each grade only in review`,async({page})=>{
  await page.setViewportSize(phone?{width:390,height:844}:{width:1440,height:960});await seed(page);
  await expect(page.locator(quality)).toHaveCount(0);await expect(page.locator('.coach-conversation')).toHaveCount(0);
  if(phone)await page.getByRole('button',{name:'النقلات',exact:true}).click();else await page.locator('.match-panel-tabs').getByRole('button',{name:'النقلات',exact:true}).click();
  await expect(page.locator(quality)).toHaveCount(0);
  if(phone)await page.getByRole('button',{name:'تحليل نقلتي',exact:true}).click();else await page.getByRole('button',{name:'المراجعة',exact:true}).click();
  await expect(page.locator('.coach-column .grade-badge[data-grade=blunder]')).toHaveText('??Blunder');
  for(const kind of ['best','good','inaccuracy','mistake','blunder'])await expect(page.locator(`.history-list .move-mark[data-grade=${kind}]`)).toHaveCount(1);
  const labels=['Best','Good','Inaccuracy','Mistake','Blunder'];
  for(let index=0;index<5;index++){
   if(phone)await page.getByRole('button',{name:'تحليل نقلتي',exact:true}).click();
   await page.locator('.history-move').nth(index).click();if(phone)await page.getByRole('button',{name:'تحليل نقلتي',exact:true}).click();
   // Selecting the review tab preserves the selected move rather than resetting it.
   await expect(page.locator('.coach-column .grade-badge')).toContainText(labels[index]);
   const mark=page.locator('.game-column .board-move-grade');await expect(mark).toHaveAttribute('aria-label',new RegExp(labels[index]));
   await expect(page.locator(`[data-square=${['a3','a6','e4','h6','c4'][index]}] .board-move-grade`)).toHaveCount(1);
  }
  await page.screenshot({path:`artifacts/review-grades-${phone?'phone':'desktop'}.png`});
  if(phone)await page.getByRole('button',{name:'تعليقات مدربي',exact:true}).click();else await page.getByRole('button',{name:'المباراة',exact:true}).click();
  await expect(page.locator(quality)).toHaveCount(0);await expect(page.locator('.coach-conversation')).toHaveCount(0);
  if(phone)await page.getByRole('button',{name:'الرقعة',exact:true}).click();
  await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();await expect(page.locator(quality)).toHaveCount(0);
 });
}
test('ending the game makes the stored move classifications available automatically',async({page})=>{
 await seed(page,true);await expect(page.locator('.coach-column .grade-badge[data-grade=blunder]')).toContainText('Blunder');await expect(page.locator('.history-list .move-mark')).toHaveCount(5);
});
test('explicit review pauses the decision clock and returning to play resumes it without grades',async({page})=>{
 await page.clock.install();await seed(page);await page.clock.fastForward(2100);const before=await page.getByRole('timer').textContent();
 await page.getByRole('button',{name:'المراجعة',exact:true}).click();await page.clock.fastForward(10000);await expect(page.getByRole('timer')).toHaveText(before!);
 await page.getByRole('button',{name:'المباراة',exact:true}).click();await page.clock.fastForward(2100);expect(await page.getByRole('timer').textContent()).not.toBe(before);await expect(page.locator(quality)).toHaveCount(0);
});

for(const phone of [false,true]){
 test(`${phone?'phone':'desktop'} Coach shows live move grades, comments and history without opening review`,async({page})=>{
  await page.setViewportSize(phone?{width:390,height:844}:{width:1440,height:960});await seed(page,false,'coach');
  if(phone)await page.getByRole('button',{name:'تعليقات مدربي',exact:true}).click();
  await expect(page.locator('.coach-column .grade-badge[data-grade=blunder]')).toHaveText('??Blunder');
  await expect(page.locator('.history-list .move-mark')).toHaveCount(5);
  await expect(page.locator('[data-square=c4] .board-move-grade[data-grade=blunder]')).toHaveCount(1);
  await page.locator('.comment-transcript summary').click();
  await expect(page.getByText('تقييم قديم blunder',{exact:true})).toBeVisible();await expect(page.getByText('تقييم قديم best',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'افتح مراجعة النقلات',exact:true}).click();
  if(phone)await page.getByRole('button',{name:'تعليقات مدربي',exact:true}).click();else await page.getByRole('button',{name:'المباراة',exact:true}).click();
  await expect(page.locator('.coach-column .grade-badge[data-grade=blunder]')).toBeVisible();
  if(phone)await page.getByRole('button',{name:'الرقعة',exact:true}).click();
  await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();
  await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  if(phone)await page.getByRole('button',{name:'تعليقات مدربي',exact:true}).click();
  await expect(page.locator('.coach-column .grade-badge[data-grade=blunder]')).toBeVisible();
  await expect(page.locator('.history-list .move-mark')).toHaveCount(5);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
}

for(const phone of [false,true])test(`${phone?'phone':'desktop'} Good appears on the moved bishop, survives reload and follows board orientation`,async({page})=>{
 await page.setViewportSize(phone?{width:390,height:844}:{width:1440,height:960});const saved=fixture(false,'coach'),review=saved.reviews[4];review.grade='good';review.loss=25;review.actual.score.value=475;
 await page.addInitScript(value=>{if(!localStorage.getItem('naqlah:game:v1'))localStorage.setItem('naqlah:game:v1',JSON.stringify(value));},saved);
 await page.goto('/#play/game');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
 const square=page.locator('[data-square=c4]'),mark=square.locator('.board-move-grade[data-grade=good]');await expect(mark).toHaveText('✓');await expect(mark).toHaveCSS('color','rgb(255, 255, 255)');await expect(mark).toBeVisible();await expect(mark).toHaveAttribute('aria-label',/Good/);
 const board=await page.locator('.game-column .board').boundingBox(),box=await mark.boundingBox();expect(box!.x).toBeGreaterThanOrEqual(board!.x);expect(box!.x+box!.width).toBeLessThanOrEqual(board!.x+board!.width);expect(box!.y).toBeGreaterThanOrEqual(board!.y);
 await page.mouse.click(box!.x+box!.width/2,box!.y+box!.height/2);await expect(square).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'اقلب الرقعة',exact:true}).click();await expect(mark).toBeVisible();await expect(square.locator('.piece')).toHaveAttribute('src','/pieces/wB.svg');
 await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();await expect(mark).toBeVisible();
 await page.screenshot({path:`artifacts/board-good-${phone?'phone':'desktop'}.png`});
});

test('imported PGN review marks the selected move on its resulting position',async({page})=>{
 await page.goto('/#play/game');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();await page.getByRole('button',{name:'حلّل مباراة PGN',exact:true}).click();
 await page.locator('#pgn-input').fill('1. e4 e5 2. Nf3 Nc6 *');await page.getByRole('button',{name:'افتح المباراة',exact:true}).click();await page.getByRole('button',{name:'ابدأ تحليل 2 نقلة',exact:true}).click();
 await expect(page.getByRole('button',{name:'أضف التحليل والتمارين لتقدمي',exact:true})).toBeEnabled();await expect(page.locator('[data-square=f3] .board-move-grade')).toBeVisible();
 await page.locator('.import-moves button').first().click();const game=new Chess();game.move('e4');await expect(page.locator('.pgn-review .board')).toHaveAttribute('data-fen',game.fen());await expect(page.locator('[data-square=e4] .board-move-grade[data-grade=book]')).toBeVisible();await expect(page.locator('.board-move-grade')).toHaveCount(1);
});
