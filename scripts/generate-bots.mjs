import {mkdir,writeFile} from 'node:fs/promises';
await mkdir('public/bots',{recursive:true});
const shirts=['#7b92ad','#a87970','#679b88','#ab925d','#8b81b1','#78995c'];
const skins=['#e4b58c','#c38c65','#98694c','#f2cfab','#b67850'];
const hairs=['#352b29','#4d3528','#242833','#70482d','#67544b'];
for(let i=0;i<70;i++){
 const shirt=shirts[i%6],skin=skins[(i+Math.floor(i/6))%5],hair=hairs[(i+Math.floor(i/5))%5],female=i%2===1;
 const accessory=i%7===0?'<path d="M26 28Q48 9 70 28L67 18L59 22L48 11L37 22L29 18Z" fill="#d9ba69"/>':i%7===1?`<path d="M23 37Q24 9 48 11Q76 13 73 46L67 69L60 52L64 34L36 27L30 62L21 65Z" fill="${hair}"/>`:'';
 const glasses=i%4===0?'<g fill="none" stroke="#394654" stroke-width="2.5"><rect x="29" y="37" width="15" height="11" rx="4"/><rect x="51" y="37" width="15" height="11" rx="4"/><path d="M44 41H51"/></g>':'';
 const beard=!female&&i%3===0?`<path d="M32 51Q47 66 64 51L59 65Q48 75 36 64Z" fill="${hair}"/>`:'';
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="20" fill="#303831"/><path d="M9 96V86Q12 67 40 65H56Q84 68 87 86V96" fill="${shirt}"/>${female?`<path d="M23 65V32Q24 7 48 8Q74 8 74 34V72L62 67L33 72Z" fill="${hair}"/>`:''}<path d="M40 58H56V73Q48 80 40 73Z" fill="${skin}"/><ellipse cx="48" cy="40" rx="21" ry="26" fill="${skin}"/><path d="M27 35Q21 9 45 10Q72 6 70 37L61 25L48 29L38 23Z" fill="${hair}"/>${accessory}<g fill="#292d2b"><circle cx="38" cy="41" r="2.3"/><circle cx="58" cy="41" r="2.3"/></g><path d="M35 35L42 34M54 34L61 36" stroke="${hair}" stroke-width="2.4" stroke-linecap="round"/><path d="M47 44L45 49H50" fill="none" stroke="#a87452" stroke-width="1.8" stroke-linecap="round"/>${beard}<path d="M41 55Q48 ${i%3===1?'58':'62'} 55 54" fill="none" stroke="#703e34" stroke-width="2" stroke-linecap="round"/>${glasses}<path d="M33 73L48 86L63 73" fill="none" stroke="#ffffff33" stroke-width="3"/><circle cx="77" cy="80" r="10" fill="#1e2822"/><path d="M73 84L77 75L81 84Z" fill="#c2e88b"/></svg>`;
 await writeFile(`public/bots/${String(i+1).padStart(2,'0')}.svg`,svg);
}
console.log('70 original vector bot portraits generated.');
