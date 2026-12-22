import { Chess } from 'chess.js';
import { detectMotif,uci } from './analysis';
import { replayEvidence } from './line-evidence';
import type { PatternAttempt, PatternKind, Progress, Puzzle, Review, Skill } from './types';

export const patternNames:Record<PatternKind,string>={fork:'الهجوم المزدوج',pin:'التثبيت',skewer:'السيخ',discovered:'الهجوم بالكشف',hanging:'القطع غير المحمية',mate:'شبكات المات',promotion:'الترقية',capture:'الأخذ والتبادل',reply:'توقّع رد الخصم'};
const skillFor:Record<PatternKind,Skill>={fork:'tactics',pin:'tactics',skewer:'tactics',discovered:'tactics',hanging:'safety',mate:'calculation',promotion:'endgame',capture:'calculation',reply:'calculation'};
const key=(fen:string)=>fen.split(' ').slice(0,4).join(' ');
const day=(at:number)=>{const d=new Date(at);return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;};
const patternCache=new WeakMap<Puzzle,{signature:string;pattern:PatternKind|null}>();
export function puzzlePattern(puzzle:Puzzle):PatternKind|null {
  if(puzzle.diagnostic===false || puzzle.line[0]!==puzzle.solution)return null;
  const signature=puzzle.fen+'|'+puzzle.line.join(' '),cached=patternCache.get(puzzle);
  if(cached?.signature===signature)return cached.pattern;
  try{const motif=detectMotif(puzzle.fen,puzzle.line),pattern=Object.hasOwn(patternNames,motif.kind)?motif.kind as PatternKind:null;patternCache.set(puzzle,{signature,pattern});return pattern;}catch{return null;}
}
export function validPatternAttempt(event:PatternAttempt):boolean {
  if(!event||typeof event.fen!=='string'||event.fen.length>120||typeof event.pattern!=='string'||!Object.hasOwn(patternNames,event.pattern)||typeof event.correct!=='boolean'||!Number.isFinite(event.at)||event.at<0)return false;
  try{new Chess(event.fen);return true;}catch{return false;}
}

const reviewCache=new WeakMap<Review,{signature:string;pattern:PatternKind|null}>();
function reviewPattern(review:Review):PatternKind|null {
  const signature=JSON.stringify([review.fen,review.best,review.actual]),cached=reviewCache.get(review);
  if(cached?.signature===signature)return cached.pattern;
  const evidence=replayEvidence(review.fen,review.best),actual=replayEvidence(review.fen,review.actual);
  const motif=evidence&&actual?detectMotif(review.fen,evidence.moves.map(uci)):null;
  const pattern=motif&&Object.hasOwn(patternNames,motif.kind)?motif.kind as PatternKind:null;
  reviewCache.set(review,{signature,pattern});return pattern;
}
export function recordPattern(events:PatternAttempt[],event:PatternAttempt):PatternAttempt[]{
  if(!validPatternAttempt(event)||events.some(e=>key(e.fen)===key(event.fen)&&e.pattern===event.pattern&&day(e.at)===day(event.at)))return events;
  return [...events,event].slice(-500);
}

/** Observed opportunities by theme; no diagnosis of what the learner was thinking. */
export function weaknessProfile(progress:Progress,now=Date.now()){
  const events:PatternAttempt[]=[...(progress.patternAttempts??[])];
  for(const r of progress.reviews){
    if(!r.stable||r.loss<60||r.source!==undefined||r.assisted!==false||r.createdAt>now||now-r.createdAt>180*86400000)continue;
    const pattern=reviewPattern(r);
    if(pattern)events.push({fen:r.fen,pattern,correct:false,at:r.createdAt});
  }
  // Latest independent observation per position prevents rehearsing one board
  // from becoming many pieces of evidence for a recurring weakness.
  const distinct=new Map<string,PatternAttempt>();
  for(const event of events.filter(e=>e.at<=now&&now-e.at<=180*86400000).sort((a,b)=>a.at-b.at))distinct.set(`${event.pattern}|${key(event.fen)}`,event);
  return (Object.keys(patternNames) as PatternKind[]).map(pattern=>{
    const observations=[...distinct.values()].filter(e=>e.pattern===pattern);
    let successes=0,failures=0;
    for(const e of observations){const weight=Math.pow(0.5,(now-e.at)/(60*86400000));if(e.correct)successes+=weight;else failures+=weight;}
    const total=observations.length,misses=observations.filter(e=>!e.correct).length;
    const risk=(failures+2)/(successes+failures+4);
    return {pattern,label:patternNames[pattern],skill:skillFor[pattern],total,misses,risk,recurring:total>=3&&misses>=2&&risk>0.5,priority:(risk-0.5)*Math.min(1,total/6)};
  }).sort((a,b)=>b.priority-a.priority||b.total-a.total);
}
