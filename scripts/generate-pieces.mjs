// Original Naqlah Staunton pieces. Run from any directory to regenerate all SVGs.
import {writeFile} from 'node:fs/promises';

function pieceSvg(type, color) {
  const palette = color === 'w'
    ? {body:'#f7f6f2', shade:'#d4d2ca', light:'#ffffff', ink:'#383733', line:'#77746c'}
    : {body:'#53524f', shade:'#3d3c39', light:'#85827a', ink:'#272623', line:'#b4b0a5'};
  let index = 0;
  // Clip the carved side plane inside the silhouette; no gradients or filters.
  const form = (d, shade='') => {
    const id = `p${index++}`;
    return `<path d="${d}"/>${shade ? `<clipPath id="${id}"><path d="${d}"/></clipPath><path d="${shade}" fill="${palette.shade}" stroke="none" clip-path="url(#${id})"/><path d="${d}" fill="none"/>` : ''}`;
  };
  const line = d => `<path d="${d}" fill="none" stroke="${palette.line}" stroke-width="2"/>`;
  const shine = d => `<path d="${d}" fill="none" stroke="${palette.light}" stroke-width="2" opacity=".75"/>`;
  const ball = (x,y,r) => form(`M${x+r} ${y}a${r} ${r} 0 1 1-${2*r} 0 ${r} ${r} 0 1 1 ${2*r} 0Z`, `M${x+2} ${y-r}q${r+4} ${r} 0 ${2*r}h${r+5}V${y-r}Z`);
  const shapes = {
    P: () => form('M41 55h18c0 10 4 16 10 23H31c6-7 10-13 10-23Z','M53 55h16v23H45c10-7 11-14 8-23Z')
      + form('M44 44h12c0 4 4 7 9 9l-3 5H38l-3-5c5-2 9-5 9-9Z','M53 44h14v15H49c8-5 9-9 4-15Z')
      + ball(50,34,12)
      + shine('M43 28q3-3 7-3M39 53h19'),
    R: () => form('M33 40h34l3 38H30Z','M59 40h14v39H55c5-11 6-24 4-39Z')
      + form('M22 15h13v12h9V15h12v12h9V15h13v22l-9 8H31l-9-8Z','M67 15h12v24l-10 8H59V35h8Z')
      + line('M29 36h42M34 45h32')
      + shine('M36 50l-1 20'),
    B: () => form('M43 53h14c0 10 4 18 10 25H33c6-7 10-15 10-25Z','M52 54h15v25H46c9-8 10-16 6-25Z')
      + form('M50 18C44 25 32 33 32 43c0 9 8 14 18 14s18-5 18-14c0-10-12-18-18-25Z','M53 19c18 13 23 31 5 38H45c17-9 17-23 8-38Z')
      + ball(50,12,4)
      + `<path d="m55 29-11 14" fill="none" stroke="${color === 'w' ? palette.ink : palette.line}" stroke-width="3.5"/>`
      + form('M37 55h26l3 6H34Z','M57 55h10v7H52Z')
      + shine('M40 38q-4 6 0 10M39 58h18'),
    N: () => form('m35 25 3-14 10 11c13-5 24 7 29 20 6 15 2 27-2 36H28c3-11 15-15 19-27l-11 4c-4 5-8 8-12 5l-9-5c-3-2-2-7 1-10l13-15Z',
      'M53 22c20 10 29 31 19 57H43c19-14 20-29 10-40l-6-10Z')
      + shine('M53 27c13 8 20 24 16 39')
      + line('m39 21 3 6M18 53l9 3M37 47l9-5M56 46c5 10 2 17-4 23')
      + `<path d="m35 34 8-2-4 6Z" fill="${color === 'w' ? palette.ink : '#e0ddd4'}" stroke="none"/><circle cx="21" cy="48" r="1.8" fill="${palette.ink}" stroke="none"/>`,
    Q: () => form('M39 58h22c-4 8-2 14 7 20H32c9-6 11-12 7-20Z','M53 58h16v21H45c11-7 13-13 8-21Z')
      + form('m23 28 13 14 2-23 8 19 4-25 4 25 8-19 2 23 13-14-9 31H32Z','M65 27h15L68 61H51c10-8 14-20 14-34Z')
      + [ball(23,27,4),ball(38,18,4),ball(50,12,4),ball(62,18,4),ball(77,27,4)].join('')
      + form('M33 56h34l-2 7H35Z','M59 56h9l-2 8H53Z')
      + shine('M36 59h23')
      + line('M40 71h20'),
    K: () => form('M45 6h10v9h9v9h-9v12H45V24h-9v-9h9Z','M51 6h14v30H51Z')
      + form('M40 61h20c-2 7 0 12 8 17H32c8-5 10-10 8-17Z','M54 61h16v18H47c10-7 10-13 7-18Z')
      + form('M50 36C44 28 32 27 27 34c-6 8-1 18 9 28h28c10-10 15-20 9-28-5-7-17-6-23 2Z','M58 29c24-1 23 24 5 35H49c11-8 12-17 9-35Z')
      + line('M50 36v19')
      + form('M35 60h30l1 6H34Z','M58 60h9v7H53Z')
      + shine('M32 36q-4 6 3 14M38 63h19'),
  };
  const width = {P:50,R:66,B:60,N:68,Q:68,K:70}[type];
  const left = 50-width/2, right = 50+width/2;
  const base = form(`M${left+8} 76h${width-16}l5 7H${left+3}Z`,`M55 75h32v10H48Z`)
    + form(`M${left+6} 82h${width-12}q5 0 6 6l1 4H${left-1}l1-4q1-6 6-6Z`,`M${right-12} 82h17v11H${left}v-4h${width-18}Z`)
    + shine(`M${left+7} 85h${width-17}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100" style="color-scheme:light only"><g fill="${palette.body}" stroke="${palette.ink}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${shapes[type]()}${base}</g></svg>\n`;
}

for (const color of ['w','b']) {
  for (const type of ['P','R','B','N','Q','K']) {
    await writeFile(new URL(`../public/pieces/${color}${type}.svg`,import.meta.url),pieceSvg(type,color));
  }
}
console.log('Generated twelve sculpted Naqlah Staunton chess pieces.');
