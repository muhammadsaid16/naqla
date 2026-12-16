import {learningSection,progressSection,playReview} from './workspace-navigation.mjs';
import { _android, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
const device=(await _android.devices()).find(d=>d.serial()===(process.env.NAQLAH_ANDROID_SERIAL||'emulator-5554'));
if(!device)throw new Error('Start the Naqlah QA emulator first.');
const errors=[];
try {
  await device.shell('cmd connectivity airplane-mode enable');await device.shell('svc wifi disable');await device.shell('svc data disable');
  expect((await device.shell('settings get global airplane_mode_on')).toString().trim()).toBe('1');
  await device.shell('rm -f /sdcard/Download/naqlah-move.png /sdcard/Download/naqlah-move.mp4 /sdcard/Download/naqlah-move.webm');
  await device.shell('am start -n org.naqlah.chess/.MainActivity');
  let page=await(await device.webView({pkg:'org.naqlah.chess'})).page();page.on('pageerror',e=>errors.push(e.message));
  await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible({timeout:60000});
  await page.getByRole('navigation').getByRole('button',{name:'خطتك',exact:true}).click();await learningSection(page,'تدريبات إضافية');await page.getByRole('button',{name:'افتح تحدّي الحساب',exact:true}).click();
  for(const move of ['b3b8','d7b8','d1d8']){await page.locator(`[data-square=${move.slice(0,2)}]`).click();await page.locator(`[data-square=${move.slice(2,4)}]`).click();}
  await page.getByRole('button',{name:'أكد حسابي',exact:true}).click();await expect(page.getByRole('heading',{name:'حسبت الخط كويس.',exact:true})).toBeVisible({timeout:60000});
  await page.evaluate(()=>{localStorage.setItem('naqlah:game:v1',JSON.stringify({pgn:'[SetUp "1"]\n[FEN "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16"]\n\n*',color:'w',level:0,reviews:[]}));location.hash='play';});await page.reload();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible({timeout:60000});
  await page.locator('[data-square=b3]').click();await page.locator('[data-square=b8]').click();await playReview(page);await expect(page.locator('.grade-badge.brilliant')).toBeVisible({timeout:60000});
  await page.getByRole('navigation').getByRole('button',{name:'تقدّمك',exact:true}).click();await progressSection(page,'أفضل نقلاتي');await page.locator('#highlight-filter').selectOption('brilliant');await page.locator('.highlight-item').first().click();
  await page.getByRole('button',{name:'جهّز صورة للمشاركة',exact:true}).click();await expect(page.locator('.share-preview img')).toBeVisible();await page.getByRole('button',{name:'نزّل الصورة',exact:true}).click();await device.tap({res:'android:id/button1'});
  await expect.poll(async()=>(await device.shell('cat /sdcard/Download/naqlah-move.png')).subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a');
  await expect(page.getByRole('button',{name:'جهّز فيديو للمشاركة',exact:true})).toBeEnabled();await page.getByRole('button',{name:'جهّز فيديو للمشاركة',exact:true}).click();await expect(page.locator('.share-preview video')).toBeVisible({timeout:60000});
  const mime=await page.locator('.share-preview video').evaluate(async v=>(await(await fetch(v.src)).blob()).type);
  const ext=mime==='video/mp4'?'mp4':'webm';await page.getByRole('button',{name:'نزّل الفيديو',exact:true}).click();await device.tap({res:'android:id/button1'});
  await expect.poll(async()=>Number((await device.shell(`stat -c %s /sdcard/Download/naqlah-move.${ext}`)).toString().trim())).toBeGreaterThan(1000);
  const prefix=(await device.shell(`cat /sdcard/Download/naqlah-move.${ext}`)).subarray(0,12);expect(ext==='mp4'?prefix.subarray(4,8).toString():prefix.subarray(0,4).toString('hex')).toBe(ext==='mp4'?'ftyp':'1a45dfa3');
  await page.getByRole('button',{name:'إغلاق',exact:true}).click();await page.getByRole('navigation').getByRole('button',{name:'العب واتعلّم',exact:true}).click();await page.getByRole('button',{name:'مباراة جديدة',exact:true}).click();await page.locator('#training-scenario').selectOption('save-draw');await page.locator('#decision-clock').selectOption('180000');await page.getByRole('button',{name:'ابدأ المباراة',exact:true}).click();await expect(page.getByRole('timer')).toBeVisible();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')));expect(saved.scenario).toBe('save-draw');expect(saved.clock.limitMs).toBe(180000);
  await device.shell('am force-stop org.naqlah.chess');await device.shell('am start -n org.naqlah.chess/.MainActivity');page=await(await device.webView({pkg:'org.naqlah.chess'})).page();await expect(page.getByRole('timer')).toBeVisible({timeout:60000});await expect(page.locator('.scenario-goal')).toContainText('أنقذ التعادل');
  const progress=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')));expect(progress.highlights.length).toBeGreaterThan(0);expect(progress.calculations.length).toBeGreaterThan(0);expect(errors).toEqual([]);
  await device.screenshot({path:'artifacts/android-five-features.png'});
  await writeFile('artifacts/android-training-result.json',JSON.stringify({airplaneMode:true,calculation:true,gallery:true,nativePng:true,nativeVideo:true,videoMime:mime,scenario:true,clockRestored:true,errors},null,2));
  console.log('Android offline calculation, archived Brilliant, native PNG and video export, scenario and clock cold restart passed.');
}finally {await device.shell('am force-stop com.microsoft.playwright.androiddriver').catch(()=>{});await device.close();}
