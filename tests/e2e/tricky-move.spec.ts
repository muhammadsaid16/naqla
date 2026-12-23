import {test,expect,type Page} from '@playwright/test';
import {Chess} from 'chess.js';
import {readFileSync} from 'node:fs';
const recorded=JSON.parse(readFileSync(new URL('../fixtures/tricky-review.json',import.meta.url),'utf8'));

const ready=async(page:Page)=>expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
async function seed(page:Page,mode:'coach'|'bots'){
  const game=new Chess(recorded.fen);game.move(recorded.san);
  const reply=recorded.tricky.confirmation[0].move;game.move({from:reply.slice(0,2),to:reply.slice(2,4),promotion:reply[4]});
  await page.addInitScript(({pgn,review,mode})=>{
    if(!localStorage.getItem('naqlah:game:v1'))localStorage.setItem('naqlah:game:v1',JSON.stringify({started:true,pgn,color:review.color,level:0,mode,assistance:'request',reviews:[review],comments:[{key:'saved-tricky',kind:'tricky',ply:1,text:'فيها فكرة ماكرة بتحتاج رد دقيق. التقييم الأصلي للنقلة محفوظ.',template:'tricky:0'}]}));
  },{pgn:game.pgn(),review:recorded,mode});
}

test('real Stockfish verifies the recorded tactical move as Tricky and a quiet opening move earns no annotation',async({page})=>{
  await page.goto('/');await ready(page);
  const result=await page.evaluate(async({fen,played})=>{
    const enginePath='/src/lib/engine.ts',analysisPath='/src/lib/analysis.ts',trickyPath='/src/lib/tricky-move.ts';
    const {engine}=await import(enginePath),{reviewMove}=await import(analysisPath),{trickyEvidence}=await import(trickyPath);
    const review=await reviewMove(engine,fen,played,1);
    const quiet=await reviewMove(engine,'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1','g1f3',1);
    return {review,evidence:trickyEvidence(review),quiet:trickyEvidence(quiet)};
  },{fen:recorded.fen,played:recorded.played});
  expect(result.review.stable).toBe(true);expect(['good','inaccuracy']).toContain(result.review.grade);
  expect(result.evidence).toMatchObject({reply:recorded.tricky.confirmation[0].move});
  expect(result.quiet).toBeNull();
  expect(result.review.tricky.responses).toHaveLength(3);expect(result.review.tricky.confirmation).toHaveLength(3);
  await page.evaluate(review=>{localStorage.setItem('tricky-engine-result',JSON.stringify(review));},result.review);
});

for(const phone of [false,true])test(`${phone?'phone dark':'desktop Studio'} shows Tricky on the piece, history and coach and retains its original grade`,async({page})=>{
  await page.setViewportSize(phone?{width:390,height:844}:{width:1440,height:960});
  if(phone)await page.emulateMedia({reducedMotion:'reduce'});
  await seed(page,'coach');await page.goto((phone?'/v1':'')+'/#play/game');await ready(page);
  const mark=page.locator(`[data-square=${recorded.played.slice(2,4)}] .board-move-grade[data-grade=tricky]`);
  await expect(mark).toHaveText('!?');await expect(mark).toHaveAttribute('aria-label',/Tricky.*تقييم المحرك/);
  await expect(mark).toHaveCSS('color','rgb(255, 255, 255)');
  if(phone)await expect(mark).toHaveCSS('animation-name','none');
  if(phone)await page.getByRole('button',{name:'تعليقات مدربي',exact:true}).click();
  await expect(page.locator('.coach-column .grade-badge[data-grade=tricky]')).toHaveText('!?Tricky');
  await expect(page.getByRole('heading',{name:'فكرة ماكرة، ودفاع محتاج دقة.'})).toBeVisible();
  await expect(page.locator('.history-list .move-mark[data-grade=tricky]')).toHaveCount(1);
  await expect(page.locator('.coach-column')).toContainText('تقييم المحرك الأصلي');
  await page.locator('.comment-transcript summary').click();
  await expect(page.getByText('فيها فكرة ماكرة بتحتاج رد دقيق. التقييم الأصلي للنقلة محفوظ.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'افهم النقلة',exact:true}).click();
  await expect(page.locator('.explanation')).toContainText('كان أدق دفاع في جولتي البحث');
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!).reviews[0].grade)).toBe(recorded.grade);
  await page.reload();await ready(page);
  if(phone)await page.getByRole('button',{name:'تعليقات مدربي',exact:true}).click();
  await expect(page.locator('.grade-badge[data-grade=tricky]')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('ordinary play hides Tricky until explicit review and the label survives reloading the saved review',async({page})=>{
  await seed(page,'bots');await page.goto('/#play/game');await ready(page);
  await expect(page.locator('[data-grade=tricky]')).toHaveCount(0);await expect(page.locator('.coach-bubble[data-kind=tricky]')).toHaveCount(0);
  await page.getByRole('button',{name:'المراجعة',exact:true}).click();
  await expect(page.locator('.grade-badge[data-grade=tricky]')).toHaveText('!?Tricky');
  await expect(page.locator('.move-mark[data-grade=tricky]')).toHaveCount(1);
  await page.getByRole('button',{name:'المباراة',exact:true}).click();await expect(page.locator('[data-grade=tricky]')).toHaveCount(0);
});
