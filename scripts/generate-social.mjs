import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { Chess } from 'chess.js';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Horse } from '@phosphor-icons/react';

const root = new URL('../', import.meta.url);
const font = await readFile(new URL('node_modules/@fontsource-variable/noto-sans-arabic/files/noto-sans-arabic-arabic-wght-normal.woff2', root));
const icon = renderToStaticMarkup(createElement(Horse, { size: 44, weight: 'fill' }));
const game = new Chess();
game.move('Nf3');
const squares = [];
for (let rank = 8; rank >= 1; rank--) {
  for (let file = 0; file < 8; file++) {
    const square = `${String.fromCharCode(97 + file)}${rank}`;
    const piece = game.get(square);
    let content = '';
    if (piece) {
      const svg = await readFile(new URL(`public/pieces/${piece.color}${piece.type.toUpperCase()}.svg`, root));
      content = `<img alt="" src="data:image/svg+xml;base64,${svg.toString('base64')}">`;
    }
    squares.push(`<div class="square ${(rank + file) % 2 === 0 ? 'light' : 'dark'} ${square === 'f3' || square === 'g1' ? 'moved' : ''}">${content}</div>`);
  }
}

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
@font-face{font-family:Naqlah;src:url(data:font/woff2;base64,${font.toString('base64')}) format('woff2');font-weight:100 900;font-display:block}
:root{--bg:#181818;--surface:#272727;--text:#f3f3ed;--muted:#aaa9a3;--accent:#c2e88b;--line:#353535}
*{box-sizing:border-box}html,body{margin:0;width:1200px;height:630px;overflow:hidden}
body{background:var(--bg);color:var(--text);font-family:Naqlah,sans-serif;-webkit-font-smoothing:antialiased}
.card{width:1200px;height:630px;position:relative;padding:54px 64px}
.brand{display:flex;align-items:center;gap:16px;height:72px}
.brand-icon{width:64px;height:64px;border-radius:16px;background:var(--accent);color:var(--bg);display:grid;place-items:center}
.brand-name{font-size:64px;font-weight:750;line-height:1.1}.period{color:var(--accent)}
.copy{position:absolute;right:64px;top:54px;width:548px}
.eyebrow{font-size:21px;color:var(--muted);margin:26px 0 10px;line-height:1.6}
h1{font-size:76px;font-weight:750;line-height:1.42;margin:0}
h1 span{display:block;color:var(--accent)}
.description{font-size:24px;font-weight:450;line-height:1.7;margin:18px 0 0;color:var(--text)}
.features{font-size:20px;font-weight:500;color:var(--muted);line-height:1.7;margin:22px 0 0}
.diagram{direction:ltr;position:absolute;left:64px;top:78px;width:444px;padding:14px;background:var(--surface);border:1px solid var(--line);border-radius:16px}
.board{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));grid-template-rows:repeat(8,minmax(0,1fr));width:414px;height:414px;border-radius:4px;overflow:hidden}
.square{display:grid;place-items:center}.light{background:#eeeed2}.dark{background:#769656}
.square.moved.light{background:#f6f669}.square.moved.dark{background:#baca44}
.square img{width:52px;height:52px;display:block}
.caption{position:absolute;top:536px;left:64px;width:444px;text-align:center;font-size:19px;line-height:1.6;color:var(--muted)}
.footer{position:absolute;left:64px;right:64px;bottom:18px;border-top:1px solid var(--line);padding-top:12px;font-size:16px;line-height:1.6;color:var(--muted);display:flex;justify-content:space-between;align-items:center}
.footer b{font:600 15px/1.6 sans-serif;letter-spacing:2px;color:var(--accent)}
</style></head><body><main class="card">
<section class="copy"><div class="brand"><div class="brand-icon">${icon}</div><div class="brand-name">نقلة<span class="period">.</span></div></div>
<p class="eyebrow">مدرّبك العربي للشطرنج</p><h1>كل نقلة<span>بتعلّمك.</span></h1>
<p class="description">العب. افهم أخطاءك. وابدأ أقوى.</p>
<p class="features">افتتاحيات · تمارين · تحليل <bdi>Stockfish</bdi></p></section>
<div class="diagram"><div class="board">${squares.join('')}</div></div>
<div class="caption">افهم الفكرة، مش بس النقلة.</div>
<footer class="footer"><span>تعلّم على جهازك، حتى بدون إنترنت.</span><b dir="ltr">NAQLAH / CHESS LAB</b></footer>
</main></body></html>`;

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => image.decode()));
    if (!document.fonts.check('750 76px Naqlah', 'كل نقلة بتعلّمك')) throw new Error('Arabic font did not load.');
    for (const element of document.querySelectorAll('.copy, .brand, h1, .description, .features, .caption')) {
      if (element.scrollWidth > element.clientWidth) throw new Error('Text overflows in the social card.');
    }
  });
  await page.screenshot({ path: new URL('public/social.png', root).pathname, type: 'png', animations: 'disabled' });
  console.log('Generated public/social.png (1200×630, embedded Arabic font and local chess pieces).');
} finally {
  await browser.close();
}
