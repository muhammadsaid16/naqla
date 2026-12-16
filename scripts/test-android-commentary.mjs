import {_android,expect} from '@playwright/test';
import {Chess} from 'chess.js';
import {writeFile} from 'node:fs/promises';
const device=(await _android.devices()).find(d=>d.serial()===(process.env.NAQLAH_ANDROID_SERIAL||'emulator-5554'));
if(!device)throw new Error('Start the Naqlah QA emulator first; this test clears its Naqlah data.');
const errors=[];
try{
 await device.shell('am force-stop org.naqlah.chess');await device.shell('pm clear org.naqlah.chess');await device.shell('cmd connectivity airplane-mode enable');await device.shell('svc wifi disable');await device.shell('svc data disable');
 expect((await device.shell('settings get global airplane_mode_on')).toString().trim()).toBe('1');
 const open=async()=>{await device.shell('am start -n org.naqlah.chess/.MainActivity');const page=await(await device.webView({pkg:'org.naqlah.chess'})).page();page.on('pageerror',e=>errors.push(e.message));await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible({timeout:60000});return page;};
 let page=await open();await page.getByRole('button',{name:'العب ضد بوت',exact:false}).click();await page.getByRole('button',{name:'اختار آدم',exact:true}).click();await page.getByRole('button',{name:'Coach Mode',exact:true}).click();await page.locator('#coach-assistance').selectOption('request');await page.getByRole('button',{name:'ابدأ اللعب',exact:true}).click();
 await expect(page.locator('.coach-bubble')).toHaveCount(1);await page.locator('[data-square=e2]').click();await page.locator('[data-square=e4]').click();await expect(page.locator('.history-move')).toHaveCount(2,{timeout:60000});await expect(page.getByRole('button',{name:'اسأل مدربي',exact:true})).toBeEnabled({timeout:60000});
 const comments=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')).comments);expect(comments.length).toBeGreaterThanOrEqual(3);expect(new Set(comments.map(c=>c.key)).size).toBe(comments.length);
 await device.shell('am force-stop org.naqlah.chess');page=await open();expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')).comments)).toEqual(comments);await expect(page.locator('.coach-mobile-peek')).toBeVisible();
 await page.getByLabel('تعليقات المدرب',{exact:true}).selectOption('off');const pgn=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')).pgn);const game=new Chess();game.loadPgn(pgn);const move=game.moves({verbose:true}).find(m=>m.from==='g1')??game.moves({verbose:true})[0];await page.locator(`[data-square=${move.from}]`).click();await page.locator(`[data-square=${move.to}]`).click();await expect(page.locator('.history-move')).toHaveCount(4,{timeout:60000});await expect(page.getByRole('button',{name:'اسأل مدربي',exact:true})).toBeEnabled({timeout:60000});
 await device.shell('am force-stop org.naqlah.chess');page=await open();await expect(page.getByLabel('تعليقات المدرب',{exact:true})).toHaveValue('off');await expect(page.locator('.coach-bubble')).toHaveCount(0);expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')).comments)).toEqual(comments);
 await page.getByLabel('تعليقات المدرب',{exact:true}).selectOption('chatty');await page.getByRole('button',{name:'تعليقات مدربي',exact:true}).click();await device.screenshot({path:'artifacts/android-commentary.png'});expect(errors).toEqual([]);
 await writeFile('artifacts/android-commentary-result.json',JSON.stringify({airplaneMode:true,realEngineComments:true,immediateColdRestartPreserved:true,frequencyOffPreserved:true,noDuplicates:true,errors},null,2));console.log('Android commentary: real-engine feedback, conversation checkpoint and off preference passed offline.');
}finally{await device.shell('am force-stop com.microsoft.playwright.androiddriver').catch(()=>{});await device.close();}
