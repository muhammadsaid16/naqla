import {test,expect,type Page} from '@playwright/test';
import {taskBoard,taskDetails} from './navigation';

async function selectPuzzle(page:Page){
  await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:/^الصف الأخير/}).click();
  await expect(page.locator('.practice-heading h2')).toHaveText('الصف الأخير');
}
async function ready(page:Page){await page.goto('/#practice');await selectPuzzle(page);}
async function solve(page:Page){
  await taskBoard(page);
  await page.locator('.practice-layout [data-square=e1]').click();
  await page.locator('.practice-layout [data-square=e8]').click();
  await taskDetails(page);
  await expect(page.getByRole('button',{name:'أعد التمرين من البداية',exact:true})).toBeVisible();
}
const saved=(page:Page)=>page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:progress:v1')!));

test('real Stockfish practice preserves one mastery observation across restart and reload',async({page})=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await ready(page);await solve(page);
  const first=await saved(page);
  await page.getByRole('button',{name:'أعد التمرين من البداية',exact:true}).click();await solve(page);
  await page.reload();await selectPuzzle(page);await solve(page);
  const after=await saved(page);
  expect(after.schedules['mate-back-rank']).toMatchObject({attempts:3,successes:1,repetitions:1,memory:{reps:1}});
  expect(after.schedules['mate-back-rank'].memory).toEqual(first.schedules['mate-back-rank'].memory);
  expect(after.schedules['mate-back-rank'].due).toBe(first.schedules['mate-back-rank'].due);
  expect(after.skills).toEqual(first.skills);
  expect(errors).toEqual([]);
});
test('a hint survives leaving the exercise and cannot become independent mastery after reload',async({page})=>{
  await ready(page);await taskBoard(page);
  await page.getByRole('button',{name:'تلميح',exact:true}).click();
  await expect(page.getByText('ركّز على القطعة المظللة. لسه عليك تختار مربع الوصول.',{exact:true})).toBeVisible();
  await expect.poll(async()=>Boolean((await saved(page)).schedules['mate-back-rank']?.helpDay)).toBe(true);
  await page.reload();await selectPuzzle(page);await solve(page);
  const after=await saved(page);
  expect(after.skills.tactics.successes).toBe(0);
  expect(after.schedules['mate-back-rank'].successes).toBe(0);
  expect(after.schedules['mate-back-rank'].interval).toBe(0);
});
