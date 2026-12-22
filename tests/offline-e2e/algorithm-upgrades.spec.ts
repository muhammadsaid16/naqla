import {test,expect,type Page} from '@playwright/test';
const ready=async(page:Page)=>expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
async function prepare(page:Page){
  await page.goto('/');await ready(page);
  await page.getByRole('button',{name:'التطبيق والتعلم أوفلاين',exact:true}).click();
  await page.getByRole('button',{name:'نزّل الدروس وStockfish للأوفلاين',exact:true}).click();
  await expect(page.getByText(/نسخة أوفلاين كاملة محفوظة/)).toBeVisible();
  await page.getByRole('button',{name:'إغلاق',exact:true}).click();
}
test('FSRS memory is created and restored entirely offline, with the bundled license available',async({page,context})=>{
  await prepare(page);await page.close();await context.setOffline(true);
  const cold=await context.newPage();await cold.goto('/#practice');await ready(cold);
  await cold.getByRole('button',{name:/الصف الأخير/}).click();
  await cold.locator('[data-square=e1]').click();await cold.locator('[data-square=e8]').click();
  await expect.poll(async()=>cold.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).schedules['mate-back-rank']?.memory?.reps)).toBe(1);
  const memory=await cold.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).schedules['mate-back-rank'].memory);
  await cold.reload();await ready(cold);
  expect(await cold.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!).schedules['mate-back-rank'].memory)).toEqual(memory);
  expect(await cold.evaluate(async()=>{const r=await fetch('/licenses/ts-fsrs-MIT.txt');return r.ok&&(await r.text()).includes('Open Spaced Repetition');})).toBe(true);
});
test('the real offline coach explains both branches after a cold load',async({page,context})=>{
  await prepare(page);
  await page.evaluate(()=>localStorage.setItem('naqlah:game:v1',JSON.stringify({started:true,mode:'coach',assistance:'auto',color:'w',level:0,reviews:[],pgn:'[SetUp "1"]\n[FEN "3r2k1/7p/8/8/8/8/4Q2P/4K3 w - - 0 20"]\n\n*'})));
  await page.close();await context.setOffline(true);const cold=await context.newPage();
  await cold.goto('/#play/game');await ready(cold);
  await cold.locator('[data-square=e2]').click();await cold.locator('[data-square=d2]').click();
  await expect(cold.locator('.coach-intervention')).toBeVisible();
  await cold.getByRole('button',{name:'افتح مراجعة النقلات',exact:true}).click();await cold.getByRole('button',{name:'افهم النقلة',exact:true}).click();
  await expect(cold.locator('.explanation')).toContainText('نقلتك:');await expect(cold.locator('.explanation')).toContainText('اختيار المحرك:');
  await expect(cold.locator('.explanation')).toContainText('Rxd2');
});
