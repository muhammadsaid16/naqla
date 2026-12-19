import {test,expect,type Page} from '@playwright/test';
import {Chess} from 'chess.js';
async function ready(page:Page,path='/#play/game'){await page.goto(path);if(path.includes('/online/'))await expect(page.locator('main .online-hub .board')).toBeVisible();else await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();}
async function friend(page:Page){await page.addInitScript(()=>{if(!localStorage.getItem('naqlah:game:v1'))localStorage.setItem('naqlah:game:v1',JSON.stringify({mode:'friend',started:true,pgn:'',color:'w',level:0,reviews:[]}));});await ready(page);}
async function move(page:Page,uci:string,scope='.game-column'){const board=page.locator(scope+' .board');await board.locator(`[data-square=${uci.slice(0,2)}]`).click();await board.locator(`[data-square=${uci.slice(2,4)}]`).click();}
async function center(page:Page,square:string,scope='.game-column'){const r=(await page.locator(`${scope} [data-square=${square}]`).boundingBox())!;return{x:r.x+r.width/2,y:r.y+r.height/2};}
async function settings(page:Page){await page.getByRole('button',{name:'إعدادات الرقعة',exact:true}).first().click();return page.getByRole('dialog',{name:'إعدادات الرقعة',exact:true});}

test('desktop drag animates legal moves, drawings never move pieces, and preferences persist',async({page})=>{
 await friend(page);const before=await page.locator('.board').getAttribute('data-fen');let a=await center(page,'e2'),b=await center(page,'e4');
 await page.mouse.move(a.x,a.y);await page.mouse.down({button:'right'});await page.mouse.move(b.x,b.y,{steps:8});await page.mouse.up({button:'right'});await expect(page.locator('.board-arrows .board-arrow')).toHaveAttribute('data-from','e2');await expect(page.locator('.board')).toHaveAttribute('data-fen',before!);
 await page.locator('[data-square=a1]').click({button:'right'});await expect(page.locator('[data-square=a1]')).toHaveClass(/user-marked/);await page.getByRole('button',{name:'امسح الرسومات',exact:true}).click();await expect(page.locator('.board-arrows')).toHaveCount(0);
 const modal=await settings(page);await modal.getByLabel('ألوان الرقعة',{exact:true}).selectOption('wood');await modal.getByLabel('شكل القطع',{exact:true}).selectOption('minimal');await modal.getByLabel('أصوات النقل والأخذ والكش',{exact:true}).check();await modal.getByRole('button',{name:'تم',exact:true}).click();
 await expect(page.locator('.board-shell')).toHaveAttribute('data-board-theme','wood');await expect(page.locator('[data-square=e2] .piece')).toHaveAttribute('src','/pieces/minimal/wP.svg');
 await page.evaluate(()=>{Object.assign(window,{pieceAnimations:0});const original=Element.prototype.animate;Element.prototype.animate=function(...args){if(this.classList.contains('piece'))(window as any).pieceAnimations++;return original.apply(this,args);};});
 a=await center(page,'e2');b=await center(page,'e4');await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:12});await expect(page.locator('.dragged-piece')).toBeVisible();await page.mouse.up();await expect(page.locator('[data-square=e4] .piece')).toBeVisible();await expect(page.locator('.dragged-piece')).toHaveCount(0);expect(await page.evaluate(()=>(window as any).pieceAnimations)).toBeGreaterThan(0);
 await page.reload();await expect(page.locator('.board-shell')).toHaveAttribute('data-board-theme','wood');await expect(page.locator('[data-square=e4] .piece')).toHaveAttribute('src','/pieces/minimal/wP.svg');const prefs=await settings(page);await expect(prefs.getByLabel('أصوات النقل والأخذ والكش',{exact:true})).toBeChecked();
});

test('captured pieces and material track the viewed position without inferring missing starting pieces',async({page})=>{
 await friend(page);for(const m of ['e2e4','d7d5','e4d5'])await move(page,m);await expect(page.getByLabel('مكاسب الأبيض',{exact:true}).locator('img')).toHaveCount(1);await expect(page.getByLabel('مكاسب الأبيض',{exact:true})).toContainText('+1');
 await page.getByRole('button',{name:'النقلة السابقة',exact:true}).click();await expect(page.getByLabel('مكاسب الأبيض',{exact:true}).locator('img')).toHaveCount(0);await expect(page.locator('.material-balance')).toHaveCount(0);await page.getByRole('button',{name:'ارجع للمباراة',exact:false}).click();await move(page,'d8d5');await expect(page.getByLabel('مكاسب الأسود',{exact:true}).locator('img')).toHaveCount(1);await expect(page.locator('.material-balance')).toHaveCount(0);
});

