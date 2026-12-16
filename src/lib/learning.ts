import { Chess } from 'chess.js';
import { playUci } from './analysis';
import { practicalForms } from './transfer';
import { validateAdvancedAnswer } from './practical';
import { diagnostic, lessons } from './curriculum';
import { openings } from './openings';
import { localDate, mastery, orderedPuzzles } from './progress';
import type { Assessment, PracticalAssessment, PlanItem, Progress, Skill } from './types';

export const skills: Skill[] = ['tactics', 'safety', 'calculation', 'endgame'];
export function diagnosticScore(assessment: Assessment | null, skill?: Skill): number | null {
  if (!assessment) return null;
  const answers = assessment.answers.filter(a => !skill || a.skill === skill);
  return answers.length ? Math.round(100 * answers.filter(a => a.correct).length / answers.length) : null;
}
export function effectiveMastery(progress: Progress, skill: Skill): number {
  const record = progress.skills[skill];
  const theory = diagnosticScore(progress.assessment, skill);
  const practical = practicalScore(progress.practical,skill);
  const weight = (theory === null ? 0 : 2) + (practical === null ? 0 : 4);
  const baseline = weight ? ((theory??0)*2+(practical??0)*4)/weight : 50;
  const observations = record.successes + record.failures;
  return observations ? (baseline * (weight||2) + mastery(progress, skill) * observations) / ((weight||2) + observations) : baseline;
}
export function practicalScore(assessment: PracticalAssessment | null, skill?: Skill): number | null {
  if (!assessment) return null;
  const answers=assessment.answers.filter(a=>!skill||a.skill===skill);
  return answers.length?Math.round(100*answers.filter(a=>a.correct).length/answers.length):null;
}
function legalAnswer(fen:string,move:string):boolean{try{playUci(new Chess(fen),move);return true;}catch{return false;}}
export function validatePractical(value: PracticalAssessment): boolean {
  const form=value.form??'A';
  const tasks=Object.hasOwn(practicalForms,form)?practicalForms[form]:undefined;
  return !!tasks && Number.isFinite(value.at) && value.at>0 && Array.isArray(value.answers) && value.answers.length===tasks.length && tasks.every(p=>value.answers.filter(a=>a && a.taskId===p.id && a.skill===p.skill && typeof a.correct==='boolean' && (form==='D'||form==='E' ? validateAdvancedAnswer(p,a,form) : a.played===null ? !a.correct && a.loss===null : typeof a.played==='string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(a.played) && typeof a.loss==='number' && Number.isFinite(a.loss) && a.loss>=0 && a.correct===(a.loss<=30) && legalAnswer(p.fen,a.played))).length===1);
}
export function recordPractical(progress: Progress, value: PracticalAssessment): Progress {
  if(!validatePractical(value))return progress;
  const normalized={...value,form:value.form??'A'};
  let history=[...progress.practicalHistory.filter(r=>r.at!==value.at||r.form!==normalized.form),normalized].slice(-12);
  const challenge=normalized.form==='D'||normalized.form==='E';
  const baseline=challenge?progress.practical:normalized;
  if(baseline&&!history.some(r=>r.at===baseline.at&&r.form===baseline.form))history=[baseline,...history.slice(-11)];
  const next={...progress,practical:baseline,practicalHistory:history,plans:{...progress.plans},sessions:[...new Set([...progress.sessions,localDate(value.at)])].slice(-366)};
  if(challenge)return next;
  const today=localDate(value.at);
  if(!next.plans[today]?.done.length)delete next.plans[today];
  return ensureDailyPlan(next,value.at);
}
export function weakestSkill(progress: Progress): Skill {
  return [...skills].sort((a, b) => effectiveMastery(progress, a) - effectiveMastery(progress, b))[0];
}
export function assessmentLabel(assessment: Assessment | null): string {
  const score = diagnosticScore(assessment);
  return score === null ? 'لسه بنكتشف مستواك' : score < 50 ? 'ابدأ بالأساسيات' : score < 80 ? 'ثبّت الأساس ووسّع الحساب' : 'أساس نظري جيد؛ اختبر التطبيق';
}
export function validateAssessment(a: Assessment): boolean {
  return Number.isFinite(a.at) && a.at > 0 && a.answers.length === diagnostic.length && a.answers.every(x => x && typeof x.id === 'string' && typeof x.correct === 'boolean') && diagnostic.every(q => a.answers.filter(x => x.id === q.id && x.skill === q.skill && typeof x.correct === 'boolean').length === 1);
}
export function buildDailyPlan(progress: Progress): PlanItem[] {
  const weak = weakestSkill(progress);
  const lesson = lessons.find(l => l.skill === weak && !progress.lessons[l.id]?.passedAt) ?? lessons.find(l => !progress.lessons[l.id]?.passedAt) ?? lessons.find(l => l.skill === weak)!;
  const endgameId=['queen-close','queen-full','rook-close','rook-full','queen-black','rook-black'].find(id=>!(progress.endgames[id]?.cleanWins>0))??'rook-full';
  const opening = [...openings].sort((a, b) => (progress.openings[a.id]?.cleanRuns ?? 0) - (progress.openings[b.id]?.cleanRuns ?? 0))[0];
  return [
    { id: `lesson:${lesson.id}`, kind: 'lesson', target: lesson.id, label: lesson.title },
    { id: 'coach:session', kind: 'coach', target: 'session', label: 'جلسة المدرب واختبار الفهم' },
    ...orderedPuzzles(progress).slice(0, 2).map(p => ({ id: `puzzle:${p.id}`, kind: 'puzzle' as const, target: p.id, label: p.title })),
    { id: `opening:${opening.id}`, kind: 'opening', target: opening.id, label: `تدرّب على ${opening.name}` },
    weak==='endgame' ? {id:`endgame:${endgameId}`,kind:'endgame',target:endgameId,label:'حوّل نهاية كاملة إلى مات'} : { id: 'game', kind: 'game', target: 'play', label: 'العب ٣ نقلات وراجع تحليلها' },
  ];
}
export function ensureDailyPlan(progress: Progress, now = Date.now()): Progress {
  const date = localDate(now);
  if (progress.plans[date]) return progress;
  const plans = { ...progress.plans, [date]: { items: buildDailyPlan(progress), done: [] } };
  const dates = Object.keys(plans).sort().slice(-31);
  return { ...progress, plans: Object.fromEntries(dates.map(d => [d, plans[d]])) };
}
export function completeDaily(progress: Progress, kind: PlanItem['kind'], target: string, now = Date.now()): Progress {
  const date = localDate(now);
  const plan = progress.plans[date];
  if (!plan) return progress;
  const match = plan.items.find(i => i.kind === kind && i.target === target);
  if (!match || plan.done.includes(match.id)) return progress;
  return { ...progress, plans: { ...progress.plans, [date]: { ...plan, done: [...plan.done, match.id] } } };
}
export function recordLesson(progress: Progress, id: string, passed: boolean, now = Date.now()): Progress {
  if (!lessons.some(l => l.id === id)) return progress;
  const old = progress.lessons[id];
  const result = { ...progress, sessions: [...new Set([...progress.sessions, localDate(now)])].slice(-366), lessons: { ...progress.lessons, [id]: { readAt: old?.readAt || now, passedAt: passed ? now : old?.passedAt ?? 0 } } };
  return passed ? completeDaily(result, 'lesson', id, now) : result;
}
