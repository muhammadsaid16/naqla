import {learningSection,taskDetails,taskBoard} from './navigation';
import { test, expect, type Page } from '@playwright/test';
async function ready(page:Page,hash='learn'){await page.goto('/#'+hash);await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();}
async function move(page:Page,uci:string){await page.locator(`[data-square=${uci.slice(0,2)}]`).click();await page.locator(`[data-square=${uci.slice(2,4)}]`).click();if(uci[4])await page.getByRole('button',{name:uci[4]==='q'?'ترقية إلى وزير':'ترقية إلى حصان',exact:true}).click();}
test('diagnostic produces a skill profile, personalizes an unstarted plan, and survives reload',async({page})=>{
  await ready(page);await learningSection(page,'الاختبارات');await page.getByRole('button',{name:'ابدأ اختبار المستوى'}).click();
  // Intentionally miss both safety questions; answer the other six correctly.
  const answers=[1,1,2,1,1,2,0,1];
  for(let i=0;i<8;i++){await page.locator('.diagnostic-panel .quiz-choice').nth(answers[i]).click();await page.getByRole('button',{name:'ثبّت الإجابة'}).click();await page.getByRole('button',{name:i===7?'شوف نتيجتك وخطتك':'السؤال اللي بعده'}).click();}
  await expect(page.getByText(/نركّز حاليًا على حماية القطع/)).toBeVisible();
  await learningSection(page,'خطة اليوم');await expect(page.locator('.daily-task').first()).toContainText('روتين التفكير قبل النقلة');
  const p=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(p.assessment.answers.filter((a:{correct:boolean})=>a.correct)).toHaveLength(6);expect(p.skills.safety).toEqual({successes:0,failures:0});
  await page.reload();await learningSection(page,'الاختبارات');await expect(page.getByRole('button',{name:'أعد اختبار المستوى'})).toBeVisible();await learningSection(page,'خطة اليوم');await expect(page.locator('.daily-task')).toHaveCount(6);
});

test('endgame lesson checks understanding separately from real board practice on a small phone',async({page})=>{
  await page.setViewportSize({width:320,height:800});await ready(page);
  await learningSection(page,'الدروس');await page.getByRole('button',{name:'النهايات',exact:true}).click();
  const card=page.locator('.course-card').filter({has:page.getByRole('heading',{name:'مات بالملك والرخ',exact:true})});await card.getByRole('button',{name:'افتح الدرس'}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'النقلة الجاية',exact:true}).click();
  await taskDetails(page);await page.getByRole('button',{name:'عشان يغطي مربعات الهروب ويساند الحصار',exact:true}).click();await page.getByRole('button',{name:'راجع إجابتي'}).click();
  await expect(page.getByText(/صحيح\. الملك قطعة نشيطة/)).toBeVisible();
  let p=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(p.lessons['rook-ending'].passedAt).toBeGreaterThan(0);expect(p.skills.endgame.successes).toBe(0);
  await taskBoard(page);await page.getByRole('button',{name:'طبّق على الرقعة'}).click();await move(page,'a1a8');await expect(page.getByText(/نقلة قوية\. المراجعة الجاية/)).toBeVisible();
  p=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(p.schedules['course-rook'].successes).toBe(1);expect(p.skills.endgame.successes).toBe(1);
});

test('sequential exercise waits for both decisions and an engine reply before recording success',async({page})=>{
  await ready(page,'practice');await page.getByRole('button',{name:/الشوكة: احسب الرد وخد الوزير/}).click();
  await move(page,'f5e7');await expect(page.getByText(/كمّل الحساب\. خلصت 1 من 2 قرارات/)).toBeVisible();
  let p=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(p.schedules['course-fork']).toBeUndefined();
  await move(page,'e7d5');await expect(page.getByText(/نقلة قوية\. المراجعة الجاية/)).toBeVisible();
  p=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(p.schedules['course-fork']).toMatchObject({attempts:1,successes:1});
});

