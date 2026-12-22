import { createEmptyCard, fsrs, Rating, type Card } from 'ts-fsrs';
import type { MemoryState } from './types';

// FSRS-6 default weights, fixed package version, deterministic scheduling on-device.
const scheduler=fsrs({request_retention:0.9,maximum_interval:90,enable_fuzz:false,enable_short_term:false});
const restore=(memory:MemoryState):Card=>({...memory,due:new Date(memory.due),last_review:new Date(memory.last_review)});
export function validMemory(value:MemoryState):boolean {
  return !!value && value.version===1 && [value.stability,value.difficulty,value.elapsed_days,value.scheduled_days,value.learning_steps,value.reps,value.lapses,value.state,value.due,value.last_review].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0)
    && value.stability>0 && value.stability<=36500 && value.difficulty>=1 && value.difficulty<=10
    && [value.learning_steps,value.reps,value.lapses,value.state].every(Number.isInteger) && value.state>=1 && value.state<=3
    && value.reps>=1 && value.lapses<=value.reps && value.due>=value.last_review && value.due<=8640000000000000;
}
export function reviewMemory(memory:MemoryState|undefined,correct:boolean,now:number):MemoryState {
  if(!Number.isFinite(now)||now<0||memory&&(!validMemory(memory)||now<memory.last_review))throw new Error('تاريخ مراجعة الذاكرة غير صالح.');
  const card=scheduler.next(memory?restore(memory):createEmptyCard(new Date(now)),new Date(now),correct?Rating.Good:Rating.Again).card;
  return {version:1,stability:card.stability,difficulty:card.difficulty,elapsed_days:card.elapsed_days,scheduled_days:card.scheduled_days,learning_steps:card.learning_steps,reps:card.reps,lapses:card.lapses,state:card.state,due:card.due.getTime(),last_review:card.last_review!.getTime()};
}
export function recallProbability(memory:MemoryState|undefined,now:number):number|null {
  if(!memory||!validMemory(memory)||now<memory.last_review)return null;
  return scheduler.get_retrievability(restore(memory),new Date(now),false);
}
