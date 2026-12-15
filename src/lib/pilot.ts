import type { Feedback, PracticalForm, Progress } from './types';
import { practicalFormIds } from './transfer';
export type TrialReport = {
  kind: 'naqlah-pilot'; version: 1; id: string; createdAt: number;
  days: number; attempts: number; independentlySolved: number; lessons: number;
  assessments: { form: PracticalForm; at: number; correct: number; total: 8 }[];
  feedback: Pick<Feedback,'category'|'rating'|'note'>[];
};
export function trialReport(progress: Progress, id: string, includeNotes = false, now = Date.now()): TrialReport {
  return { kind:'naqlah-pilot',version:1,id,createdAt:now,days:progress.sessions.length,
    attempts:Object.values(progress.schedules).reduce((n,r)=>n+r.attempts,0),
    independentlySolved:Object.values(progress.schedules).filter(r=>r.successes>0).length,
    lessons:Object.values(progress.lessons).filter(l=>l.passedAt>0).length,
    assessments:progress.practicalHistory.map(r=>({form:r.form??'A',at:r.at,correct:r.answers.filter(a=>a.correct).length,total:8})),
    feedback:progress.feedback.map(f=>({category:f.category,rating:f.rating,note:includeNotes?f.note:''})) };
}
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
export function readTrialReport(raw: string): TrialReport {
  if(raw.length>100000)throw new Error('تقرير التجربة أكبر من الحد المسموح.');
  let r:TrialReport;
  try{r=JSON.parse(raw);}catch{throw new Error('تقرير JSON غير قابل للقراءة.');}
  if(!r||r.kind!=='naqlah-pilot'||r.version!==1||typeof r.id!=='string'||!/^[a-f0-9-]{36}$/.test(r.id)||!count(r.createdAt)||![r.days,r.attempts,r.independentlySolved,r.lessons].every(count)||r.independentlySolved>r.attempts||!Array.isArray(r.assessments)||r.assessments.length>12||!r.assessments.every(a=>a&&practicalFormIds.includes(a.form)&&count(a.at)&&count(a.correct)&&a.correct<=8&&a.total===8)||!Array.isArray(r.feedback)||r.feedback.length>20||!r.feedback.every(f=>f&&['clarity','bug','suggestion'].includes(f.category)&&count(f.rating)&&f.rating>=1&&f.rating<=5&&typeof f.note==='string'&&f.note.length<=1000))throw new Error('الملف مش تقرير تجربة صالح من نقلة.');
  // Rebuild allowed fields; imported game or profile data never enters the report.
  return {kind:r.kind,version:1,id:r.id,createdAt:r.createdAt,days:r.days,attempts:r.attempts,independentlySolved:r.independentlySolved,lessons:r.lessons,
    assessments:r.assessments.map(a=>({form:a.form,at:a.at,correct:a.correct,total:8})),feedback:r.feedback.map(f=>({category:f.category,rating:f.rating,note:f.note}))};
}
export function mergeTrialReports(previous: TrialReport[], incoming: TrialReport[]): TrialReport[] {
  const map=new Map(previous.map(r=>[r.id,r]));
  for(const r of incoming)if(!map.has(r.id)||map.get(r.id)!.createdAt<r.createdAt)map.set(r.id,r);
  if(map.size>100)throw new Error('حلّل لحد ١٠٠ تقرير في المرة.');
  return [...map.values()];
}
export function trialPair(report: TrialReport) {
  const sorted=[...report.assessments].sort((a,b)=>a.at-b.at);
  const before=sorted.find(a=>a.form==='B');
  const after=sorted.find(a=>a.form==='C'&&before&&a.at>before.at);
  return before&&after?{before:before.correct/8*100,after:after.correct/8*100}:null;
}
