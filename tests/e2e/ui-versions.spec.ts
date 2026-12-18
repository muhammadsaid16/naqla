import {test,expect,type Page} from '@playwright/test';

const versions=['v1','v2','v3'] as const;
const sizes=[{width:1366,height:768},{width:1024,height:768},{width:390,height:844},{width:320,height:667},{width:844,height:390}];
async function ready(page:Page){await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();}
async function noOverflow(page:Page){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
async function boardFits(page:Page){
 const board=await page.locator('.game-column .board').boundingBox();expect(board).not.toBeNull();
 expect(board!.y).toBeGreaterThanOrEqual(0);expect(board!.y+board!.height).toBeLessThanOrEqual(page.viewportSize()!.height-(page.viewportSize()!.width<=760?72:0));
 await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeInViewport({ratio:1});
}
for(const version of versions){
 for(const size of sizes){
  test(`${version} ${size.width}px has usable modes, full board and functional section navigation`,async({page})=>{
   const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));await page.setViewportSize(size);
   await page.goto(`/${version}`);await ready(page);await expect(page.locator('.ui-version-options a[aria-current=page]')).toContainText(version.toUpperCase());
   await expect(page.locator('.version-mode-card')).toHaveCount(8);await expect(page.getByRole('button',{name:'ابدأ مع المدرب',exact:false})).toBeInViewport();await noOverflow(page);
   await page.screenshot({path:`artifacts/ui-${version}-${size.width}-home.png`,fullPage:true});
   await page.getByRole('button',{name:'استكشف الرقعة',exact:true}).click();await expect(page.locator('.game-column .board')).toBeVisible();await boardFits(page);await noOverflow(page);
   await page.screenshot({path:`artifacts/ui-${version}-${size.width}-board.png`});
   const nav=page.getByRole('navigation',{name:'التنقل الرئيسي',exact:true});
   for(const [name,content] of [['الافتتاحيات','.openings-library'],['تمارينك','.practice-hub'],['خطتك','.learning-home'],['تقدّمك','.progress-view']]){
    await nav.getByRole('button',{name,exact:true}).click();await expect(nav.getByRole('button',{name,exact:true})).toHaveAttribute('aria-current','page');await expect(page.locator(content)).toBeVisible();await noOverflow(page);
    expect(new URL(page.url()).pathname).toBe('/'+version);
   }
   await nav.getByRole('button',{name:'العب واتعلّم',exact:true}).click();await expect(page.locator('.version-mode-card')).toHaveCount(8);await expect(page.locator('.game-column')).toBeHidden();
   expect(errors).toEqual([]);
  });
 }
 test(`${version} plays real Coach moves and switches versions without losing the match`,async({page})=>{
  await page.goto('/'+version);await ready(page);await page.getByRole('button',{name:'ابدأ مع المدرب',exact:false}).click();await page.locator('#coach-assistance').selectOption('request');await page.getByRole('button',{name:'ابدأ اللعب',exact:true}).click();
  await page.locator('[data-square=e2]').click();await page.locator('[data-square=e4]').click();await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();await expect(page.locator('.history-move')).toHaveCount(2);await expect(page.locator('.coach-column .grade-badge')).toHaveCount(1);
  const fen=await page.locator('.game-column .board').getAttribute('data-fen');const marker=await page.evaluate(()=>{const marker=crypto.randomUUID();Object.assign(window,{uiSessionMarker:marker});return marker;});
  await expect(page.locator('.ui-version-options a').first()).toHaveAttribute('href','/v1#play/game');
  for(const next of versions.filter(item=>item!==version)){
   await page.getByRole('navigation',{name:'اختيار تصميم الواجهة',exact:true}).getByRole('link',{name:next.toUpperCase(),exact:false}).click();
   await expect(page).toHaveURL(new RegExp('/'+next+'#play/game$'));await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',fen!);await expect(page.locator('.history-move')).toHaveCount(2);await boardFits(page);
   expect(await page.evaluate(()=>(window as any).uiSessionMarker)).toBe(marker);
  }
  await page.goBack();await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',fen!);
  await page.reload();await ready(page);await expect(page.locator('.history-move')).toHaveCount(2);await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',fen!);
  await page.getByRole('link',{name:'الموقع الرئيسي',exact:true}).click();await expect(page).toHaveURL(/\/#play\/game$/);await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',fen!);await expect(page.locator('html')).toHaveAttribute('data-ui','v2');await expect(page.locator('meta[name=robots]')).toHaveCount(0);await expect(page.locator('.ui-version-switcher')).toHaveCount(0);
 });
}

test('version selection supports keyboard, reduced motion, large text and a solid material fallback',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.emulateMedia({reducedMotion:'reduce',contrast:'more'});await page.goto('/v2');await ready(page);
 await page.evaluate(()=>{document.documentElement.style.fontSize='125%';});await noOverflow(page);
 const link=page.getByRole('navigation',{name:'اختيار تصميم الواجهة'}).getByRole('link',{name:'V3',exact:false});await link.focus();await expect(link).toBeFocused();await page.keyboard.press('Enter');await expect(page).toHaveURL(/\/v3$/);await noOverflow(page);
 await expect(page.locator('.version-mode-card').first()).toHaveCSS('transform','none');
});

for(const size of [{width:1366,height:768},{width:320,height:667}]){
 test(`Studio is the main interface at ${size.width}px and preserves saved games`,async({page})=>{
  await page.setViewportSize(size);await page.goto('/?studio=selected');await ready(page);
  await expect(page.locator('html')).toHaveCSS('color-scheme','light');await expect(page.locator('.design-lobby-v2')).toBeVisible();await expect(page.locator('.ui-version-switcher')).toHaveCount(0);await expect(page.locator('meta[name=robots]')).toHaveCount(0);await expect(page).toHaveTitle('نقلة | كل نقلة بتعلّمك');await noOverflow(page);
  const nav=await page.locator('.sidebar').boundingBox();if(size.width>760){expect(nav!.width).toBeGreaterThan(size.width*.8);expect(nav!.height).toBeLessThan(100);}
  await page.getByRole('button',{name:'العب مع صديق',exact:false}).click();await page.getByRole('button',{name:'ابدأ مباراة على نفس الجهاز',exact:true}).click();await page.locator('[data-square=e2]').click();await page.locator('[data-square=e4]').click();
  const fen=await page.locator('.game-column .board').getAttribute('data-fen');await page.reload();await ready(page);await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',fen!);await expect(page.locator('html')).toHaveCSS('color-scheme','light');
  const board=await page.locator('.game-column .board').boundingBox();expect(board!.y+board!.height).toBeLessThanOrEqual(size.height-(size.width<=760?72:0));await expect(page.locator('.game-column .board [data-square]')).toHaveCount(64);await noOverflow(page);
  await page.screenshot({path:`artifacts/studio-main-${size.width}.png`});
 });
}