test('left click clears every drawing on empty, enemy and friendly squares without consuming the move',async({page})=>{
 await page.setViewportSize({width:1440,height:960});await friend(page);const board=page.locator('.game-column .board'),before=await board.getAttribute('data-fen');
 async function draw(from:string,to:string){const a=await center(page,from),b=await center(page,to);await page.mouse.move(a.x,a.y);await page.mouse.down({button:'right'});await page.mouse.move(b.x,b.y,{steps:5});await page.mouse.up({button:'right'});}
 for(const square of ['d4','e7','e2']){
  await draw('e2','e4');await draw('c2','c5');await draw('c2','b4');await page.locator('[data-square=a1]').click({button:'right'});
  await expect(board.locator('.board-arrow')).toHaveCount(3);await expect(board.locator('.user-marked')).toHaveCount(1);
  if(square==='d4')await page.screenshot({path:'artifacts/board-arrows-updated.png'});
  // Dismiss on press, including empty/opponent squares, before any move or mouse release.
  const p=await center(page,square);await page.mouse.move(p.x,p.y);await page.mouse.down();await expect(board.locator('.board-arrows')).toHaveCount(0);await expect(board.locator('.user-marked')).toHaveCount(0);await page.mouse.up();
  await expect(board).toHaveAttribute('data-fen',before!);
 }
 await expect(board.locator('[data-square=e2]')).toHaveAttribute('aria-pressed','true');await board.locator('[data-square=e4]').click();await expect(board.locator('[data-square=e4] .piece')).toBeVisible();
 // Dragging also dismisses drawings and still completes the intended move.
 await draw('e7','e5');const a=await center(page,'e7'),b=await center(page,'e5');await page.mouse.move(a.x,a.y);await page.mouse.down();await expect(board.locator('.board-arrows')).toHaveCount(0);await page.mouse.move(b.x,b.y,{steps:5});await page.mouse.up();await expect(board.locator('[data-square=e5] .piece')).toBeVisible();
});

test('sandbox plays both sides and a real engine response, then restores the saved match exactly',async({page})=>{
 await ready(page);const before=await page.locator('.game-column .board').getAttribute('data-fen'),saved=await page.evaluate(()=>localStorage.getItem('naqlah:game:v1'));
 await page.getByRole('button',{name:'جرّب نقلات من الموقف',exact:true}).click();const lab=page.getByRole('dialog',{name:'جرّب الفكرة وارجع',exact:true});await move(page,'e2e4','.variation-lab');await lab.getByRole('button',{name:'رد Stockfish',exact:true}).click();await expect(lab.locator('.variation span')).toHaveCount(2);await expect(lab.getByRole('status')).toContainText('من منظور الأبيض');
 await lab.getByRole('button',{name:'ابدأ الفرع من جديد',exact:true}).click();await expect(lab.locator('.board')).toHaveAttribute('data-fen',before!);await lab.getByRole('button',{name:'ارجع للموقف الأصلي',exact:true}).click();await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',before!);
 const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!));expect(after.pgn).toBe(JSON.parse(saved!).pgn);expect(after.reviews).toEqual([]);
});

test('coach draws a concrete threat and an explicitly revealed fork on the matching position',async({page})=>{
 await page.addInitScript(()=>{if(!localStorage.getItem('naqlah:game:v1'))localStorage.setItem('naqlah:game:v1',JSON.stringify({mode:'coach',started:true,pgn:'[SetUp "1"]\n[FEN "4k3/8/5p2/3p4/2N5/8/8/4K3 w - - 0 12"]\n\n*',color:'w',level:0,reviews:[]}));});await ready(page);await expect(page.locator('.arrow-red')).toHaveAttribute('data-to','c4');await expect(page.locator('.diagram-caption')).toContainText('c4');
 const before=await page.locator('.board').getAttribute('data-fen');await page.locator('[data-square=a1]').click();await expect(page.locator('.board-arrows')).toHaveCount(0);await expect(page.locator('.coach-marked')).toHaveCount(0);await expect(page.locator('.diagram-caption')).toHaveCount(0);await expect(page.locator('.board')).toHaveAttribute('data-fen',before!);
 // Parent rerenders must not resurrect a dismissed automatic diagram.
 await page.getByLabel('تعليقات المدرب',{exact:true}).selectOption('brief');await expect(page.locator('.board-arrows')).toHaveCount(0);
 await page.getByLabel('تعليقات المدرب',{exact:true}).selectOption('off');await expect(page.locator('.board-arrows')).toHaveCount(0);
 // A reviewed, legal fork supplied by the same local analysis contract.
 const fen='2r1k3/8/8/5N2/8/8/8/4K3 w - - 0 1',g=new Chess(fen);g.move('Nd6+');
 await page.evaluate(({fen,pgn})=>{const line={move:'f5d6',pv:['f5d6','e8d7','d6c8'],score:{kind:'cp',value:500},nodes:160000,depth:16};localStorage.setItem('naqlah:game:v1',JSON.stringify({started:true,mode:'coach',pgn,color:'w',level:0,reviews:[{id:'fork',fen,played:'f5d6',san:'Nd6+',color:'w',ply:1,best:line,actual:line,loss:0,grade:'best',stable:true,createdAt:Date.now(),motif:{kind:'fork',skill:'tactics',title:'شوكة بالحصان مع كش',explanation:'الحصان يهاجم الملك والرخ.',squares:['e8','c8']}}],resigned:true}));},{fen,pgn:g.pgn()});
 await page.reload();await page.getByRole('button',{name:'افهم النقلة',exact:true}).click();await page.getByRole('button',{name:'ورّيني الفكرة على الرقعة',exact:true}).click();await expect(page.locator('.board-arrows .arrow-orange')).toHaveCount(2);await expect(page.locator('.board-arrows .board-arrow[data-to=e8]')).toBeVisible();await page.getByRole('button',{name:'ارجع للمباراة',exact:false}).click();await expect(page.locator('.board-arrows')).toHaveCount(0);
});

