import {test,expect,type Page} from '@playwright/test';

async function ready(page:Page,path='/#play'){await page.goto(path);await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();}
async function centered(page:Page,selector:string){
 await expect.poll(()=>page.locator(selector).evaluate(el=>{const a=el.getBoundingClientRect(),b=document.querySelector('main')!.getBoundingClientRect();return Math.abs((a.left+a.right-b.left-b.right)/2);})).toBeLessThan(3);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
}
for(const size of [{width:1920,height:1080},{width:1366,height:768},{width:320,height:667}])test(`play entry opens centered modes and a centered rush setup at ${size.width}px`,async({page})=>{
 await page.setViewportSize(size);await ready(page);
 await expect(page.getByRole('heading',{name:'اختار طريقة اللعب',exact:true})).toBeVisible();await expect(page.locator('.version-mode-card')).toHaveCount(8);await expect(page.locator('.game-column')).toBeHidden();await centered(page,'.play-menu');
 await page.getByRole('button',{name:'سباق الألغاز',exact:false}).click();await expect(page.locator('#rush-mode')).toBeVisible();await centered(page,'.training-entry');
 const modes=page.getByRole('button',{name:'أوضاع التمارين',exact:true});
 if(size.width<=760){await centered(page,'.training-modes-toggle');await expect(page.locator('.training-navigation .section-nav')).toBeHidden();await modes.click();}
 await centered(page,'.training-navigation .section-nav');
 if(size.width<=760)await modes.click();
 await expect(page.getByRole('button',{name:'ابدأ سباق الألغاز',exact:true})).toBeInViewport({ratio:1});
 await page.getByRole('navigation',{name:'التنقل الرئيسي',exact:true}).getByRole('button',{name:'العب واتعلّم',exact:true}).click();await expect(page.locator('.play-menu')).toBeVisible();
});
test('returning to Play preserves a friend game and resumes it only on request',async({page})=>{
 await ready(page);await page.getByRole('button',{name:'العب مع صديق',exact:false}).click();await page.getByRole('button',{name:'ابدأ مباراة على نفس الجهاز',exact:true}).click();
 await expect(page).toHaveURL(/#play\/game$/);await page.locator('[data-square=e2]').click();await page.locator('[data-square=e4]').click();const fen=await page.locator('.board').getAttribute('data-fen');
 await page.getByRole('navigation',{name:'التنقل الرئيسي',exact:true}).getByRole('button',{name:'تمارينك',exact:false}).click();await page.getByRole('navigation',{name:'التنقل الرئيسي',exact:true}).getByRole('button',{name:'العب واتعلّم',exact:true}).click();
 await expect(page.locator('.game-column')).toBeHidden();await expect(page.getByRole('button',{name:'كمّل مباراتك',exact:true})).toBeVisible();await page.reload();await expect(page.getByRole('button',{name:'كمّل مباراتك',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'كمّل مباراتك',exact:true}).click();await expect(page.locator('.board')).toHaveAttribute('data-fen',fen!);await page.reload();await expect(page.locator('.board')).toHaveAttribute('data-fen',fen!);await expect(page.locator('.board')).toBeVisible();
 await page.getByRole('button',{name:'أوضاع اللعب',exact:true}).click();await expect(page.locator('.play-menu')).toBeVisible();await page.goBack();await expect(page.locator('.board')).toBeVisible();await expect(page.locator('.board')).toHaveAttribute('data-fen',fen!);
});
test('a saved black game waits in the lobby before the engine replies',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('naqlah:game:v1',JSON.stringify({started:true,pgn:'',color:'b',level:0,reviews:[]})));
 await ready(page);await expect(page.locator('.board')).toHaveAttribute('data-fen',/^rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/RNBQKBNR w/);
 await page.getByRole('button',{name:'كمّل مباراتك',exact:true}).click();await expect(page.locator('.history-move')).toHaveCount(1);
});
test('the paired match workspace stays centered and grows after a taller viewport',async({page})=>{
 await page.setViewportSize({width:1920,height:768});await ready(page,'/#play/game');
 const bounds=()=>page.locator('.board').boundingBox();await expect(page.locator('.board')).toBeInViewport({ratio:1});const short=(await bounds())!.width;
 await page.setViewportSize({width:1920,height:1080});await expect.poll(async()=>(await bounds())!.width).toBeGreaterThan(short+100);
 await expect.poll(()=>page.evaluate(()=>{const board=document.querySelector('.board')!.getBoundingClientRect(),panel=document.querySelector('.match-side-panel')!.getBoundingClientRect(),main=document.querySelector('main')!.getBoundingClientRect();return Math.abs((Math.min(board.left,panel.left)+Math.max(board.right,panel.right)-main.left-main.right)/2);})).toBeLessThan(3);
 await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeInViewport({ratio:1});
});
