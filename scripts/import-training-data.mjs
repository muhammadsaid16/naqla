import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {Chess} from 'chess.js';
const directory=process.argv[2];
if(!directory)throw new Error('Pass a directory containing the raw puzzle JSON and cleaned broadcast games. See docs/training-data.md.');
const source=JSON.parse(await readFile(directory+'/lichess-puzzles-2400.raw.json','utf8'));
const references=[...JSON.parse(await readFile('src/data/curated-puzzles.json','utf8')).positions,...JSON.parse(await readFile('src/data/advanced-assessments.json','utf8')).positions];
const excludedIds=new Set(references.map(p=>p.id)),excludedFens=new Set();
for(const p of references){const g=new Chess(p.fen);excludedFens.add(g.fen().split(' ').slice(0,4).join(' '));const move=p.moves[0];g.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]});excludedFens.add(g.fen().split(' ').slice(0,4).join(' '));}
const puzzles=source.puzzles.map(p=>{const game=new Chess(p.fen);for(const move of p.moves)game.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]});const start=new Chess(p.fen),setup=p.moves[0];start.move({from:setup.slice(0,2),to:setup.slice(2,4),promotion:setup[4]});return{id:p.id,fen:start.fen(),line:p.moves.slice(1),rating:p.rating,themes:p.themes,url:p.gameUrl};});
if(puzzles.some(p=>excludedIds.has(p.id)||excludedFens.has(p.fen.split(' ').slice(0,4).join(' '))))throw new Error('Training data overlaps existing reference/assessment positions.');
if(new Set(puzzles.map(p=>p.id)).size!==puzzles.length||new Set(puzzles.map(p=>p.fen.split(' ').slice(0,4).join(' '))).size!==puzzles.length)throw new Error('Duplicate puzzles.');
const broadcast=JSON.parse(await readFile(directory+'/broadcast-masters.cleaned.json','utf8'));
const games=broadcast.games.map(g=>{const chess=new Chess();for(const move of g.moves)chess.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]});return{id:g.id,headers:Object.fromEntries(Object.entries(g.headers).filter(([key])=>['White','Black','WhiteElo','BlackElo','Result','Date','Event','GameURL','Opening','ECO'].includes(key))),moves:g.moves};});
const index={};
for(const game of games){const chess=new Chess(),seen=new Set();for(const move of game.moves.slice(0,40)){const key=chess.fen().split(' ').slice(0,4).join(' '),san=chess.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]}).san;if(seen.has(key))continue;seen.add(key);const result=game.headers.Result==='1-0'?'white':game.headers.Result==='0-1'?'black':'draws';const stats=index[key]??={white:0,draws:0,black:0,moves:[],gameIds:[]};stats[result]++;let entry=stats.moves.find(m=>m.uci===move);if(!entry){entry={uci:move,san,white:0,draws:0,black:0};stats.moves.push(entry);}entry[result]++;if(stats.gameIds.length<12)stats.gameIds.push(game.id);}}
for(const stats of Object.values(index))stats.moves.sort((a,b)=>(b.white+b.draws+b.black)-(a.white+a.draws+a.black));
await writeFile('src/data/explorer-index.json',JSON.stringify(index));
await mkdir('src/data',{recursive:true});
await writeFile('src/data/rush-puzzles.json',JSON.stringify(puzzles));
await writeFile('src/data/explorer-games.json',JSON.stringify({license:broadcast.license,attribution:broadcast.attribution,games}));
await writeFile('src/data/training-sources.json',JSON.stringify({puzzles:{...source.source,count:puzzles.length},games:JSON.parse(await readFile(directory+'/broadcast-source.json','utf8'))},null,2));
console.log(`Validated and imported ${puzzles.length} puzzles and ${games.length} games.`);
