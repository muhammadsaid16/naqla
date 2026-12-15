import { copyFile, mkdir, readdir } from 'node:fs/promises';
const target = new URL('../public/engine/', import.meta.url);
const source = new URL('../node_modules/stockfish/bin/', import.meta.url);
await mkdir(target, { recursive: true });
const files = (await readdir(source)).filter(name => /^stockfish-19-lite-single\.(js|wasm)$/.test(name));
if (files.length !== 2) throw new Error('Expected the pinned Stockfish 19 lite single-threaded JS/WASM pair.');
for (const name of files) await copyFile(new URL(name, source), new URL(name, target));
await copyFile(new URL('../node_modules/stockfish/Copying.txt', import.meta.url), new URL('COPYING.txt', target));
console.log('Stockfish 19 lite ready (local, single-threaded Web Worker).');
