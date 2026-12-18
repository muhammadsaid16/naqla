import {test,expect,type Page} from '@playwright/test';
import {Chess} from 'chess.js';

const screenshotFen='rnbqkb1r/p4pp1/2pppn1p/1p6/3NP3/2NB4/PPPP1PPP/R1BQK2R w KQkq - 2 7';
async function position(page:Page,fen:string,color:'w'|'b'='w'){
 await page.addInitScript(({fen,color})=>{if(!localStorage.getItem('naqlah:game:v1'))localStorage.setItem('naqlah:game:v1',JSON.stringify({started:true,mode:'friend',pgn:`[SetUp "1"]\n[FEN "${fen}"]\n\n*`,color,level:0,reviews:[]}));},{fen,color});
 await page.goto('/#play/game');await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',fen);
}
async function center(page:Page,square:string){const box=(await page.locator(`[data-square=${square}]`).boundingBox())!;return{x:box.x+box.width/2,y:box.y+box.height/2};}
for(const target of ['g1','h1'])test(`castles from the reported position by clicking king then ${target}`,async({page})=>{
 await position(page,screenshotFen);await page.locator('[data-square=e1]').click();await expect(page.locator('[data-square=g1] .move-dot')).toBeVisible();await page.locator(`[data-square=${target}]`).click();
 const expected=new Chess(screenshotFen);expected.move('O-O');await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',expected.fen());
 await expect(page.locator('[data-square=g1] .piece')).toHaveAttribute('src','/pieces/wK.svg');await expect(page.locator('[data-square=f1] .piece')).toHaveAttribute('src','/pieces/wR.svg');
 await expect.poll(async()=>{const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!).pgn);const game=new Chess();game.loadPgn(saved);return game.fen();}).toBe(expected.fen());
 await page.reload();await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',expected.fen());
});

for(const [color,side,target] of [['w','king','g1'],['w','queen','a1'],['b','king','h8'],['b','queen','c8']] as const)test(`drag ${color} ${side} castling to ${target} moves king and rook together`,async({page})=>{
 const fen=`r3k2r/8/8/8/8/8/8/R3K2R ${color} KQkq - 0 1`,rank=color==='w'?'1':'8';await position(page,fen,color);
 const a=await center(page,`e${rank}`),b=await center(page,target);await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:10});await page.mouse.up();
 const expected=new Chess(fen);expected.move(side==='king'?'O-O':'O-O-O');await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',expected.fen());
});

test('keyboard king-to-rook castling uses the same legal move',async({page})=>{
 await position(page,screenshotFen);await page.locator('[data-square=e1]').focus();await page.keyboard.press('Enter');await page.locator('[data-square=h1]').focus();await page.keyboard.press('Space');
 const expected=new Chess(screenshotFen);expected.move('O-O');await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',expected.fen());
});

test('touch king-to-rook castling works on a phone',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 try{const page=await context.newPage();await position(page,screenshotFen);await page.locator('[data-square=e1]').tap();await page.locator('[data-square=h1]').tap();const expected=new Chess(screenshotFen);expected.move('O-O');await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',expected.fen());}finally{await context.close();}
});

test('illegal castling selects the rook without moving the king',async({page})=>{
 const fen='k4r2/8/8/8/8/8/8/4K2R w K - 0 1';await position(page,fen);await page.locator('[data-square=e1]').click();await expect(page.locator('[data-square=g1] .move-dot')).toHaveCount(0);await page.locator('[data-square=h1]').click();await expect(page.locator('.game-column .board')).toHaveAttribute('data-fen',fen);await expect(page.locator('[data-square=h1]')).toHaveAttribute('aria-pressed','true');
});

test('Coach accepts the normalized castle, records O-O, and plays a real engine reply',async({page})=>{
 await page.addInitScript(fen=>{if(!localStorage.getItem('naqlah:game:v1'))localStorage.setItem('naqlah:game:v1',JSON.stringify({started:true,mode:'coach',assistance:'request',pgn:`[SetUp "1"]\n[FEN "${fen}"]\n\n*`,color:'w',level:0,reviews:[]}));},screenshotFen);
 await page.goto('/#play/game');await expect(page.getByText('المحرك جاهز',{exact:true})).toBeVisible();await page.locator('[data-square=e1]').click();await page.locator('[data-square=h1]').click();
 await expect(page.locator('.history-move')).toHaveCount(2);await expect(page.getByRole('button',{name:'تلميح صغير',exact:true})).toBeEnabled();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('naqlah:game:v1')!));const game=new Chess();game.loadPgn(saved.pgn);expect(game.history()[0]).toBe('O-O');expect(game.get('g1')).toMatchObject({type:'k',color:'w'});expect(game.get('f1')).toMatchObject({type:'r',color:'w'});expect(saved.reviews[0].played).toBe('e1g1');
 await page.screenshot({path:'artifacts/castling-coach-fixed.png'});
});
