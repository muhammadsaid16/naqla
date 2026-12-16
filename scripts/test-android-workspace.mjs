import {_android,expect} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import {learningSection,taskDetails,playBoard,playCoach} from './workspace-navigation.mjs';
const device=(await _android.devices()).find(d=>d.serial()===(process.env.NAQLAH_ANDROID_SERIAL||'emulator-5554'));
if(!device)throw new Error('Start the Naqlah QA emulator; this test clears its Naqlah app data.');
const errors=[],bounds=[];
try{
 await device.shell('am force-stop org.naqlah.chess');await device.shell('pm clear org.naqlah.chess');await device.shell('cmd connectivity airplane-mode enable');await device.shell('svc wifi disable');await device.shell('svc data disable');
 expect((await device.shell('settings get global airplane_mode_on')).toString().trim()).toBe('1');
 async function open(){await device.shell('am start -n org.naqlah.chess/.MainActivity');const p=await(await device.webView({pkg:'org.naqlah.chess'})).page();p.on('pageerror',e=>errors.push(e.message));await expect(p.getByText('المحرك جاهز',{exact:true})).toBeVisible({timeout:60000});return p;}
 let page=await open();
 async function fits(name){await page.evaluate(()=>scrollTo(0,0));await expect.poll(async()=>page.locator('.board').first().evaluate(el=>{const r=el.getBoundingClientRect(),rail=document.querySelector('.sidebar').getBoundingClientRect();return r.top>=0&&r.bottom<=rail.top&&r.left>=0&&r.right<=innerWidth&&document.documentElement.scrollWidth<=innerWidth;})).toBe(true);bounds.push({name,...await page.locator('.board').first().evaluate(el=>{const r=el.getBoundingClientRect();return{top:r.top,bottom:r.bottom,edge:r.width,height:innerHeight};})});}
 const nav=name=>page.getByRole('navigation',{name:'التنقل الرئيسي',exact:true}).getByRole('button',{name,exact:true}).click();
 await fits('play-home');await page.getByRole('button',{name:'أوضاع اللعب',exact:true}).click();await page.getByRole('button',{name:/العب مع المدرب/}).click();await page.locator('#coach-assistance').selectOption('request');await page.getByRole('button',{name:'ابدأ اللعب',exact:true}).click();await fits('coach-game');await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeInViewport({ratio:1});
 await page.locator('[data-square=e2]').click();await page.locator('[data-square=e4]').click();await expect(page.locator('.history-move')).toHaveCount(2,{timeout:60000});await playCoach(page);await expect(page.getByLabel('تعليقات المدرب',{exact:true})).toBeInViewport();const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')));await playBoard(page);await fits('after-real-engine-turn');
 await nav('تمارينك');await fits('practice');await page.locator('[data-square=e1]').click();await page.locator('[data-square=e8]').click();await expect(page.getByRole('button',{name:'التمرين اللي بعده',exact:true})).toBeInViewport({ratio:1});
 await nav('الافتتاحيات');await page.locator('.opening-card').first().getByRole('button',{name:'افهم الافتتاح',exact:true}).click();await fits('opening');
 await nav('العب واتعلّم');await page.getByRole('button',{name:'الأدوات',exact:true}).click();await page.getByRole('button',{name:'حلّل مباراة PGN',exact:true}).click();await page.locator('#pgn-input').fill('1. e4 e5 *');await page.getByRole('button',{name:'افتح المباراة',exact:true}).click();await fits('imported-game');await taskDetails(page);await page.getByRole('button',{name:'ابدأ تحليل 1 نقلة',exact:true}).click();await expect(page.getByRole('button',{name:'أضف التحليل والتمارين لتقدمي',exact:true})).toBeEnabled({timeout:60000});
 for(const task of ['coach','practical','calculation','lesson','ending']){
  await nav('خطتك');
  if(task==='coach')await page.getByRole('button',{name:'ابدأ جلستي مع المدرب',exact:true}).click();
  if(task==='practical'){await learningSection(page,'الاختبارات');await page.getByRole('button',{name:'ابدأ الاختبار العملي',exact:true}).click();}
  if(task==='calculation'){await learningSection(page,'تدريبات إضافية');await page.getByRole('button',{name:'افتح تحدّي الحساب',exact:true}).click();}
  if(task==='lesson'){await learningSection(page,'الدروس');await page.getByRole('button',{name:'افتح الدرس',exact:true}).first().click();}
  if(task==='ending'){await learningSection(page,'تدريبات إضافية');await page.getByRole('button',{name:'تدرّب على نهاية كاملة',exact:true}).click();await page.getByRole('button',{name:'ابدأ النهاية',exact:true}).first().click();}
  await fits(task);await taskDetails(page);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await nav('العب واتعلّم');await device.shell('am force-stop org.naqlah.chess');page=await open();expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')).pgn)).toBe(saved.pgn);await fits('cold-restart');
 await device.screenshot({path:'artifacts/android-workspace.png'});expect(errors).toEqual([]);await writeFile('artifacts/android-workspace-result.json',JSON.stringify({airplaneMode:true,realStockfishTurn:true,coldRestartPreserved:true,bounds,errors},null,2));console.log('Android offline workspace: all boards, direct panes, real engine, next action and cold restart passed.');
}finally{await device.shell('am force-stop com.microsoft.playwright.androiddriver').catch(()=>{});await device.close();}
