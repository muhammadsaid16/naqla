import {learningSection,coachSection,progressSection,taskDetails,taskBoard} from '../e2e/navigation';
import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {calibratedBotElo} from '../../src/lib/bot-calibration';
const root='http://127.0.0.1:4188';
async function panel(page:Page){await page.getByRole('button',{name:'التطبيق والتعلم أوفلاين',exact:true}).click();}
async function prepare(page:Page){await panel(page);await page.getByRole('button',{name:'نزّل الدروس وStockfish للأوفلاين',exact:true}).click();await expect(page.getByText(/نسخة أوفلاين كاملة محفوظة/)).toBeVisible();}
async function move(page:Page,from:string,to:string){await taskBoard(page);await page.locator(`[data-square=${from}]`).click();await page.locator(`[data-square=${to}]`).click();}
test('personal coach, its explanations and a different training position work after a cold offline load', async ({page, context}) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width:320,height:812});await page.goto('/');await prepare(page);await page.getByRole('button',{name:'إغلاق',exact:true}).click();
  await page.close();await context.setOffline(true);const offline=await context.newPage();await offline.setViewportSize({width:320,height:812});offline.on('pageerror', e=>errors.push(e.message));
  await offline.goto(root+'/#learn');await expect(offline.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await offline.getByRole('button',{name:'ابدأ جلستي مع المدرب',exact:true}).click();await taskDetails(offline);await offline.getByLabel('تهديد الخصم وردّه',{exact:true}).check();
  await move(offline,'e1','e7');await taskDetails(offline);await offline.getByRole('button',{name:'إضافة نقلة',exact:true}).click();await move(offline,'e1','e8');await taskDetails(offline);await offline.getByRole('button',{name:'اختار المرشح 2',exact:true}).click();await taskDetails(offline);await offline.getByRole('button',{name:'راجع قراري وتوقّعي',exact:true}).click();
  await expect(offline.getByRole('heading',{name:'قرار وحساب مستقلّان.',exact:true})).toBeVisible();
  await offline.getByRole('button',{name:'اسأل عن نقلتي والبدائل',exact:true}).click();await offline.getByRole('button',{name:'ولو لعبنا نقلة تانية؟',exact:true}).click();await offline.locator('.coach-explorer [data-square=e1]').click();await offline.locator('.coach-explorer [data-square=e7]').click();
  await expect(offline.locator('.coach-explorer h3')).toContainText('لو لعبت');await expect(offline.locator('.coach-explorer .variation button').first()).toBeVisible();await offline.getByRole('button',{name:'إغلاق',exact:true}).click();
  await offline.getByRole('button',{name:'اختبر الفهم في موقف مختلف',exact:true}).click();await expect(offline.locator('.coach-task-heading')).toContainText('اختبار فهم في موقف مختلف');
  await taskDetails(offline);await offline.getByRole('button',{name:'ساعدني بسؤال',exact:true}).click();await offline.getByRole('button',{name:'التلميح التالي',exact:true}).click();await expect(offline.locator('.coach-exercise .inline-note')).toContainText('تلميح 2');
  expect(await offline.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await offline.reload();
  const progress=await offline.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(progress.coachAttempts).toHaveLength(1);expect(progress.coachAttempts[0].hintLevel).toBe(0);expect(progress.coachAttempts[0].prediction).toBeNull();expect(errors).toEqual([]);
});
test('prepares all lazy content and the real engine, then cold pages learn and play without a network',async({page,context,request})=>{
  const hostedHtml=(await(await request.get('/')).text()).replace('</head>','<meta name="hosting-injection" content="test-only"></head>');
  await context.route(root+'/',route=>route.fulfill({contentType:'text/html',body:hostedHtml}));
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await prepare(page);await page.getByRole('button',{name:'إغلاق',exact:true}).click();await page.close();await context.unroute(root+'/');await context.setOffline(true);
  const offline=await context.newPage();offline.on('pageerror',e=>errors.push(e.message));await offline.goto(root+'/#play/game');await expect(offline.getByText('المحرك جاهز',{exact:true})).toBeVisible();expect(await offline.locator('meta[name=hosting-injection]').count()).toBe(0);await move(offline,'e2','e4');await expect(offline.locator('.history-row')).toHaveCount(1);await expect.poll(async()=>JSON.parse(await offline.evaluate(()=>localStorage.getItem('naqlah:game:v1'))||'{}').pgn).toContain('e4');
  await offline.getByRole('navigation',{name:'التنقل الرئيسي'}).getByRole('button',{name:'الافتتاحيات',exact:true}).click();await expect(offline.getByRole('heading',{name:'افهم البداية. وابني عليها.',exact:true})).toBeVisible();await expect(offline.locator('.opening-card').first()).toBeVisible();
  await offline.getByRole('navigation',{name:'التنقل الرئيسي'}).getByRole('button',{name:'خطتك',exact:true}).click();await learningSection(offline,'الاختبارات');await offline.getByRole('button',{name:'ابدأ الاختبار العملي',exact:true}).click();await move(offline,'f5','d6');await expect(offline.getByText('قرار قوي.',{exact:true})).toBeVisible();await offline.getByRole('button',{name:'ارجع لخطتك',exact:true}).click();await offline.getByRole('button',{name:'تدرّب على نهاية كاملة',exact:true}).click();await expect(offline.locator('.endgame-library')).toBeVisible();
  await panel(offline);await offline.getByRole('button',{name:'افحص Stockfish على الجهاز',exact:true}).click();await expect(offline.getByText('الفحص نجح: المحرك حلّل موقفًا على جهازك.',{exact:true})).toBeVisible();await offline.getByRole('button',{name:'إغلاق',exact:true}).click();await offline.goto(root+'/licenses');await expect(offline.getByRole('heading',{name:'المصادر والتراخيص',exact:true})).toBeVisible();await offline.goto(root+'/pilot');await expect(offline.getByRole('heading',{name:'نجرب، نسمع، ونقيس.',exact:true})).toBeVisible();expect(errors).toEqual([]);
});
test('a corrupt partial update cannot replace a complete working offline package',async({page,context,request})=>{
  const manifest=await(await request.get('/offline-manifest.json')).json();await page.goto('/');await prepare(page);manifest.version='bad00000000000000000';manifest.files=manifest.files.map((f:any)=>f.url.endsWith('.wasm')?{...f,sha256:'0'.repeat(64)}:f);
  await context.route('**/offline-manifest.json',route=>route.fulfill({contentType:'application/json',body:JSON.stringify(manifest)}));await page.getByRole('button',{name:'حدّث نسخة الأوفلاين',exact:true}).click();await expect(page.getByRole('alert')).toContainText('الملف المنزّل غير مكتمل');await expect(page.getByText(/نسخة أوفلاين كاملة محفوظة/)).toBeVisible();
  expect(await page.evaluate(async()=>await caches.keys())).not.toContain('naqlah-offline-bad00000000000000000');await page.getByRole('button',{name:'إغلاق',exact:true}).click();await context.setOffline(true);await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
});
test('removing downloaded files requires confirmation and preserves learner progress',async({page})=>{
  await page.goto('/');await prepare(page);const before=await page.evaluate(()=>localStorage.getItem('naqlah:progress:v1'));await page.getByRole('button',{name:'امسح تنزيل الأوفلاين',exact:true}).click();await page.getByRole('button',{name:'احتفظ بالتنزيل',exact:true}).click();await expect(page.getByText(/نسخة أوفلاين كاملة محفوظة/)).toBeVisible();await page.getByRole('button',{name:'امسح تنزيل الأوفلاين',exact:true}).click();await page.getByRole('button',{name:'أكد مسح التنزيل',exact:true}).click();await expect(page.getByText('لسه مفيش نسخة أوفلاين كاملة.',{exact:true})).toBeVisible();expect(await page.evaluate(()=>localStorage.getItem('naqlah:progress:v1'))).toBe(before);
});
test('download controls point to real signed APK and source/engine packages with matching checksums on a small phone',async({page,request})=>{
  const {createHash}=await import('node:crypto');const manifest=await(await request.get('/downloads/release.json')).json();
  for(const kind of ['apk','studio','stockfish']){const info=manifest[kind];const response=await request.get(info.url);expect(response.status()).toBe(200);const bytes=await response.body();expect(bytes.length).toBe(info.size);expect(createHash('sha256').update(bytes).digest('hex')).toBe(info.sha256);expect(bytes.subarray(0,2).toString()).toBe('PK');}
  await page.setViewportSize({width:320,height:812});await page.goto('/');
  await page.getByRole('button',{name:'استكشف الرقعة',exact:true}).click();
  await page.getByRole('button',{name:'الأدوات',exact:true}).click();const mainDownload=page.getByRole('link',{name:'حمّل تطبيق أندرويد',exact:true});await expect(mainDownload).toHaveAttribute('href',manifest.apk.url);
  const mainFile=page.waitForEvent('download');await mainDownload.click();expect((await mainFile).suggestedFilename()).toBe('naqlah-0.12.1.apk');
  await page.getByRole('button',{name:'إغلاق',exact:true}).click();await panel(page);await expect(page.getByRole('link',{name:'حمّل تطبيق أندرويد APK',exact:true})).toHaveAttribute('href',manifest.apk.url);
  const download=page.waitForEvent('download');await page.getByRole('link',{name:'حمّل تطبيق أندرويد APK',exact:true}).click();expect((await download).suggestedFilename()).toBe('naqlah-0.12.1.apk');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:'/tmp/naqlah-android-download-320.png'});
});
test('Brilliant is hidden in ordinary play and available in review after a cold offline reload', async ({page,context}) => {
  await page.goto('/');await prepare(page);
  await page.evaluate(() => localStorage.setItem('naqlah:game:v1', JSON.stringify({
    mode:'bots',pgn: '[SetUp "1"]\n[FEN "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16"]\n\n*',
    color: 'w', level: 0, reviews: [],
  })));
  await context.setOffline(true);await page.reload();
  await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'كمّل مباراتك',exact:true}).click();await move(page,'b3','b8');
  await expect(page.getByRole('button',{name:'افتح مراجعة النقلات',exact:true})).toBeEnabled();await expect(page.locator('.grade-badge,.move-mark,.brilliant-moment')).toHaveCount(0);await page.getByRole('button',{name:'افتح مراجعة النقلات',exact:true}).click();await expect(page.locator('.grade-badge.brilliant')).toHaveAttribute('data-grade','brilliant');
  await expect(page.locator('.history-move')).toHaveCount(2);
});
test('calculation, gallery sharing, goal games and saved clock work after a cold offline load', async ({page,context}) => {
  await page.setViewportSize({width:320,height:812});await page.goto('/');await prepare(page);await page.getByRole('button',{name:'إغلاق',exact:true}).click();
  await context.setOffline(true);await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await page.getByRole('navigation').getByRole('button',{name:'خطتك',exact:true}).click();await learningSection(page,'تدريبات إضافية');await page.getByRole('button',{name:'افتح تحدّي الحساب',exact:true}).click();
  for(const [from,to] of [['b3','b8'],['d7','b8'],['d1','d8']])await move(page,from,to);
  await page.getByRole('button',{name:'أكد حسابي',exact:true}).click();await expect(page.getByRole('heading',{name:'حسبت الخط كويس.',exact:true})).toBeVisible();
  await page.evaluate(()=>{localStorage.setItem('naqlah:game:v1',JSON.stringify({pgn:'[SetUp "1"]\n[FEN "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16"]\n\n*',color:'w',level:0,reviews:[]}));location.hash='play';});await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();await page.getByRole('button',{name:'كمّل مباراتك',exact:true}).click();await move(page,'b3','b8');await page.getByRole('button',{name:'تحليل نقلتي',exact:true}).click();await expect(page.locator('.grade-badge.brilliant')).toBeVisible();
  await page.getByRole('navigation').getByRole('button',{name:'تقدّمك',exact:true}).click();await progressSection(page,'أفضل نقلاتي');await page.locator('.highlight-item').first().click();await page.getByRole('button',{name:'جهّز صورة للمشاركة',exact:true}).click();await expect(page.locator('.share-preview img')).toBeVisible();const download=page.waitForEvent('download');await page.getByRole('button',{name:'نزّل الصورة',exact:true}).click();expect((await download).suggestedFilename()).toBe('naqlah-move.png');await page.getByRole('button',{name:'إغلاق',exact:true}).click();
  await page.getByRole('navigation').getByRole('button',{name:'العب واتعلّم',exact:true}).click();await page.getByRole('button',{name:'كمّل مباراتك',exact:true}).click();await page.getByRole('button',{name:'مباراة جديدة',exact:true}).click();await page.locator('#training-scenario').selectOption('save-draw');await page.locator('#decision-clock').selectOption('180000');await page.getByRole('button',{name:'ابدأ المباراة',exact:true}).click();await expect(page.getByRole('timer')).toBeVisible();await page.reload();await expect(page.locator('.scenario-goal')).toContainText('أنقذ التعادل');await expect(page.getByRole('timer')).toBeVisible();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));expect(saved.calculations).toHaveLength(1);expect(saved.highlights).toHaveLength(1);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('weekly report, personal openings, simple explanation and defense work with the network disabled',async({page,context})=>{
  await page.goto('/');await prepare(page);await page.getByRole('button',{name:'إغلاق',exact:true}).click();
  await context.setOffline(true);await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await page.getByRole('navigation').getByRole('button',{name:'خطتك',exact:true}).click();
  await coachSection(page,'تقرير الأسبوع');await expect(page.getByRole('region',{name:'تقرير المدرب الأسبوعي',exact:true})).toContainText('البيانات مش كفاية');
  await coachSection(page,'افتتاحياتي');await expect(page.getByRole('region',{name:'افتتاحيات من مبارياتك',exact:true})).toBeVisible();
  await coachSection(page,'معمل الدفاع');await page.getByRole('region',{name:'معمل الدفاع',exact:true}).getByRole('button',{name:'ابدأ: حوّل غلطة الخصم لفوز',exact:true}).click();
  await expect(page.locator('#training-scenario')).toHaveValue('punish-rook');await page.getByRole('button',{name:'ابدأ المباراة',exact:true}).click();
  await move(page,'f1','d1');await expect(page.locator('.history-move')).toHaveCount(2);
  await page.getByRole('button',{name:'افهم النقلة',exact:true}).click();await page.getByRole('button',{name:'اسأل مدرّبك عن البدائل',exact:true}).click();await page.getByRole('button',{name:'الشرح مش واضح',exact:true}).click();await page.getByRole('button',{name:'ورّيني الخطوة الجاية',exact:true}).click();
  await expect(page.getByRole('region',{name:'شرح خطوة بخطوة',exact:true})).toContainText('أخذ الرخ على d1');await page.getByRole('button',{name:'إغلاق',exact:true}).click();
  const fen=await page.locator('.board').getAttribute('data-fen');await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();await expect(page.locator('.board')).toHaveAttribute('data-fen',fen!);
  await expect(page.locator('.scenario-goal')).toContainText('حوّل غلطة الخصم لفوز');
});
test('all 70 portraits, a real named bot, coach assistance and local friend play survive cold offline loads',async({page,context})=>{
 await page.goto('/');await prepare(page);await page.getByRole('button',{name:'إغلاق',exact:true}).click();await context.setOffline(true);await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'العب ضد بوت',exact:false}).click();await expect(page.locator('.bot-tile')).toHaveCount(70);expect(await page.evaluate(async()=>{const checks=await Promise.all(Array.from({length:70},async(_,i)=>{const r=await fetch('/bots/'+String(i+1).padStart(2,'0')+'.svg');return r.ok&&(await r.text()).includes('<svg');}));return checks.every(Boolean);})).toBe(true);
 const calibration=JSON.parse(readFileSync(new URL('../../src/data/bot-calibration.json',import.meta.url),'utf8'));const measured=calibratedBotElo(1,calibration);expect(measured).not.toBeNull();const firstElo=`≈ ${Math.round(measured!/25)*25} Elo`;
 await expect(page.locator('.bot-tile').first()).toContainText(firstElo);await page.getByRole('button',{name:'اختار آدم',exact:true}).click();await page.getByRole('button',{name:'Coach Mode',exact:true}).click();await expect(page.locator('.setup-opponent')).toContainText(firstElo);await page.getByRole('button',{name:'ابدأ اللعب',exact:true}).click();await page.getByRole('button',{name:'اسأل مدربي',exact:true}).click();await move(page,'e2','e4');await expect(page.locator('.history-move')).toHaveCount(2);await page.reload();await expect(page.locator('.history-move')).toHaveCount(2);await expect(page.locator('.game-match-header .player-details')).toContainText(firstElo);
 expect((await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!))).matches[0].assisted).toBe(true);
 await page.getByRole('button',{name:'أوضاع اللعب',exact:true}).click();await page.getByRole('button',{name:'العب مع صديق',exact:false}).click();await page.getByRole('button',{name:'ابدأ مباراة على نفس الجهاز',exact:true}).click();await move(page,'e2','e4');await move(page,'e7','e5');await expect(page.locator('.history-move')).toHaveCount(2);await page.reload();await expect(page.locator('.history-move')).toHaveCount(2);expect((await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!))).mode).toBe('friend');
});


test('coach conversation works after a cold offline load and survives another reload',async({page,context})=>{
 await page.goto('/');await prepare(page);await page.getByRole('button',{name:'إغلاق',exact:true}).click();await page.close();await context.setOffline(true);
 const offline=await context.newPage();await offline.goto(root);await expect(offline.getByText('المحرك جاهز',{exact:true})).toBeVisible();await offline.getByRole('button',{name:'العب مع المدرب',exact:false}).click();await offline.locator('#coach-assistance').selectOption('request');await offline.getByRole('button',{name:'ابدأ اللعب',exact:true}).click();await expect(offline.locator('.coach-bubble')).toContainText('صف البداية');await move(offline,'e2','e4');await expect(offline.locator('.history-move')).toHaveCount(2);await expect(offline.getByRole('button',{name:'اسأل مدربي',exact:true})).toBeEnabled();
 const before=await offline.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!).comments);expect(before.length).toBeGreaterThanOrEqual(3);await offline.reload();await expect(offline.getByText('المحرك جاهز',{exact:true})).toBeVisible();expect(await offline.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!).comments)).toEqual(before);await expect(offline.getByRole('log',{name:'آخر تعليقات المدرب'})).toBeVisible();
});
