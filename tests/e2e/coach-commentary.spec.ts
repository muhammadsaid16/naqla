import {test,expect,type Page} from '@playwright/test';
import {Chess} from 'chess.js';
const gameKey='naqlah:game:v1';
const ready=async(page:Page)=>{await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();};
async function move(page:Page,uci:string){await page.locator(`[data-square=${uci.slice(0,2)}]`).click();await page.locator(`[data-square=${uci.slice(2,4)}]`).click();}
async function saved(page:Page){return page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),gameKey);}
async function seed(page:Page,fen:string,options:Record<string,unknown>={}){
 await page.goto('/#play/game');await page.evaluate(({key,fen,options})=>localStorage.setItem(key,JSON.stringify({started:true,mode:'coach',pgn:`[SetUp "1"]\n[FEN "${fen}"]\n\n*`,color:'w',level:0,reviews:[],...options})),{key:gameKey,fen,options});await page.reload();await ready(page);
}
test('real-engine coach comments vary, persist without duplication and rewind with undo',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await ready(page);
 await page.getByRole('button',{name:'العب مع المدرب',exact:false}).click();await page.locator('#coach-assistance').selectOption('request');await page.getByRole('button',{name:'ابدأ اللعب',exact:true}).click();
 await expect(page.locator('.coach-bubble')).toHaveCount(1);await expect(page.locator('.coach-bubble').last()).toContainText('صف البداية');await move(page,'e2e4');await expect(page.locator('.history-move')).toHaveCount(2);
 const game=new Chess();game.loadPgn((await saved(page)).pgn);const candidate=game.moves({verbose:true}).find(m=>m.from==='g1')??game.moves({verbose:true})[0];await move(page,candidate.from+candidate.to);
 await expect(page.locator('.history-move')).toHaveCount(4);await expect(page.getByRole('button',{name:'اسأل مدربي',exact:true})).toBeEnabled();
 const before=(await saved(page)).comments;expect(before.length).toBeGreaterThanOrEqual(5);expect(new Set(before.map((c:any)=>c.key)).size).toBe(before.length);expect(before.every((c:any)=>!c.text.includes('{'))).toBe(true);
 await page.locator('.comment-transcript summary').click();await expect(page.getByRole('list',{name:'تعليقات المدرب السابقة'})).toBeVisible();await page.reload();await ready(page);expect((await saved(page)).comments).toEqual(before);
 await page.getByRole('button',{name:'تراجع عن آخر دور',exact:true}).click();await expect(page.locator('.history-move')).toHaveCount(2);
 const rewound=(await saved(page)).comments;expect(rewound.every((c:any)=>c.ply<=2)).toBe(true);expect(rewound.at(-1).kind).toBe('undo');
 await page.getByRole('button',{name:'أوضاع اللعب',exact:true}).click();await page.getByRole('button',{name:'العب مع صديق',exact:false}).click();await page.getByRole('button',{name:'ابدأ مباراة على نفس الجهاز',exact:true}).click();await expect(page.getByRole('region',{name:'تعليقات المدرب أثناء اللعب'})).toHaveCount(0);expect((await saved(page)).comments).toEqual([]);expect(errors).toEqual([]);
});
test('a real capturable piece is named and counted as help; off stays off across moves and reloads',async({page})=>{
 await seed(page,'4k3/8/5p2/3p4/2N5/8/8/4K3 w - - 0 12');
 await expect(page.locator('.coach-bubble[data-kind=threat]')).toContainText('c4');await expect.poll(async()=>(await saved(page)).assisted).toBe(true);
 const before=(await saved(page)).comments;await page.getByLabel('تعليقات المدرب',{exact:true}).selectOption('off');await expect(page.locator('.coach-bubble')).toHaveCount(0);
 await move(page,'c4b6');await expect(page.locator('.history-move')).toHaveCount(2);expect((await saved(page)).comments).toEqual(before);
 await page.reload();await ready(page);await expect(page.getByLabel('تعليقات المدرب',{exact:true})).toHaveValue('off');await expect(page.locator('.coach-bubble')).toHaveCount(0);
});
test('mate feedback is terminal, survives reload once, and is removed when taking back the mate',async({page})=>{
 const game=new Chess();for(const san of ['f3','e5','g4','Qh4#'])game.move(san);
 await seed(page,game.fen(),{pgn:game.pgn()});await expect(page.locator('.coach-bubble[data-kind=loss]')).toBeVisible();const before=(await saved(page)).comments;await page.reload();await ready(page);expect((await saved(page)).comments).toEqual(before);
 await page.getByRole('button',{name:'تراجع عن آخر دور',exact:true}).click();await expect(page.locator('.history-move')).toHaveCount(2);expect((await saved(page)).comments.some((c:any)=>c.kind==='loss')).toBe(false);
});
test('320px coach conversation stays readable and offers its mobile board shortcut',async({page})=>{
 await page.setViewportSize({width:320,height:812});await seed(page,'4k3/8/5p2/3p4/2N5/8/8/4K3 w - - 0 12');
 await expect(page.getByRole('navigation',{name:'لوحة المباراة',exact:true})).toBeVisible();await page.getByRole('button',{name:'تعليقات مدربي',exact:true}).click();await expect(page.getByLabel('تعليقات المدرب',{exact:true})).toBeInViewport();
 await page.getByLabel('تعليقات المدرب',{exact:true}).selectOption('brief');await page.reload();await ready(page);await page.getByRole('button',{name:'تعليقات مدربي',exact:true}).click();await expect(page.getByLabel('تعليقات المدرب',{exact:true})).toHaveValue('brief');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.emulateMedia({reducedMotion:'reduce'});await expect(page.locator('.coach-bubble').last()).toHaveCSS('animation-name','none');
});