test('a hint in the second decision prevents a clean sequence and stale replies cannot affect another puzzle',async({page})=>{
  await ready(page,'practice');await page.getByRole('button',{name:/الشوكة: احسب الرد وخد الوزير/}).click();await move(page,'f5e7');await expect(page.getByText(/كمّل الحساب\. خلصت 1/)).toBeVisible();
  await page.getByRole('button',{name:'تلميح',exact:true}).click();await expect(page.getByText(/ركّز على القطعة المظللة/)).toBeVisible();await move(page,'e7d5');await expect(page.getByText(/وصلت للحل/)).toBeVisible();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).schedules['course-fork'].successes)).toBe(0);
  await page.getByRole('button',{name:/الشوكة: احسب الرد وخد الوزير/}).click();await move(page,'f5e7');await page.getByRole('button',{name:/الصف الأخير/}).click();await expect(page.locator('.practice-heading h2')).toHaveText('الصف الأخير');
  await page.waitForTimeout(500);await move(page,'e1e8');await expect(page.getByText(/نقلة قوية\. المراجعة الجاية/)).toBeVisible();
});

test('opening branches reset the board and d4 defense trains black from the correct turn',async({page})=>{
  await ready(page,'openings');await page.locator('.opening-card').filter({has:page.getByRole('heading',{name:'الافتتاح الإيطالي',exact:true})}).getByRole('button',{name:'افهم الافتتاح'}).click();
  await page.getByRole('button',{name:'دفاع الحصانين',exact:true}).click();for(let i=0;i<6;i++)await page.getByRole('button',{name:'النقلة الجاية',exact:true}).click();await expect(page.getByText(/الأسود اختار تطوير الحصان والضغط/)).toBeVisible();
  await page.getByRole('button',{name:'الخط الأساسي',exact:true}).click();await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','0');
  await page.getByRole('button',{name:'مكتبة الافتتاحيات',exact:true}).click();await page.locator('.opening-card').filter({has:page.getByRole('heading',{name:'دفاع ضد d4: جامبيت الوزير المرفوض',exact:true})}).getByRole('button',{name:'اختبر نفسك',exact:true}).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','1');await move(page,'d7d5');await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','3');
});

test('progress import validates, previews replacement, cancels safely, and restores a legacy backup',async({page})=>{
  await ready(page);await page.getByRole('button',{name:'الخصوصية',exact:true}).click();
  await page.locator('#progress-file').setInputFiles({name:'broken.json',mimeType:'application/json',buffer:Buffer.from('{oops')});await expect(page.getByRole('alert')).toContainText('JSON');
  const backup=await page.evaluate(()=>{const p=JSON.parse(localStorage.getItem('naqlah:progress:v1')!);p.skills.tactics={successes:7,failures:2};delete p.plans;delete p.assessment;delete p.lessons;return JSON.stringify(p);});
  const upload={name:'progress.json',mimeType:'application/json',buffer:Buffer.from(backup)};
  await page.locator('#progress-file').setInputFiles(upload);await expect(page.getByRole('dialog',{name:'استرجاع نسخة التقدم'})).toBeVisible();
  await page.getByRole('button',{name:'إلغاء الاسترجاع'}).click();expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).skills.tactics.successes)).toBe(0);
  await page.locator('#progress-file').setInputFiles(upload);await page.getByRole('button',{name:'استبدل سجلي بالنسخة'}).click();await expect(page.getByText('اتسترجع تقدمك بنجاح.')).toBeVisible();
  await page.reload();expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).skills.tactics)).toEqual({successes:7,failures:2});
});

test('PGN import analyses real moves, creates a report and saves eligible exercises without replacing the current game',async({page})=>{
  await ready(page,'play/game');const before=await page.evaluate(()=>localStorage.getItem('naqlah:game:v1'));
  await page.getByRole('button',{name:'حلّل مباراة PGN',exact:true}).click();await page.locator('#pgn-input').fill('1. e5 *');await page.getByRole('button',{name:'افتح المباراة',exact:true}).click();await expect(page.getByRole('alert')).toContainText('قانونية');
  const pgn='[SetUp "1"]\n[FEN "6k1/5ppp/8/8/4q3/8/4RPPP/6K1 w - - 0 1"]\n\n1. Kf1 Qb1+ 2. Re1 *';
  await page.locator('#pgn-file').setInputFiles({name:'game.pgn',mimeType:'text/plain',buffer:Buffer.from(pgn)});await page.getByRole('button',{name:'افتح المباراة',exact:true}).click();await page.getByRole('button',{name:'ابدأ تحليل 2 نقلة',exact:true}).click();
  await expect(page.getByRole('button',{name:'أضف التحليل والتمارين لتقدمي'})).toBeEnabled();await expect(page.locator('.report-moment').first()).toBeVisible();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).reviews.length)).toBe(0);
  await page.getByRole('button',{name:'أضف التحليل والتمارين لتقدمي'}).click();let p=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(p.reviews).toHaveLength(2);expect(p.puzzles.length).toBeGreaterThan(0);expect(await page.evaluate(()=>localStorage.getItem('naqlah:game:v1'))).toBe(before);
  await page.getByRole('button',{name:'ابدأ تحليل 2 نقلة',exact:true}).click();await expect(page.getByRole('button',{name:'أضف التحليل والتمارين لتقدمي'})).toBeEnabled();await page.getByRole('button',{name:'أضف التحليل والتمارين لتقدمي'}).click();p=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(p.reviews).toHaveLength(2);
  await page.getByRole('button',{name:'اتدرّب على الفكرة',exact:true}).first().click();await expect(page.getByText('من نقلاتك أنت',{exact:true})).toBeVisible();
});

