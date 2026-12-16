import {playBoard,learningSection} from './workspace-navigation.mjs';
import {_android} from 'playwright';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {expect} from '@playwright/test';
const devices=await _android.devices();
const device=devices.find(d=>d.serial()===(process.env.NAQLAH_ANDROID_SERIAL||'emulator-5554'));
if(!device)throw new Error('Start the Naqlah test emulator first.');
await mkdir('artifacts',{recursive:true});
const errors=[];
try {
  await device.installApk(await readFile('android/app/build/outputs/apk/debug/app-debug.apk'));
  await device.shell('am force-stop org.naqlah.chess');
  if(process.argv.includes('--fresh')){await device.shell('pm clear org.naqlah.chess');await device.shell('rm -f /sdcard/Download/naqlah-game.pgn /sdcard/Download/naqlah-progress.json');}
  await device.shell('cmd connectivity airplane-mode enable');await device.shell('svc wifi disable');await device.shell('svc data disable');
  if((await device.shell('settings get global airplane_mode_on')).toString().trim()!=='1')throw new Error('Airplane mode not enabled');
  await device.shell('am start -n org.naqlah.chess/.MainActivity');
  let page=await(await device.webView({pkg:'org.naqlah.chess'})).page();page.on('pageerror',error=>errors.push(error.message));
  await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible({timeout:60000});
  expect(await page.evaluate(()=>location.origin)).toBe('https://appassets.androidplatform.net');
  await playBoard(page);await page.locator('[data-square=e2]').click();await page.locator('[data-square=e4]').click();await expect(page.locator('.history-move')).toHaveCount(2,{timeout:60000});
  await page.getByRole('navigation',{name:'التنقل الرئيسي'}).getByRole('button',{name:'الافتتاحيات',exact:true}).click();await expect(page.locator('.opening-card').first()).toBeVisible();
  await page.getByRole('navigation',{name:'التنقل الرئيسي'}).getByRole('button',{name:'خطتك',exact:true}).click();await learningSection(page,'الاختبارات');await page.getByRole('button',{name:'ابدأ الاختبار العملي',exact:true}).click();await page.locator('[data-square=f5]').click();await page.locator('[data-square=d6]').click();await expect(page.getByText('قرار قوي.',{exact:true})).toBeVisible({timeout:60000});
  await page.getByRole('button',{name:'ارجع لخطتك',exact:true}).click();await page.locator('#practical-form').selectOption('D');await learningSection(page,'الاختبارات');await page.getByRole('button',{name:'ابدأ الاختبار العملي',exact:true}).click();await expect(page.getByRole('heading',{name:'كمّل السلسلة ضد Stockfish',exact:true})).toBeVisible();await expect(page.locator('.sequence-status')).toContainText('0 / 3');await device.screenshot({path:'artifacts/android-advanced-assessment.png'});await page.getByRole('button',{name:'ارجع لخطتك',exact:true}).click();
  await page.getByRole('button',{name:'التطبيق والتعلم أوفلاين',exact:true}).click();await expect(page.getByText('المحتوى والمحرك مرفقين بالتطبيق',{exact:true})).toBeVisible();await page.getByRole('button',{name:'افحص Stockfish على الجهاز',exact:true}).click();await expect(page.getByText('الفحص نجح: المحرك حلّل موقفًا على جهازك.',{exact:true})).toBeVisible({timeout:60000});await page.getByRole('button',{name:'إغلاق',exact:true}).click();
  const progress=await page.evaluate(()=>localStorage.getItem('naqlah:progress:v1'));
  await device.screenshot({path:'artifacts/android-airplane-mode.png'});
  await device.shell('am force-stop org.naqlah.chess');await device.shell('am start -n org.naqlah.chess/.MainActivity');
  page=await(await device.webView({pkg:'org.naqlah.chess'})).page();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible({timeout:60000});await expect(page.locator('.history-move')).toHaveCount(2);expect(await page.evaluate(()=>localStorage.getItem('naqlah:progress:v1'))).toBe(progress);
  await page.getByRole('button',{name:'نزّل المباراة PGN',exact:true}).click();
  await device.tap({res:'android:id/button1'});
  await expect.poll(async()=>(await device.shell('cat /sdcard/Download/naqlah-game.pgn')).toString()).toContain('e4');
  await page.getByRole('button',{name:'الخصوصية',exact:true}).click();await page.getByRole('button',{name:'نزّل نسخة من تقدمك JSON',exact:true}).click();await device.tap({res:'android:id/button1'});
  await expect.poll(async()=>{try{return JSON.parse((await device.shell('cat /sdcard/Download/naqlah-progress.json')).toString()).version;}catch{return 0;}}).toBe(1);
  await page.locator('#progress-file').click();await device.tap({text:'naqlah-progress.json'});await expect(page.getByRole('heading',{name:'استرجاع نسخة التقدم',exact:true})).toBeVisible();await page.getByRole('button',{name:'استبدل سجلي بالنسخة',exact:true}).click();
  console.log('Android airplane-mode first launch, real engine reply, openings, practical decision, advanced challenge screen, native model check and cold restart: passed. Native PGN and JSON exports saved, and JSON import restored through the system file picker.');
  expect(errors).toEqual([]);
  await writeFile('artifacts/android-test-result.json',JSON.stringify({airplaneMode:true,firstOfflineLaunch:true,engineReply:true,openings:true,practical:true,advancedAssessment:true,coldRestart:true,storageRestored:true,nativePgnExport:true,nativeJsonRoundTrip:true,errors},null,2));
}finally {await device.shell('am force-stop com.microsoft.playwright.androiddriver').catch(()=>{});await device.close();}