test('custom positions explain the actual rook file and both double-check attackers',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await seed(page,'6k1/7p/8/8/8/8/7P/R5K1 w - - 0 20');
 await expect(page.locator('.coach-bubble')).toContainText('a1');await expect(page.locator('.coach-bubble')).toContainText('مفتوح');
 const before=(await saved(page)).comments;expect(before.at(-1).topic).toBe('rook-file:a');
 await page.reload();await ready(page);expect((await saved(page)).comments).toEqual(before);
 await seed(page,'4r1k1/8/8/8/1b6/8/8/4K3 w - - 0 20');
 const bubble=page.locator('.coach-bubble[data-kind=check]');
 await expect(bubble).toContainText('كش مزدوج');await expect(bubble).toContainText('e8');await expect(bubble).toContainText('b4');
 expect(errors).toEqual([]);
});

test('a real mistake explains a legal searched reply, records assistance and rewinds the explanation',async({page})=>{
 await seed(page,'3r2k1/7p/8/8/8/8/4Q2P/4K3 w - - 0 20',{assistance:'auto'});
 expect((await saved(page)).assisted??false).toBe(false);
 await move(page,'e2d2');await expect(page.locator('.coach-intervention')).toBeVisible();
 const bubble=page.locator('.coach-bubble[data-kind=continuation]');
 await expect(bubble).toContainText('Rxd2');await expect(bubble).toContainText('الوزير');
 await expect(bubble).toContainText('مش معناه إن كل الردود إجبارية');
 const data=await saved(page);expect(data.assisted).toBe(true);expect(data.comments.at(-1).kind).toBe('continuation');
 const review=data.reviews.at(-1), replay=new Chess(review.fen);
 for(const raw of review.actual.pv.slice(0,3))expect(replay.move({from:raw.slice(0,2),to:raw.slice(2,4),promotion:raw[4]})).toBeTruthy();
 await page.reload();await ready(page);await expect(page.locator('.coach-bubble[data-kind=continuation]')).toBeVisible();
 await page.getByRole('button',{name:'تراجع عن آخر دور',exact:true}).click();
 expect((await saved(page)).comments.some((c:{kind:string})=>c.kind==='continuation')).toBe(false);
});
