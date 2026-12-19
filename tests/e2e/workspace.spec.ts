import {test,expect,type Page} from '@playwright/test';
import {learningSection,taskDetails,taskBoard} from './navigation';
async function ready(page:Page,hash='play/game'){await page.goto('/#'+hash);await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();}
async function fits(page:Page,selector='.board'){
 await page.evaluate(()=>window.scrollTo(0,0));
 await expect.poll(async()=>page.locator(selector).evaluate(el=>{
  const r=el.getBoundingClientRect(),rail=document.querySelector('.sidebar')!.getBoundingClientRect();
  const horizontalNavigation=!el.closest('dialog')&&rail.width>rail.height;
  const top=horizontalNavigation&&rail.top<innerHeight/2?Math.max(0,rail.bottom):0;
  const bottom=horizontalNavigation&&rail.top>=innerHeight/2?Math.min(innerHeight,rail.top):innerHeight;
  return r.top>=top&&r.bottom<=bottom&&r.left>=0&&r.right<=innerWidth;
 })).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await expect(page.locator(selector+' [data-square]')).toHaveCount(64);
}
for(const [width,height] of [[1366,768],[1920,1080],[1024,768],[390,844],[320,667],[844,390],[754,369]])test(`whole play board and controls fit ${width}x${height}`,async({page})=>{
 await page.setViewportSize({width,height});await ready(page);await fits(page);
 await page.getByRole('button',{name:'أوضاع اللعب',exact:true}).click();await page.getByRole('button',{name:/العب مع المدرب/}).click();await page.locator('#coach-assistance').selectOption('request');await page.getByRole('button',{name:'ابدأ اللعب',exact:true}).click();await fits(page);
 await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeInViewport({ratio:1});
 if(width<=760){await page.getByRole('button',{name:'تعليقات مدربي',exact:true}).click();await expect(page.getByLabel('تعليقات المدرب',{exact:true})).toBeInViewport();await page.getByRole('button',{name:'الرقعة',exact:true}).click();await fits(page);}
});
for(const width of [1366,390,320])test(`task-first learning, opening and practice at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:width===1366?768:812});await ready(page,'practice');await fits(page);await taskDetails(page);await expect(page.getByRole('button',{name:/الصف الأخير/})).toBeVisible();await taskBoard(page);
 await ready(page,'openings');await page.locator('.opening-card').first().getByRole('button',{name:'افهم الافتتاح',exact:true}).click();await fits(page);
 await ready(page,'learn');await learningSection(page,'الاختبارات');await page.getByRole('button',{name:'ابدأ الاختبار العملي',exact:true}).click();await fits(page);await taskDetails(page);await expect(page.getByRole('button',{name:'مش عارف، تخطّى الموقف',exact:true})).toBeVisible();
});
test('large text, keyboard focus and reduced motion keep primary navigation accessible',async({page})=>{
 await page.setViewportSize({width:1280,height:900});await page.emulateMedia({reducedMotion:'reduce',contrast:'more'});await ready(page);await page.addStyleTag({content:'html{font-size:20px}'});await fits(page);
 await page.keyboard.press('Tab');const focused=page.locator(':focus');await expect(focused).toBeInViewport();
 await ready(page,'progress');for(const name of ['الاختبارات','أفضل نقلاتي','نشاطي ومساري','ملخصي']){await page.getByRole('navigation',{name:'أقسام التقدم',exact:true}).getByRole('button',{name,exact:true}).click();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
});
for(const mode of ['coach','calculation','lesson','ending'])test(`${mode} board fits a 320x667 phone`,async({page})=>{
 await page.setViewportSize({width:320,height:667});await ready(page,'learn');
 if(mode==='coach')await page.getByRole('button',{name:'ابدأ جلستي مع المدرب',exact:true}).click();
 if(mode==='calculation'){await learningSection(page,'تدريبات إضافية');await page.getByRole('button',{name:'افتح تحدّي الحساب',exact:true}).click();}
 if(mode==='lesson'){await learningSection(page,'الدروس');await page.getByRole('button',{name:'افتح الدرس',exact:true}).first().click();}
 if(mode==='ending'){await learningSection(page,'تدريبات إضافية');await page.getByRole('button',{name:'تدرّب على نهاية كاملة',exact:true}).click();await page.getByRole('button',{name:'ابدأ النهاية',exact:true}).first().click();}
 await fits(page);if(mode==='calculation')await expect(page.getByRole('button',{name:'أكد حسابي',exact:true})).toBeInViewport({ratio:1});
});

for(const width of [1366,320])test(`online invitation keeps the whole board and clocks visible at ${width}px`,async({browser})=>{
 const first=await browser.newContext({viewport:{width,height:width===1366?768:812}}),second=await browser.newContext({viewport:{width,height:width===1366?768:812}});const a=await first.newPage(),b=await second.newPage();try{
  await ready(a);await a.getByRole('button',{name:'أوضاع اللعب',exact:true}).click();await a.getByRole('button',{name:/العب أونلاين/}).click();await a.getByRole('button',{name:'اعمل دعوة لصديق',exact:true}).click();const url=await a.getByRole('textbox',{name:'رابط دعوة المباراة',exact:true}).inputValue();await b.goto(url);await expect(a.locator('.online-hub')).not.toContainText('في انتظار لاعب ينضم');
  await fits(a,'.online-hub .board');await fits(b,'.online-hub .board');for(const page of [a,b]){await expect(page.locator('.online-hub [role=timer]')).toHaveCount(2);await expect(page.getByRole('button',{name:'اعرض تعادل',exact:true})).toBeInViewport({ratio:1});}
  await a.locator('.online-hub [data-square=e2]').click();await a.locator('.online-hub [data-square=e4]').click();await taskDetails(b);await expect(b.locator('.online-hub .variation')).toContainText('e4');
 }finally{await first.close();await second.close();}
});
test('phone result shows the next action and returns to a complete board',async({page})=>{
 await page.setViewportSize({width:320,height:667});await ready(page,'practice');await page.locator('[data-square=e1]').click();await page.locator('[data-square=e8]').click();await expect(page.getByText(/نقلة قوية\. المراجعة الجاية/)).toBeVisible();await expect(page.getByRole('button',{name:'التمرين اللي بعده',exact:true})).toBeInViewport({ratio:1});await page.getByRole('button',{name:'التمرين اللي بعده',exact:true}).click();await fits(page);
});
test('phone PGN review opens a full board and analyzes locally from its companion',async({page})=>{
 await page.setViewportSize({width:320,height:667});await ready(page);await page.getByRole('button',{name:'الأدوات',exact:true}).click();await page.getByRole('button',{name:'حلّل مباراة PGN',exact:true}).click();await page.locator('#pgn-input').fill('1. e4 e5 *');await page.getByRole('button',{name:'افتح المباراة',exact:true}).click();await fits(page);await taskDetails(page);await expect(page.getByRole('button',{name:'ابدأ تحليل 1 نقلة',exact:true})).toBeInViewport({ratio:1});await page.getByRole('button',{name:'ابدأ تحليل 1 نقلة',exact:true}).click();await expect(page.getByRole('button',{name:'أضف التحليل والتمارين لتقدمي',exact:true})).toBeEnabled();await page.getByRole('button',{name:'أضف التحليل والتمارين لتقدمي',exact:true}).click();await taskBoard(page);await fits(page);
});
test('phone archive review keeps board and export in directly selectable views',async({page})=>{
 await page.setViewportSize({width:320,height:667});await ready(page);await page.getByRole('button',{name:'أوضاع اللعب',exact:true}).click();await page.getByRole('button',{name:/العب مع صديق/}).click();await page.getByRole('button',{name:'ابدأ مباراة على نفس الجهاز',exact:true}).click();await page.locator('[data-square=e2]').click();await page.locator('[data-square=e4]').click();await page.getByRole('button',{name:'سجل المباريات',exact:true}).click();await page.locator('.history-match').first().click();await fits(page,'.match-history .board');await taskDetails(page);await expect(page.locator('.match-history').getByRole('button',{name:'نزّل المباراة PGN',exact:true})).toBeInViewport({ratio:1});await taskBoard(page);await fits(page,'.match-history .board');
});