test('new course moves are legal and accepted by the real Stockfish comparison',async({page})=>{
  await ready(page,'practice');const results=await page.evaluate(async()=>{const path='/src/lib/';const{coursePuzzles}=await import(path+'curriculum.ts');const{engine}=await import(path+'engine.ts');const{scoreValue}=await import(path+'analysis.ts');const out=[];for(const p of coursePuzzles){const best=await engine.search(p.fen,{nodes:160000});const actual=p.solution===best.move?best:await engine.search(p.fen,{nodes:160000,move:p.solution});out.push({id:p.id,loss:Math.max(0,scoreValue(best.score)-scoreValue(actual.score))});}return out;});for(const r of results)expect(r.loss,r.id).toBeLessThanOrEqual(30);
});

test('daily tasks open the assigned exercise and record completion automatically',async({page})=>{
  await ready(page);await learningSection(page,'خطة اليوم');const tasks=page.locator('.daily-task[data-kind=puzzle]');const first=tasks.first();await expect(first).toContainText('الصف الأخير');await first.click();await move(page,'e1e8');await expect(page.getByText(/نقلة قوية\. المراجعة الجاية/)).toBeVisible();
  await page.getByRole('navigation',{name:'التنقل الرئيسي'}).getByRole('button',{name:'خطتك',exact:true}).click();await learningSection(page,'خطة اليوم');await expect(page.locator('.daily-task[data-kind=puzzle]').first()).toContainText('اكتمل');
  await page.reload();await learningSection(page,'خطة اليوم');await expect(page.locator('.daily-task[data-kind=puzzle]').first()).toContainText('اكتمل');
});

test('PGN analysis can stop with partial results and navigation cancels outstanding work',async({page})=>{
  await ready(page,'play/game');await page.getByRole('button',{name:'حلّل مباراة PGN',exact:true}).click();
  await page.locator('#pgn-input').fill('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 11. c4 c6 12. Nc3 Qc7 *');await page.getByRole('button',{name:'افتح المباراة',exact:true}).click();
  await page.getByRole('button',{name:'ابدأ تحليل 12 نقلة',exact:true}).click();await expect(page.locator('.game-report .skill-chip')).toContainText(/[1-9]/);await page.getByRole('button',{name:'أوقف التحليل'}).click();await expect(page.locator('.pgn-controls')).toContainText('اتوقف');await expect(page.getByRole('button',{name:'أضف التحليل والتمارين لتقدمي'})).toBeEnabled();
  const count=await page.locator('.game-report .skill-chip').textContent();await page.waitForTimeout(300);await expect(page.locator('.game-report .skill-chip')).toHaveText(count!);
  await page.getByRole('button',{name:'ابدأ تحليل 12 نقلة',exact:true}).click();await page.getByRole('navigation',{name:'التنقل الرئيسي'}).getByRole('button',{name:/تمارينك/}).click();await move(page,'e1e8');await expect(page.getByText(/نقلة قوية\. المراجعة الجاية/)).toBeVisible();expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).reviews)).toHaveLength(0);
});

test('finishing a live game automatically opens its report and persists the correct result',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('naqlah:game:v1',JSON.stringify({pgn:'[SetUp "1"]\n[FEN "5k2/8/5K2/8/8/8/8/R7 w - - 0 1"]\n\n*',color:'w',level:6,reviews:[]})));
  await ready(page,'play/game');await move(page,'a1a8');await expect(page.getByRole('region',{name:'تقرير المباراة'})).toBeVisible();await expect(page.locator('.game-report .skill-chip')).toContainText('1 نقلة');expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!).pgn)).toContain('1-0');
});
