import {test,expect,type Page} from '@playwright/test';
import {Chess} from 'chess.js';

const fen='4k3/8/8/8/8/p6p/P6P/4K3 w - - 0 30';
const ready=async(page:Page)=>expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
async function realReview(page:Page){
  await page.goto('/');await ready(page);
  return page.evaluate(async(fen)=>{
    const enginePath='/src/lib/engine.ts',analysisPath='/src/lib/analysis.ts',strategyPath='/src/lib/strategic-coach.ts';
    const {engine}=await import(enginePath),{reviewMove}=await import(analysisPath),{reviewStrategy}=await import(strategyPath);
    const first=await engine.search(fen,{nodes:480000,movetime:6000});
    const review=await reviewMove(engine,fen,first.move,1);
    return {review,plan:reviewStrategy(review)};
  },fen);
}
async function saveReview(page:Page,review:any,mode='coach'){
  const game=new Chess(review.fen),raw=review.played;game.move({from:raw.slice(0,2),to:raw.slice(2,4),promotion:raw[4]});
  const reply=review.actual.pv[1];if(reply)game.move({from:reply.slice(0,2),to:reply.slice(2,4),promotion:reply[4]});
  await page.addInitScript(({pgn,review,mode})=>{if(!sessionStorage.getItem('strategy-seeded')){localStorage.setItem('naqlah:game:v1',JSON.stringify({started:true,pgn,color:review.color,level:0,mode,assistance:'request',reviews:[review],comments:[]}));sessionStorage.setItem('strategy-seeded','1');}},{pgn:game.pgn(),review,mode});
  await page.goto('/#play/game');await page.reload();await ready(page);
}

for(const phone of [false,true])test(`${phone?'phone':'desktop'} explains a real quiet engine plan on request and keeps the existing board layout`,async({page})=>{
  await page.setViewportSize(phone?{width:390,height:844}:{width:1440,height:960});
  const {review,plan}=await realReview(page);
  expect(review.stable).toBe(true);expect(plan).not.toBeNull();expect(plan.kind).toBe('king-activity');
  await saveReview(page,review);
  if(phone)await page.getByRole('button',{name:'تعليقات مدربي',exact:true}).click();
  await expect(page.locator('.explanation')).toHaveCount(0);
  await page.getByRole('button',{name:'افهم النقلة',exact:true}).click();
  await expect(page.locator('.explanation')).toContainText('تنشيط الملك في النهاية');
  await expect(page.locator('.explanation')).toContainText('مثال من بحث المحرك');
  await expect(page.locator('.explanation')).toContainText('مش إثبات إن الردود إجبارية');
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!));
  expect(saved.assisted).toBe(true);expect(saved.reviews[0].grade).toBe(review.grade);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('the coach rejects inconsistent saved analysis and never repeats a fabricated saved explanation',async({page})=>{
  const {review}=await realReview(page);
  review.loss=800;review.grade='blunder';review.motif={...review.motif,title:'كسبت الوزير إجباريًا',explanation:'كسبت الوزير إجباريًا'};
  await saveReview(page,review);
  await expect(page.getByRole('heading',{name:'التفسير محتاج تحقق',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'افهم النقلة',exact:true}).click();
  await expect(page.locator('.explanation')).toContainText('بيانات التحليل الحالية مش كافية');
  await expect(page.locator('.coach-column')).not.toContainText('كسبت الوزير إجباريًا');
  await page.reload();await ready(page);
  await expect(page.getByRole('heading',{name:'التفسير محتاج تحقق',exact:true})).toBeVisible();
});

test('live strategic goals count as assistance, survive reload and disappear when coaching is off',async({page})=>{
  await page.goto('/');await ready(page);
  const game=new Chess('6k1/pp3ppp/8/8/8/P7/1P3PPP/N5K1 w - - 0 20');
  await page.addInitScript(pgn=>{if(!sessionStorage.getItem('strategy-seeded')){localStorage.setItem('naqlah:game:v1',JSON.stringify({started:true,pgn,color:'w',mode:'coach',level:0,assistance:'request',reviews:[],comments:[]}));sessionStorage.setItem('strategy-seeded','1');}},game.pgn());
  await page.goto('/#play/game');await page.reload();await ready(page);
  await expect(page.locator('.coach-bubble[data-kind=strategy]')).toContainText('الحصان على a1');
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!).assisted)).toBe(true);
  const comments=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!).comments);
  await page.reload();await ready(page);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!).comments)).toEqual(comments);
  await page.getByLabel('تعليقات المدرب',{exact:true}).selectOption('off');
  await expect(page.locator('.coach-bubble')).toHaveCount(0);
});
