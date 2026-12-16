import {_android,expect} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
const device=(await _android.devices()).find(d=>d.serial()===(process.env.NAQLAH_ANDROID_SERIAL||'emulator-5554'));
if(!device)throw new Error('Start the Naqlah QA emulator. This test uses the published chess API.');
try{
 await device.shell('am force-stop org.naqlah.chess');await device.shell('cmd connectivity airplane-mode disable');await device.shell('svc wifi enable');await device.shell('svc data enable');await device.shell('am start -n org.naqlah.chess/.MainActivity');
 const page=await(await device.webView({pkg:'org.naqlah.chess'})).page();await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible({timeout:60000});
 const ready=await page.evaluate(async()=>{const r=await fetch('https://naqlah-chess-lab.mohamed-2673.chatgpt.site/api/chess',{cache:'no-store'});return r.ok&&(await r.json()).ready;});expect(ready).toBe(true);
 await page.getByRole('button',{name:'أوضاع اللعب',exact:true}).click();await page.getByRole('button',{name:'العب أونلاين',exact:false}).click();await page.locator('#online-name').fill('Naqlah Android QA');await page.getByRole('button',{name:'اعمل دعوة لصديق',exact:true}).click();await expect(page.getByRole('textbox',{name:'رابط دعوة المباراة',exact:true})).toHaveValue(/play\/online\/[a-f0-9]{16}/,{timeout:60000});
 await page.getByRole('button',{name:'إلغاء الانتظار',exact:true}).click();await expect(page.locator('.online-result')).toContainText('تعادل');
 await writeFile('artifacts/android-online-result.json',JSON.stringify({networkApiAllowed:true,publishedD1Invitation:true,cancelledWaitingRoom:true},null,2));console.log('Android online: published D1 API and invitation work through the restricted native network policy.');
}finally{await device.shell('am force-stop com.microsoft.playwright.androiddriver').catch(()=>{});await device.close();}