test('online premove executes once if legal and cancels when a speculative pawn capture stays empty',async({browser})=>{
 const a=await browser.newPage(),b=await browser.newPage();try{await ready(a);await a.getByRole('button',{name:'أوضاع اللعب',exact:true}).click();await a.getByRole('button',{name:/العب أونلاين/}).click();await a.getByRole('button',{name:'اعمل دعوة لصديق',exact:true}).click();const url=await a.getByRole('textbox',{name:'رابط دعوة المباراة',exact:true}).inputValue();await ready(b,url);await expect(a.locator('.online-hub')).not.toContainText('في انتظار لاعب ينضم');
 const prefs=await settings(b);await prefs.getByLabel('تفعيل النقلة المسبقة',{exact:true}).check();await prefs.getByRole('button',{name:'تم',exact:true}).click();await move(b,'g8f6','.online-hub');await expect(b.locator('.premove-notice')).toContainText('g8f6');await expect(b.locator('.online-hub .variation')).toContainText('أول نقلة هتظهر هنا.');
 await move(a,'e2e4','.online-hub');await expect(a.locator('.online-hub .variation')).toContainText('Nf6');await expect(b.locator('.premove-notice')).toHaveCount(0);await move(b,'e7d6','.online-hub');await expect(b.locator('.premove-notice')).toContainText('e7d6');await move(a,'g1f3','.online-hub');await expect(b.locator('.premove-notice')).toContainText('غير قانونية');await expect(b.locator('.online-hub [data-square=e7] img')).toBeVisible();await expect(b.locator('.online-hub .variation')).not.toContainText('exd6');await expect(b.getByRole('button',{name:'جرّب نقلات من الموقف',exact:true})).toHaveCount(0);await expect(b.locator('.board-arrows')).toHaveCount(0);
 }finally{await a.close();await b.close();}
});

test('phone touch drag, cancelled gestures and reduced motion work without drawing controls',async({browser})=>{
 const context=await browser.newContext({viewport:{width:320,height:667},hasTouch:true,isMobile:true,reducedMotion:'reduce'}),page=await context.newPage();try{await friend(page);await page.evaluate(()=>{Object.assign(window,{pieceAnimations:0});const original=Element.prototype.animate;Element.prototype.animate=function(...args){if(this.classList.contains('piece'))(window as any).pieceAnimations++;return original.apply(this,args);};});const a=await center(page,'e2'),b=await center(page,'e4'),cdp=await context.newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:a.x,y:a.y}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:b.x,y:b.y}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await expect(page.locator('[data-square=e4] img')).toBeVisible();await expect(page.locator('.board')).toBeInViewport({ratio:1});expect(await page.evaluate(()=>(window as any).pieceAnimations)).toBe(0);
 const modal=await settings(page);await expect(modal.locator('.desktop-drawing-help')).toBeHidden();await modal.getByLabel('حروف وأرقام الرقعة',{exact:true}).uncheck();await modal.getByRole('button',{name:'تم',exact:true}).click();await expect(page.locator('.coordinate')).toHaveCount(0);await expect(page.getByRole('button',{name:'رسم',exact:false})).toHaveCount(0);
 const c=await center(page,'e7'),d=await center(page,'e5');const before=await page.locator('.board').getAttribute('data-fen');await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[c]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[d]});await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await expect(page.locator('.board')).toHaveAttribute('data-fen',before!);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.evaluate(()=>localStorage.setItem('naqlah:game:v1',JSON.stringify({mode:'coach',started:true,pgn:'[SetUp \"1\"]\n[FEN \"4k3/8/5p2/3p4/2N5/8/8/4K3 w - - 0 12\"]\n\n*',color:'w',level:0,reviews:[]})));await page.reload();await expect(page.locator('.board-arrows .arrow-red')).toBeVisible();await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeInViewport({ratio:1});const actions=await page.locator('.game-column>.game-actions').boundingBox(),nav=await page.locator('.sidebar').boundingBox();expect(actions!.y+actions!.height).toBeLessThanOrEqual(nav!.y);
 }finally{await context.close();}
});
