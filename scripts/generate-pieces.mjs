// Naqlah's original classic pieces. Run from any directory to regenerate the SVGs.
import {writeFile} from 'node:fs/promises';

const shapes = {
  P: `<path d="M41 48c-4-3-6-7-6-12a15 15 0 0 1 30 0c0 5-2 9-6 12 5 2 8 5 8 9 0 2-3 4-7 5 1 10 5 17 12 22H28c7-5 11-12 12-22-4-1-7-3-7-5 0-4 3-7 8-9Z"/>
    <path class="detail" d="M41 61h18"/>`,
  R: `<path d="M22 13h13v14h9V13h12v14h9V13h13v24l-10 9 3 33 7 6H22l7-6 3-33-10-9Z"/>
    <path class="detail" d="M32 44h36M30 77h40M24 35h52"/>`,
  B: `<circle cx="50" cy="12" r="5"/>
    <path d="M50 19C43 24 29 35 29 46c0 9 8 14 15 15-1 8-6 16-13 22h38c-7-6-12-14-13-22 7-1 15-6 15-15 0-11-14-22-21-27Z"/>
    <path class="detail" d="m54 29-9 17M38 59h24M35 77h30"/>`,
  N: `<path d="m35 17 4-9 12 10c21 1 30 18 29 40l-1 20 5 7H24l3-10c3-10 12-13 18-19l4-6-11 3-10 9-14-9 2-10 13-16 6-10Z"/>
    <path class="detail" d="M51 27c14 7 19 21 17 39M29 34l9-4M19 48l8 3M40 18l1 8M29 77h48"/>
    <path class="eye" d="m38 34 8-1-3 6Z"/>`,
  Q: `<path d="m23 30 12 13 3-22 12 19 12-19 3 22 12-13-9 35H32Z"/>
    <circle cx="21" cy="25" r="6"/><circle cx="37" cy="16" r="6"/>
    <circle cx="50" cy="12" r="6"/><circle cx="63" cy="16" r="6"/><circle cx="79" cy="25" r="6"/>
    <path d="M33 64h34l-4 10 10 11H27l10-11Z"/>
    <path class="detail" d="M33 58h34M37 74h26"/>`,
  K: `<path d="M45 7h10v9h9v9h-9v11H45V25h-9v-9h9Z"/>
    <path d="M50 44C43 29 23 30 20 43c-3 10 6 19 14 23l-1 11-7 8h48l-7-8-1-11c8-4 17-13 14-23-3-13-23-14-30 1Z"/>
    <path class="detail" d="M50 44v16M34 66c9-3 23-3 32 0M34 76h32"/>`,
};
for (const color of ['w', 'b']) {
  for (const [type, shape] of Object.entries(shapes)) {
    const fill = color === 'w' ? '#f9f9f6' : '#575654';
    const detail = color === 'w' ? '#777672' : '#b5b4ae';
    const base = type === 'P' ? 'M31 83h38c5 0 8 4 8 9H23c0-5 3-9 8-9Z' : 'M26 83h48c5 0 8 4 8 9H18c0-5 3-9 8-9Z';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100" style="color-scheme:light only"><style>.detail{fill:none;stroke:${detail};stroke-width:2.5}.eye{fill:#333230;stroke:none}</style><g fill="${fill}" stroke="#3c3b39" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${shape}<path d="${base}"/></g></svg>\n`;
    await writeFile(new URL(`../public/pieces/${color}${type}.svg`, import.meta.url), svg);
  }
}
console.log('Generated twelve original Naqlah classic chess pieces.');
