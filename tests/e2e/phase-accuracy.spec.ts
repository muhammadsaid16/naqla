import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {Chess} from 'chess.js';
import {classifyLoss,detectMotif,uci} from '../../src/lib/analysis';
import type {Review} from '../../src/lib/types';

const recorded=readFileSync(new URL('../fixtures/phase-accuracy-game.pgn',import.meta.url),'utf8');
const ready=async(page:Page)=>expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
async function seed(page:Page,value:unknown){
  await page.addInitScript(value=>{if(!localStorage.getItem('naqlah:game:v1'))localStorage.setItem('naqlah:game:v1',JSON.stringify(value));},value);
  await page.goto('/#play/game');await ready(page);
}
function saved(pgn=recorded){
  const game=new Chess();game.loadPgn(pgn);
  // Controlled display fixtures; real engine computation is tested separately below.
  const reviews:Review[]=game.history({verbose:true}).flatMap((m,index)=>{
    const loss=new Map([[1,0],[9,100],[95,300]]).get(index+1);if(loss===undefined)return [];
    const move=uci(m),other=new Chess(m.before).moves({verbose:true}).find(m=>uci(m)!==move)!,bestMove=loss?uci(other):move;
    const best={move:bestMove,pv:[bestMove],score:{kind:'cp' as const,value:0},depth:18,nodes:480000};
    return [{id:`phase-${index}`,fen:m.before,played:move,san:m.san,color:m.color,ply:index+1,best,actual:{...best,move,pv:[move],score:{kind:'cp' as const,value:loss?-loss:0}},loss,grade:classifyLoss(loss),stable:true,createdAt:1,motif:detectMotif(m.before,[move])} satisfies Review];
  });
  return {started:true,pgn:game.pgn(),color:'w',mode:'bots',level:0,reviews,comments:[]};
}

for(const phone of [false,true])test(`${phone?'320px phone':'desktop'} shows accuracy for every phase after a real engine-reviewed checkmate and restores it`,async({page})=>{
  await page.setViewportSize(phone?{width:320,height:812}:{width:1440,height:960});
  const game=new Chess('7k/5Q2/6K1/8/8/8/8/8 w - - 0 1');
  await seed(page,{started:true,pgn:game.pgn(),color:'w',mode:'bots',level:0,reviews:[],comments:[]});
  await expect(page.getByRole('region',{name:'دقتك حسب مراحل المباراة',exact:true})).toHaveCount(0);
  await page.locator('[data-square=f7]').click();await page.locator('[data-square=g7]').click();
  const summary=page.getByRole('region',{name:'دقتك حسب مراحل المباراة',exact:true});
  await expect(summary).toBeVisible();await expect(summary.locator('[data-phase=endgame] strong')).toHaveText('١٠٠٪');
  await expect(summary.locator('[data-phase=endgame]')).toContainText('١ من ١ نقلة');
  await expect(summary.locator('[data-phase=opening] strong')).toHaveText('—');
  await expect(summary.locator('[data-phase=middle]')).toContainText('لم تلعب هذه المرحلة');
  await page.reload();await ready(page);await expect(summary.locator('[data-phase=endgame] strong')).toHaveText('١٠٠٪');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await summary.locator('.report-phases > div').evaluateAll(cards=>cards.every(card=>card.scrollWidth<=card.clientWidth))).toBe(true);
  if(phone){await page.getByRole('button',{name:'الرقعة',exact:true}).click();await expect(page.locator('[data-square=g7]')).toBeVisible();}
});

test('a completed saved game shows separate phase scores and partial coverage without changing its analyses',async({page})=>{
  const value=saved();await seed(page,value);
  const summary=page.getByRole('region',{name:'دقتك حسب مراحل المباراة',exact:true});
  await expect(summary.locator('[data-phase=opening] strong')).toHaveText('١٠٠٪');
  await expect(summary.locator('[data-phase=middle] strong')).toHaveText('٦٦٫٢٪');
  await expect(summary.locator('[data-phase=endgame] strong')).toHaveText('٣١٫٤٪');
  await expect(summary.locator('[data-phase=opening]')).toContainText('١ من ٤ نقلة');
  await expect(summary.locator('[data-phase=middle]')).toContainText('١ من ٤٣ نقلة');
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!).reviews)).toEqual(value.reviews);
  await page.reload();await ready(page);await expect(summary.locator('[data-phase=endgame] strong')).toHaveText('٣١٫٤٪');
});

test('resignation displays the report, and missing or rejected evidence never becomes zero or perfect accuracy',async({page})=>{
  const game=new Chess();game.move('a3');game.move('a6');const value=saved(game.pgn());value.reviews[0].stable=false;
  await seed(page,value);await expect(page.locator('.phase-accuracy')).toHaveCount(0);
  await page.getByRole('button',{name:'إنهاء المباراة',exact:true}).click();await page.getByRole('button',{name:'أنهي المباراة',exact:true}).click();
  const opening=page.locator('.phase-accuracy [data-phase=opening]');
  await expect(opening.locator('strong')).toHaveText('—');await expect(opening).toContainText('لا يوجد تحليل موثوق');
});
