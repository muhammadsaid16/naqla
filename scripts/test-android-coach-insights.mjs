import {coachSection,playBoard,playReview,taskDetails} from './workspace-navigation.mjs';
import { _android, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
const device=(await _android.devices()).find(d=>d.serial()===(process.env.NAQLAH_ANDROID_SERIAL||'emulator-5554'));
if(!device)throw new Error('Start the Naqlah QA emulator first. This test clears its Naqlah data.');
const errors=[];
try {
  await device.shell('am force-stop org.naqlah.chess');await device.shell('pm clear org.naqlah.chess');
  await device.shell('cmd connectivity airplane-mode enable');await device.shell('svc wifi disable');await device.shell('svc data disable');
  expect((await device.shell('settings get global airplane_mode_on')).toString().trim()).toBe('1');
  await device.shell('am start -n org.naqlah.chess/.MainActivity');
  let page=await(await device.webView({pkg:'org.naqlah.chess'})).page();page.on('pageerror',e=>errors.push(e.message));
  await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible({timeout:60000});
  await page.getByRole('button',{name:'الأدوات',exact:true}).click();await page.getByRole('button',{name:'حلّل مباراة PGN',exact:true}).click();await page.locator('#pgn-input').fill('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3');await page.getByRole('button',{name:'افتح المباراة',exact:true}).click();await taskDetails(page);await page.getByRole('button',{name:'ابدأ تحليل 4 نقلة',exact:true}).click();await expect(page.getByRole('button',{name:'أضف التحليل والتمارين لتقدمي',exact:true})).toBeEnabled({timeout:60000});await page.getByRole('button',{name:'أضف التحليل والتمارين لتقدمي',exact:true}).click();
  await page.getByRole('navigation').getByRole('button',{name:'خطتك',exact:true}).click();
  await coachSection(page,'افتتاحياتي');await expect(page.getByRole('region',{name:'افتتاحيات من مبارياتك',exact:true})).toContainText('الافتتاح الإيطالي');await coachSection(page,'تقرير الأسبوع');await expect(page.getByRole('region',{name:'تقرير المدرب الأسبوعي',exact:true})).toContainText('البيانات مش كفاية');
  await coachSection(page,'معمل الدفاع');await page.getByRole('region',{name:'معمل الدفاع',exact:true}).getByRole('button',{name:'ابدأ: حوّل غلطة الخصم لفوز',exact:true}).click();await expect(page.locator('#training-scenario')).toHaveValue('punish-rook');await page.getByRole('button',{name:'ابدأ المباراة',exact:true}).click();
  await playBoard(page);await page.locator('[data-square=f1]').click();await page.locator('[data-square=d1]').click();await expect(page.locator('.history-move')).toHaveCount(2,{timeout:60000});
  await playReview(page);await page.getByRole('button',{name:'افهم النقلة',exact:true}).click();await page.getByRole('button',{name:'اسأل مدرّبك عن البدائل',exact:true}).click();await page.getByRole('button',{name:'الشرح مش واضح',exact:true}).click();await page.getByRole('button',{name:'ورّيني الخطوة الجاية',exact:true}).click();await expect(page.getByRole('region',{name:'شرح خطوة بخطوة',exact:true})).toContainText('أخذ الرخ على d1');await page.getByRole('button',{name:'إغلاق',exact:true}).click();
  const fen=await page.locator('.board').getAttribute('data-fen');
  await device.shell('am force-stop org.naqlah.chess');await device.shell('am start -n org.naqlah.chess/.MainActivity');
  page=await(await device.webView({pkg:'org.naqlah.chess'})).page();page.on('pageerror',e=>errors.push(e.message));await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible({timeout:60000});await expect(page.locator('.board')).toHaveAttribute('data-fen',fen);
  const restored=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')));expect(restored.games).toHaveLength(1);expect(restored.games[0].source).toBe('import');expect(restored.reviews.some(r=>r.source==='training')).toBe(true);
  await page.getByRole('navigation').getByRole('button',{name:'خطتك',exact:true}).click();await coachSection(page,'افتتاحياتي');await expect(page.getByRole('region',{name:'افتتاحيات من مبارياتك',exact:true})).toContainText('الافتتاح الإيطالي');
  expect(errors).toEqual([]);await device.screenshot({path:'artifacts/android-coach-insights.png'});
  await writeFile('artifacts/android-coach-insights-result.json',JSON.stringify({airplaneMode:true,offlineImport:true,personalOpening:true,weeklyInsufficientData:true,stepwiseCapture:true,defenseLocalEngine:true,coldRestartPreserved:true,errors},null,2));
  console.log('Android coach additions: offline import, personal opening, weekly report, stepwise explanation, real defense decision and cold restart passed.');
}finally{await device.shell('am force-stop com.microsoft.playwright.androiddriver').catch(()=>{});await device.close();}
