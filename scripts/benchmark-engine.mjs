// Local, cold-hash search-policy benchmark. This is NOT a match against Chess.com,
// an Elo measurement, or an independent proof of best play.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir,cpus,platform,arch} from 'node:os';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {Chess} from 'chess.js';

const args=process.argv.slice(2),arg=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const count=Number(arg('--positions','12')),output=resolve(arg('--output','artifacts/engine-strength.json'));
const suite=arg('--suite','curated');
if(!['curated','advanced'].includes(suite))throw new Error('--suite must be curated or advanced');
if(!Number.isInteger(count)||count<1||count>64)throw new Error('--positions must be in 1..64');
const temporary=await mkdtemp(resolve(tmpdir(),'naqlah-engine-benchmark-'));
const bundle=resolve(temporary,'policy.mjs');
await build({stdin:{contents:"export {EngineOutput,UnreportedBestMoveError,verificationBudget} from './src/lib/engine-output'; export {reviewBudget} from './src/lib/search-policy'; export {moveLoss} from './src/lib/analysis'; export {replayEvidence} from './src/lib/line-evidence';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',outfile:bundle});
const {EngineOutput,UnreportedBestMoveError,verificationBudget,reviewBudget,moveLoss,replayEvidence}=await import(pathToFileURL(bundle).href);
const sourcePath=suite==='advanced'?'src/data/advanced-assessments.json':'src/data/curated-puzzles.json';
const source=await readFile(sourcePath,'utf8');
// The selection rule is fixed before searching; no result-based position selection.
const available=JSON.parse(source).positions.toSorted((a,b)=>a.rating-b.rating||a.id.localeCompare(b.id));
if(count>available.length)throw new Error('Requested more positions than the suite contains');
const positions=Array.from({length:count},(_,i)=>available[Math.floor(i*available.length/count)]);
const policies=[
  {id:'previous-lite',edition:'lite',nodes:240000,movetime:8000,count:2},
  {id:'singlepv-equal-work-lite',edition:'lite',nodes:240000,movetime:8000,count:1},
  {id:'singlepv-equal-work-full',edition:'full',nodes:240000,movetime:8000,count:1},
  {id:'current-lite',edition:'lite',...reviewBudget('lite'),count:1},
  {id:'current-full',edition:'full',...reviewBudget('full'),count:1},
];
const reference={id:'bounded-full-reference',edition:'full',nodes:4000000,movetime:20000,count:1};

class Uci {
  constructor(edition){
    this.listeners=new Set();this.failure=null;
    this.process=spawn(process.execPath,[resolve(`node_modules/stockfish/bin/stockfish-19-${edition==='lite'?'lite-':''}single.js`)],{stdio:['pipe','pipe','pipe']});
    createInterface({input:this.process.stdout}).on('line',line=>{for(const f of [...this.listeners])f(line);});
    this.process.stderr.on('data',chunk=>process.stderr.write(chunk));
    this.process.on('error',e=>this.fail(e));this.process.on('exit',code=>this.fail(new Error('Engine exited: '+code)));
  }
  fail(error){this.failure=error;for(const f of [...this.listeners])f(null,error);}
  send(command){if(this.failure)throw this.failure;this.process.stdin.write(command+'\n');}
  wait(predicate){return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{this.listeners.delete(onLine);reject(new Error('Engine timed out'));},45000);
    const onLine=(line,error)=>{if(error||predicate(line)){clearTimeout(timer);this.listeners.delete(onLine);error?reject(error):resolve(line);}};
    this.listeners.add(onLine);if(this.failure)onLine(null,this.failure);
  });}
  async ready(){const pending=this.wait(l=>l==='readyok');this.send('isready');await pending;}
  async init(){
    const pending=this.wait(l=>l==='uciok');this.send('uci');await pending;
    this.send('setoption name Hash value 32');this.send('setoption name UCI_LimitStrength value false');
    this.send('setoption name Skill Level value 20');await this.ready();
  }
  async search(fen,options){
    this.send('ucinewgame');this.send('setoption name MultiPV value '+(options.move?1:options.count));await this.ready();
    const result=new EngineOutput(),lines=[];
    const capture=line=>{if(line){result.add(line,options.move?1:options.count);lines.push(line);}};
    this.listeners.add(capture);const pending=this.wait(l=>l.startsWith('bestmove '));
    const start=performance.now();this.send('position fen '+fen);
    this.send(`go nodes ${options.nodes} movetime ${options.movetime}`+(options.move?' searchmoves '+options.move:''));
    try{
      const best=(await pending).split(' ')[1];
      let line;
      try{line=result.finish(best,options.move?1:options.count)[0];}
      catch(error){
        if(error instanceof UnreportedBestMoveError&&!options.move){
          this.listeners.delete(capture);
          const budget=verificationBudget(options),verified=await this.search(fen,{...options,...budget,count:1,move:best});
          return {...verified,elapsedMs:Math.round(performance.now()-start),verification:{move:best,...budget,initialOutput:lines.slice(-3)}};
        }
        throw new Error(error.message+' '+JSON.stringify({fen,options,best,output:lines.slice(-12)}));
      }
      if(!replayEvidence(fen,line))throw new Error('Illegal engine PV: '+JSON.stringify({fen,options,line}));
      if(options.move&&line.move!==options.move)throw new Error('Forced move mismatch');
      return {line,elapsedMs:Math.round(performance.now()-start),lastInfo:lines.filter(l=>/^info .*\bnodes /.test(l)).at(-1)};
    }finally{this.listeners.delete(capture);}
  }
  close(){this.process.kill();}
}
const engines={lite:new Uci('lite'),full:new Uci('full')};
const stop=()=>Object.values(engines).forEach(e=>e.close());process.once('SIGINT',stop);process.once('SIGTERM',stop);
const report={version:1,createdAt:new Date().toISOString(),suite,sourcePath,sourceSha256:createHash('sha256').update(source).digest('hex'),selection:'rating-sorted equal-spaced indices floor(i*N/count); ties by id',enginePackage:JSON.parse(await readFile('node_modules/stockfish/package.json','utf8')).version,environment:{node:process.version,platform:platform(),arch:arch(),cpu:cpus()[0]?.model},settings:{hashMiB:32,threads:1,coldHash:true,policies,reference},limitations:['Local engine-policy comparison, not Chess.com or an Elo test.','More nodes or a larger network can cost more time; equal-work controls are reported separately.','Reference is the same bounded engine family, not ground truth; agreement does not prove unique best play.','Existing educational positions are a small convenience sample, not a general-strength suite.','Previous-lite reproduces previous model/search budgets with the current output validation, not the historical integration code.','Each search, including a bound-only verification when needed, starts with a cold hash; browser verification normally retains its related-position hash.'],positions:[]};
try{
  await Promise.all(Object.values(engines).map(e=>e.init()));await mkdir(dirname(output),{recursive:true});
  for(const position of positions){
    const fen=new Chess(position.fen).fen(),measurements=[];
    // Rotate order deterministically to reduce fixed policy-order timing bias.
    const shift=report.positions.length%policies.length,ordered=[...policies.slice(shift),...policies.slice(0,shift)];
    for(const policy of ordered)measurements.push({policy:policy.id,...await engines[policy.edition].search(fen,policy)});
    const ref=await engines.full.search(fen,reference),evaluated=new Map([[ref.line.move,ref.line]]);
    for(const measurement of measurements){
      const move=measurement.line.move;
      if(!evaluated.has(move))evaluated.set(move,(await engines.full.search(fen,{...reference,move})).line);
      measurement.referenceLoss=moveLoss(ref.line.score,evaluated.get(move).score);
      measurement.referenceContradiction=moveLoss(evaluated.get(move).score,ref.line.score)>30;
      measurement.agreesWithReference=move===ref.line.move;
    }
    report.positions.push({id:position.id,fen,rating:position.rating,theme:position.theme,url:position.url,measurements,reference:ref,referenceEvaluations:Object.fromEntries(evaluated)});
    await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(`${report.positions.length}/${positions.length} ${position.id}`);
  }
  report.summary=policies.map(policy=>{
    const values=report.positions.map(p=>p.measurements.find(m=>m.policy===policy.id));
    return {policy:policy.id,positions:values.length,referenceAgreement:values.filter(m=>m.agreesWithReference).length,within30cp:values.filter(m=>m.referenceLoss<=30&&!m.referenceContradiction).length,referenceContradictions:values.filter(m=>m.referenceContradiction).length,meanReferenceLoss:values.reduce((s,m)=>s+m.referenceLoss,0)/values.length,meanElapsedMs:values.reduce((s,m)=>s+m.elapsedMs,0)/values.length};
  });
  await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report.summary,null,2));
}finally{stop();process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);await rm(temporary,{recursive:true,force:true});}
