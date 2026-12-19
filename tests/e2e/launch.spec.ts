import {learningSection,progressSection,taskDetails} from './navigation';
import { test, expect } from '@playwright/test';
const key='naqlah:progress:v1';
test('corrupt storage is preserved through training and reload, and explicit recovery replaces it safely',async({page})=>{
  await page.addInitScript(({key})=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,'{original-corrupt');sessionStorage.setItem('seeded','yes');}},{key});
  await page.goto('/#learn');await expect(page.getByText('سجلّك المحفوظ محتاج استرجاع.',{exact:true})).toBeVisible();
  await learningSection(page,'الاختبارات');await page.getByRole('button',{name:'ابدأ الاختبار العملي',exact:true}).click();await taskDetails(page);await page.getByRole('button',{name:'مش عارف، تخطّى الموقف'}).click();await page.getByRole('button',{name:'الموقف اللي بعده',exact:true}).click();expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe('{original-corrupt');
  const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:'نزّل السجل الأصلي للاسترجاع',exact:true}).click();expect((await downloaded).suggestedFilename()).toBe('naqlah-recovery-original.json');
  await page.reload();await expect(page.getByText('سجلّك المحفوظ محتاج استرجاع.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'النسخ والاسترجاع',exact:true}).click();const backup=await page.evaluate(async()=>{const path='/src/lib/';return(await import(path+'progress.ts')).freshProgress();});
  await page.locator('#progress-file').setInputFiles({name:'recovery.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});await page.getByRole('button',{name:'استبدل سجلي بالنسخة',exact:true}).click();await expect(page.locator('.storage-notice')).toHaveCount(0);expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).version,key)).toBe(1);
});

test('another tab changing progress pauses writes until the user reloads the newer record',async({page,context})=>{
  await page.goto('/');await expect(page.getByRole('button',{name:'استكشف الرقعة',exact:true})).toBeVisible();
  const other=await context.newPage();await other.goto('/#progress');await other.getByRole('button',{name:'ملاحظات التجربة',exact:true}).click();await other.getByLabel('ملاحظتك (اختياري)',{exact:true}).fill('تجربة نافذة ثانية');await other.getByRole('button',{name:'احفظ الملاحظة على جهازي',exact:true}).click();
  await expect(page.getByText('السجل اتغيّر في نافذة تانية.',{exact:true})).toBeVisible();
  await page.getByRole('navigation',{name:'التنقل الرئيسي',exact:true}).getByRole('button',{name:/تمارينك/}).click();
  await page.locator('[data-square=e1]').click();await page.locator('[data-square=e8]').click();
  await expect(page.getByText('نقلة قوية. المراجعة الجاية اتحددت حسب سجلّك في التمرين.',{exact:true})).toBeVisible();
  const newer=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),key);expect(newer.feedback).toHaveLength(1);expect(newer.schedules['mate-back-rank']).toBeUndefined();
  await page.getByRole('button',{name:'حمّل السجل الأحدث',exact:true}).click();await expect(page.locator('.storage-notice')).toHaveCount(0);expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).feedback[0].note,key)).toBe('تجربة نافذة ثانية');await other.close();
});

test('alternative forms rotate and completed history survives a reload',async({page})=>{
  await page.goto('/#learn');
  for(const form of ['A','B','C']){
    await learningSection(page,'الاختبارات');await expect(page.getByLabel('نموذج الاختبار',{exact:true})).toHaveValue(form);
    await page.getByRole('button',{name:form==='A'?'ابدأ الاختبار العملي':'أعد الاختبار العملي',exact:true}).click();
    for(let i=0;i<8;i++){await taskDetails(page);await page.getByRole('button',{name:'مش عارف، تخطّى الموقف'}).click();await page.getByRole('button',{name:i===7?'احفظ نتيجتي وشوف الخطة':'الموقف اللي بعده',exact:true}).click();}
    await page.reload();
  }
  const stored=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).practicalHistory,key);expect(stored.map((r:any)=>r.form)).toEqual(['A','B','C']);expect(new Set(stored.flatMap((r:any)=>r.answers.map((a:any)=>a.taskId))).size).toBe(24);
  await page.getByRole('navigation',{name:'التنقل الرئيسي'}).getByRole('button',{name:'تقدّمك',exact:true}).click();await progressSection(page,'الاختبارات');await expect(page.getByRole('heading',{name:'راجع قراراتك مع الوقت.',exact:true})).toBeVisible();
});

test('trial notes stay local, exports omit free text by default, and organizer imports are deduplicated',async({page})=>{
  const outgoing:string[]=[];page.on('request',request=>{if(request.method()!=='GET'&&request.method()!=='HEAD')outgoing.push(request.url());});
  await page.setViewportSize({width:320,height:812});await page.goto('/');await page.getByRole('button',{name:'ملاحظات التجربة',exact:true}).click();await page.getByLabel('ملاحظتك (اختياري)',{exact:true}).fill('ملاحظة خاصة');await page.getByLabel('سهولة التجربة من ١ إلى ٥',{exact:true}).selectOption('4');await page.getByRole('button',{name:'احفظ الملاحظة على جهازي',exact:true}).click();await expect(page.getByText('اتحفظت على الجهاز. لم يتم إرسالها.',{exact:true})).toBeVisible();
  await page.getByText('اعرض محتوى التقرير JSON',{exact:true}).click();const raw=await page.locator('.report-json').innerText();const report=JSON.parse(raw);expect(report.feedback[0]).toEqual({category:'clarity',rating:4,note:''});expect(raw).not.toContain('ملاحظة خاصة');await page.getByRole('checkbox',{name:/ضمّن نص ملاحظاتي/}).check();await expect(page.locator('.report-json')).toContainText('ملاحظة خاصة');
  const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:'نزّل تقرير التجربة',exact:true}).click();expect((await downloaded).suggestedFilename()).toBe('naqlah-pilot-report.json');
  await page.getByText('لمنظّم التجربة: حلّل التقارير محليًا',{exact:true}).click();const complete={...report,assessments:[{form:'B',at:1,correct:2,total:8},{form:'C',at:2,correct:6,total:8}]};await page.locator('#trial-reports').setInputFiles([{name:'one.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(complete))},{name:'copy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(complete))}]);await expect(page.getByText('1 تقارير مختلفة · 1 فيها B ثم C · 0 لسه من غير القياسين.',{exact:true})).toBeVisible();await expect(page.locator('.pilot-comparison')).toHaveAttribute('aria-label','متوسط B 25 بالمئة؛ متوسط C 75 بالمئة');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(outgoing).toEqual([]);await page.getByRole('button',{name:'إغلاق',exact:true}).click();await page.reload();await page.getByRole('button',{name:'ملاحظات التجربة',exact:true}).click();expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).feedback[0].note,key)).toBe('ملاحظة خاصة');
});

test('a storage quota error stays visible while data remains exportable',async({page})=>{
  await page.addInitScript(()=>{Storage.prototype.setItem=function(){throw new DOMException('quota','QuotaExceededError');};});await page.goto('/');await expect(page.getByText('الحفظ على الجهاز مش متاح حاليًا.',{exact:true})).toBeVisible();await page.getByRole('button',{name:'استكشف الرقعة',exact:true}).click();const download=page.waitForEvent('download');await page.getByRole('button',{name:'نزّل تقدمي الحالي',exact:true}).click();expect((await download).suggestedFilename()).toBe('naqlah-progress.json');await expect(page.locator('.storage-notice')).toBeVisible();
});
