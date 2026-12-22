import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,appendFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createInterface} from 'node:readline';
import {build} from 'esbuild';
import {Chess} from 'chess.js';

const args=process.argv.slice(2), arg=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const ranks=arg('--ranks','1,12,24,36,48,65').split(',').map(Number);
const pairs=Number(arg('--pairs','20')), referenceElo=Number(arg('--reference','1600'));
const referenceNodes=Number(arg('--reference-nodes','30000')), maxPlies=Number(arg('--max-plies','320'));
const seed=Number(arg('--seed','20261221')), output=resolve(arg('--output','artifacts/bot-calibration.json'));
const workers=Number(arg('--workers','4')),offset=Number(arg('--pair-offset','0')),chunkPairs=Number(arg('--chunk-pairs','5'));
if(!ranks.length||new Set(ranks).size!==ranks.length||ranks.some(r=>!Number.isInteger(r)||r<1||r>65)||!Number.isInteger(pairs)||pairs<1||pairs>1000||!Number.isInteger(referenceElo)||referenceElo<1320||referenceElo>3190||!Number.isInteger(referenceNodes)||referenceNodes<1000||!Number.isInteger(maxPlies)||maxPlies<2||maxPlies>1000||!Number.isInteger(seed))throw new Error('Invalid calibration settings');
const temporary=await mkdtemp(resolve(tmpdir(),'naqla-calibration-'));
const bundle=resolve(temporary,'policy.mjs');
await build({stdin:{contents:"export {bots,botMove} from './src/lib/bots'; export {openings} from './src/lib/openings'; export {parseInfo} from './src/lib/engine'; export {engineHistory,enginePositionCommand} from './src/lib/engine-position'; export {BOT_POLICY_VERSION,calibrationAnchor,validCalibration} from './src/lib/bot-calibration';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',outfile:bundle});
const {bots,botMove,openings,parseInfo,engineHistory,enginePositionCommand,BOT_POLICY_VERSION,calibrationAnchor,validCalibration}=await import(pathToFileURL(bundle).href);
if(!Number.isInteger(workers)||workers<1||workers>8||!Number.isInteger(offset)||offset<0||!Number.isInteger(chunkPairs)||chunkPairs<1)throw new Error('Invalid worker settings');
if(workers>1&&(ranks.length>1||pairs>chunkPairs)){
  const queue=ranks.flatMap(rank=>Array.from({length:Math.ceil(pairs/chunkPairs)},(_,i)=>({rank,offset:offset+i*chunkPairs,count:Math.min(chunkPairs,pairs-i*chunkPairs)}))),reports=[],children=new Set();
  const concurrency=Math.min(workers,queue.length);
  const cancel=()=>{for(const child of children)child.kill('SIGINT');};
  process.once('SIGINT',cancel);
  await mkdir(dirname(output),{recursive:true});
  try{
    await Promise.all(Array.from({length:concurrency},async()=>{
      while(queue.length){
        const job=queue.shift(),{rank}=job,file=output+'.rank-'+rank+'.part-'+job.offset+'.json';
        const options=['--ranks',String(rank),'--pairs',String(job.count),'--pair-offset',String(job.offset),'--reference',String(referenceElo),'--reference-nodes',String(referenceNodes),'--max-plies',String(maxPlies),'--seed',String(seed),'--output',file,'--workers','1'];
        await new Promise((resolve,reject)=>{const child=spawn(process.execPath,[process.argv[1],...options],{stdio:'inherit'});children.add(child);child.on('error',reject);child.on('exit',code=>{children.delete(child);code===0?resolve():reject(new Error('Calibration worker failed: '+code));});});
        reports.push({file,report:JSON.parse(await readFile(file,'utf8'))});
      }
    }));
    const observations=[],censored=reports.flatMap(r=>r.report.censored);
    for(const {file} of reports){
      const games=(await readFile(file.replace(/\.json$/,'')+'.games.jsonl','utf8')).trim().split('\n').map(JSON.parse).filter(row=>row.type==='game');
      const grouped=new Map();
      for(const game of games){const key=game.rank+':'+game.pair;const pair=grouped.get(key)??{rank:game.rank,pair:String(game.pair)};pair[game.color==='w'?'white':'black']=game.result==='*'?null:game.result==='1/2-1/2'?0.5:game.result===(game.color==='w'?'1-0':'0-1')?1:0;grouped.set(key,pair);}
      observations.push(...[...grouped.values()].filter(p=>typeof p.white==='number'&&typeof p.black==='number'));
    }
    const anchors=[...ranks].sort((a,b)=>a-b).filter(rank=>observations.some(p=>p.rank===rank)).map(rank=>calibrationAnchor(rank,observations,referenceElo));
    const combined={...reports[0].report,anchors,censored,qualified:censored.length===0,settings:{...reports[0].report.settings,ranks,pairs,offset},parts:reports.map(r=>r.file)};
    combined.qualified=validCalibration(combined);
    await writeFile(output,JSON.stringify(combined,null,2)+'\n');
    console.log('Saved combined calibration: '+output+'; qualified='+combined.qualified);
  }finally{cancel();process.removeListener('SIGINT',cancel);await rm(temporary,{recursive:true,force:true});}
  process.exit(0);
}
function randomFor(n){return()=>{n=(n+0x6D2B79F5)|0;let t=Math.imul(n^(n>>>15),1|n);t^=t+Math.imul(t^(t>>>7),61|t);return((t^(t>>>14))>>>0)/4294967296;};}

class UciEngine {
  constructor(elo=null){
    this.elo=elo;this.handlers=new Set();this.failure=null;
    this.process=spawn(process.execPath,[resolve('node_modules/stockfish/bin/stockfish-19-lite-single.js')],{stdio:['pipe','pipe','pipe']});
    this.process.stderr.on('data',chunk=>process.stderr.write(chunk));
    createInterface({input:this.process.stdout}).on('line',line=>{for(const handler of [...this.handlers])handler(line);});
    this.process.on('error',error=>this.fail(error));
    this.process.on('exit',code=>this.fail(new Error('Stockfish exited: '+code)));
  }
  fail(error){this.failure=error;for(const handler of [...this.handlers])handler(null,error);}
  send(command){if(this.failure)throw this.failure;this.process.stdin.write(command+'\n');}
  wait(predicate){
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.handlers.delete(handler);reject(new Error('UCI response timed out'));},60000);
      const handler=(line,error)=>{if(error||predicate(line)){clearTimeout(timer);this.handlers.delete(handler);error?reject(error):resolve(line);}};
      this.handlers.add(handler);
      if(this.failure)handler(null,this.failure);
    });
  }
  async ready(){const pending=this.wait(line=>line==='readyok');this.send('isready');await pending;}
  async init(){
    const pending=this.wait(line=>line==='uciok');this.send('uci');await pending;
    this.send('setoption name Hash value 32');
    this.send('setoption name UCI_LimitStrength value '+(this.elo!==null));
    if(this.elo!==null)this.send('setoption name UCI_Elo value '+this.elo);
    await this.ready();
  }
  async newGame(){this.send('ucinewgame');await this.ready();}
  async searchMany(fen,options={}){
    this.send('setoption name Skill Level value 20');
    this.send('setoption name MultiPV value '+(options.count??1));
    await this.ready();
    const variations=new Map();
    const capture=line=>{if(!line)return;const parsed=parseInfo(line);if(parsed)variations.set(Number(line.match(/\bmultipv (\d+)/)?.[1]??1),parsed);};
    this.handlers.add(capture);
    const pending=this.wait(line=>line.startsWith('bestmove '));
    this.send(enginePositionCommand(fen,options.history));
    this.send('go nodes '+(options.nodes??referenceNodes)+(options.move?' searchmoves '+options.move:''));
    try{
      const result=await pending, best=result.split(' ')[1];
      const lines=[...variations].sort((a,b)=>a[0]-b[0]).map(([,line])=>line);
      if(!lines.length||best==='(none)')throw new Error('No engine continuation');
      if((options.count??1)===1)lines[0]={...lines[0],move:best,pv:lines[0].pv[0]===best?lines[0].pv:[best]};
      return lines;
    }finally{this.handlers.delete(capture);}
  }
  async search(fen,options={}){return(await this.searchMany(fen,{...options,count:1}))[0];}
  close(){this.process.kill();}
}
const botEngine=new UciEngine(),reference=new UciEngine(referenceElo);
const controller=new AbortController();
process.once('SIGINT',()=>{controller.abort();botEngine.close();reference.close();});
await mkdir(dirname(output),{recursive:true});
const log=output.replace(/\.json$/,'')+'.games.jsonl';
const settings={offset,policy:BOT_POLICY_VERSION,engine:'Stockfish 19 Lite WASM',history:'root-and-moves',referenceElo,referenceNodes,maxPlies,seed,ranks,pairs,scale:'stockfish-uci'};
await writeFile(log,JSON.stringify({type:'settings',...settings})+'\n');
try{
  await Promise.all([botEngine.init(),reference.init()]);
  const roots=[...new Set(openings.map(opening=>{
    const game=new Chess();for(const step of opening.steps.slice(0,8))game.move(step.san);return game.fen();
  }))];
  const observations=[],censored=[];
  for(const rank of ranks)for(let pair=offset;pair<offset+pairs;pair++){
    const startFen=roots[pair%roots.length],results={};
    for(const color of ['w','b']){
      await Promise.all([botEngine.newGame(),reference.newGame()]);
      const game=new Chess(startFen),random=randomFor(seed+rank*100000+pair*2+Number(color==='b'));
      const bot=bots.find(b=>!b.adaptive&&b.rank===rank);
      let ply=0;
      while(!game.isGameOver()&&ply<maxPlies){
        controller.signal.throwIfAborted();
        const line=game.turn()===color?await botMove(botEngine,game,bot,rank,controller.signal,random):await reference.search(game.fen(),{history:engineHistory(game)});
        game.move({from:line.move.slice(0,2),to:line.move.slice(2,4),promotion:line.move[4]});ply++;
      }
      const result=game.isCheckmate()?(game.turn()==='w'?'0-1':'1-0'):game.isGameOver()?'1/2-1/2':'*';
      results[color]=result==='*'?null:result==='1/2-1/2'?0.5:result===(color==='w'?'1-0':'0-1')?1:0;
      game.setHeader('Result',result);
      await appendFile(log,JSON.stringify({type:'game',rank,pair,color,startFen,result,plies:ply,pgn:game.pgn()})+'\n');
    }
    // Never turn a move-limit truncation into a draw, or retain only one color of a pair.
    if(results.w===null||results.b===null)censored.push({rank,pair});
    else observations.push({rank,pair:String(pair),white:results.w,black:results.b});
    console.log(JSON.stringify({rank,pair:pair+1,of:offset+pairs,white:results.w,black:results.b,censored:censored.length}));
    const anchors=ranks.filter(r=>observations.some(o=>o.rank===r)).sort((a,b)=>a-b).map(r=>calibrationAnchor(r,observations,referenceElo));
    const measured={version:1,policy:BOT_POLICY_VERSION,referenceElo,scale:'stockfish-uci',anchors,qualified:censored.length===0};
    const qualified=validCalibration(measured)&&censored.length===0;
    await writeFile(output,JSON.stringify({...measured,qualified,settings,positions:roots.length,censored},null,2)+'\n');
  }
  console.log('Saved '+output+' and '+log+'. Only qualified complete runs may replace src/data/bot-calibration.json.');
}finally{botEngine.close();reference.close();await rm(temporary,{recursive:true,force:true});}
