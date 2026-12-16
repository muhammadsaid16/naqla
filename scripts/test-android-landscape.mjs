import {_android,expect} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
const device=(await _android.devices()).find(d=>d.serial()===(process.env.NAQLAH_ANDROID_SERIAL||'emulator-5554'));
if(!device)throw new Error('Start the Naqlah QA emulator first.');
try{
 await device.shell('am force-stop org.naqlah.chess');await device.shell('am start -n org.naqlah.chess/.MainActivity');let page=await(await device.webView({pkg:'org.naqlah.chess'})).page();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible({timeout:60000});
 await device.shell('settings put system accelerometer_rotation 0');await device.shell('settings put system user_rotation 1');await expect.poll(()=>page.evaluate(()=>innerWidth>innerHeight)).toBe(true);
 await page.evaluate(()=>scrollTo(0,0));await expect.poll(()=>page.locator('.game-column .board').evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.width>=120&&document.documentElement.scrollWidth<=innerWidth;})).toBe(true);await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeInViewport({ratio:1});
 const geometry=await page.locator('.game-column .board').evaluate(el=>{const r=el.getBoundingClientRect();return{width:innerWidth,height:innerHeight,board:{top:r.top,bottom:r.bottom,edge:r.width}};});await device.screenshot({path:'artifacts/android-landscape.png'});await writeFile('artifacts/android-landscape-result.json',JSON.stringify(geometry,null,2));console.log('Android landscape: full board and main controls visible offline.');
}finally{await device.shell('settings put system user_rotation 0');await device.shell('am force-stop com.microsoft.playwright.androiddriver').catch(()=>{});await device.close();}
