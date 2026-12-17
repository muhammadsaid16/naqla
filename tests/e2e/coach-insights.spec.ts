import {coachSection} from './navigation';
import { test, expect } from '@playwright/test';

test('a real imported game creates a personal opening once, even when PGN headers change',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/#play/game');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'حلّل مباراة PGN',exact:true}).click();
  const pgn='1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3';
  for(const prefix of ['', '[Event "Another export"]\n[Date "2026.01.01"]\n\n']){
    if(prefix)await page.locator('.pgn-source > summary').click();await page.locator('#pgn-input').fill(prefix+pgn);await page.getByRole('button',{name:'افتح المباراة',exact:true}).click();
    await page.getByRole('button',{name:'ابدأ تحليل 4 نقلة',exact:true}).click();
    await expect(page.getByRole('button',{name:'أضف التحليل والتمارين لتقدمي',exact:true})).toBeEnabled();
    await page.getByRole('button',{name:'أضف التحليل والتمارين لتقدمي',exact:true}).click();
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
    expect(saved.games).toHaveLength(1);expect(saved.games[0].source).toBe('import');expect(saved.reviews).toHaveLength(4);expect(saved.reviews.every((r:any)=>r.gameId===saved.games[0].id)).toBe(true);
  }
  await page.getByRole('navigation').getByRole('button',{name:'خطتك',exact:true}).click();
  await coachSection(page,'افتتاحياتي');const openings=page.getByRole('region',{name:'افتتاحيات من مبارياتك',exact:true});
  await expect(openings).toContainText('الافتتاح الإيطالي');await expect(openings).toContainText('1 مباريات مختلفة محفوظة، منها 1 مستوردة');
  await coachSection(page,'تقرير الأسبوع');await expect(page.getByRole('region',{name:'تقرير المدرب الأسبوعي',exact:true})).toContainText('البيانات مش كفاية للمقارنة');
  await coachSection(page,'افتتاحياتي');await openings.getByRole('button',{name:'راجع خطة الافتتاح',exact:true}).click();await expect(page.getByRole('heading',{name:'الافتتاح الإيطالي',exact:true})).toBeVisible();
  expect(errors).toEqual([]);
});

test('weekly evidence opens a legal step-by-step explanation and keeps progress unchanged',async({page})=>{
  await page.goto('/#learn');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await page.evaluate(async()=>{
    const lib='/src/lib/';const {freshProgress}=await import(lib+'progress.ts');const {addReview}=await import(lib+'progress.ts');const {detectMotif}=await import(lib+'analysis.ts');
    const p=freshProgress(),now=Date.now(),fen='7k/5Q2/6K1/8/8/8/8/8 w - - 0 1';
    const line={move:'f7g7',pv:['f7g7'],score:{kind:'mate',value:1},depth:18,nodes:160000};
    for(let i=0;i<20;i++){
      const r={id:'weekly-'+i,gameId:'game-'+i,fen,played:'f7f1',san:'Qf1',color:'w',ply:1,best:line,actual:{...line,move:'f7f1',pv:['f7f1']},loss:i<3?100:0,grade:i<3?'mistake':'best',motif:detectMotif(fen,line.pv),stable:true,createdAt:now-(i<10?0:8*86400000)};
      p.reviews.push(r);if(i===0)p.puzzles=addReview(freshProgress(),r).puzzles;
    }
    localStorage.setItem('naqlah:progress:v1',JSON.stringify(p));
  });
  await page.reload();await coachSection(page,'تقرير الأسبوع');const report=page.getByRole('region',{name:'تقرير المدرب الأسبوعي',exact:true});
  await expect(report.getByRole('img')).toHaveAttribute('aria-label',/الحالية 3 من 10، السابقة 0 من 10/);
  await report.getByRole('button',{name:'شوف الموقف والبديل',exact:true}).first().click();
  const board=page.locator('.coach-explorer .board');const initial=await board.getAttribute('data-fen');
  await page.getByRole('button',{name:'الشرح مش واضح',exact:true}).click();
  await expect(page.getByRole('button',{name:'الخطوة السابقة',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'ورّيني الخطوة الجاية',exact:true}).click();
  await expect(page.getByRole('region',{name:'شرح خطوة بخطوة',exact:true})).toContainText('كش مات');
  expect(await board.getAttribute('data-fen')).not.toBe(initial);
  await page.getByRole('button',{name:'الخطوة السابقة',exact:true}).click();await expect(board).toHaveAttribute('data-fen',initial!);
  await page.getByRole('button',{name:'ليه نقلتي؟',exact:true}).click();await page.getByRole('button',{name:'ورّيني الخطوة الجاية',exact:true}).click();
  await expect(page.getByRole('region',{name:'شرح خطوة بخطوة',exact:true})).toContainText('من f7 إلى f1');
  await page.getByRole('button',{name:'إغلاق',exact:true}).click();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(saved.coachAttempts).toHaveLength(0);expect(saved.reviews).toHaveLength(20);
});

test('defense setup preserves the current game until start, analyzes a real decision, and resumes after reload',async({page})=>{
  await page.goto('/#play/game');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await page.locator('[data-square=e2]').click();await page.locator('[data-square=e4]').click();await expect(page.locator('.history-move')).toHaveCount(2);
  await page.getByRole('navigation').getByRole('button',{name:'خطتك',exact:true}).click();
  const prior=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!));
  await coachSection(page,'معمل الدفاع');await page.getByRole('region',{name:'معمل الدفاع',exact:true}).getByRole('button',{name:'ابدأ: أفضل مقاومة وأنت ناقص رخ',exact:true}).click();
  await expect(page.locator('#training-scenario')).toHaveValue('resist-rook');const untouched=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!));expect(untouched.pgn).toBe(prior.pgn);expect(untouched.id).toBe(prior.id);expect(untouched.reviews).toEqual(prior.reviews);
  await page.getByRole('button',{name:'ابدأ المباراة',exact:true}).click();
  const before=await page.locator('.board').getAttribute('data-fen');
  const move=await page.evaluate(async(fen)=>{const lib='/src/lib/';const {engine}=await import(lib+'engine.ts');return(await engine.search(fen,{nodes:160000})).move;},before);
  await page.locator(`[data-square=${move.slice(0,2)}]`).click();await page.locator(`[data-square=${move.slice(2,4)}]`).click();
  await expect(page.locator('.history-move')).toHaveCount(2);
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!));expect(saved.scenario).toBe('resist-rook');expect(saved.reviews[0].source).toBe('training');expect(saved.reviews[0].gameId).toBe(saved.id);
  const after=await page.locator('.board').getAttribute('data-fen');await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();await expect(page.locator('.board')).toHaveAttribute('data-fen',after!);
  await expect(page.locator('.scenario-goal')).toContainText('أفضل مقاومة وأنت ناقص رخ');
});

test('coach additions fit a 320px screen with visible controls',async({page})=>{
  await page.setViewportSize({width:320,height:812});await page.goto('/#learn');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  for(const [tab,name] of [['تقرير الأسبوع','تقرير المدرب الأسبوعي'],['افتتاحياتي','افتتاحيات من مبارياتك'],['معمل الدفاع','معمل الدفاع']]){await coachSection(page,tab);await expect(page.getByRole('region',{name,exact:true})).toBeVisible();}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const sizes=await page.locator('.defense-drills button').evaluateAll(buttons=>buttons.map(b=>b.getBoundingClientRect().height));expect(sizes.every(h=>h>=48)).toBe(true);
});
