import { diagnostic, lessons } from './curriculum';
import { openings } from './openings';
import { localDate, mastery, orderedPuzzles } from './progress';
import type { Assessment, PlanItem, Progress, Skill } from './types';

export const skills: Skill[] = ['tactics', 'safety', 'calculation', 'endgame'];
export function diagnosticScore(assessment: Assessment | null, skill?: Skill): number | null {
  if (!assessment) return null;
  const answers = assessment.answers.filter(a => !skill || a.skill === skill);
  return answers.length ? Math.round(100 * answers.filter(a => a.correct).length / answers.length) : null;
}
export function effectiveMastery(progress: Progress, skill: Skill): number {
  const record = progress.skills[skill];
  const baseline = diagnosticScore(progress.assessment, skill) ?? 50;
  const observations = record.successes + record.failures;
  // A two-answer diagnostic is a weak prior; practice gradually outweighs it.
  return observations ? (baseline * 2 + mastery(progress, skill) * observations) / (2 + observations) : baseline;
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
  const opening = [...openings].sort((a, b) => (progress.openings[a.id]?.cleanRuns ?? 0) - (progress.openings[b.id]?.cleanRuns ?? 0))[0];
  return [
    { id: `lesson:${lesson.id}`, kind: 'lesson', target: lesson.id, label: lesson.title },
    ...orderedPuzzles(progress).slice(0, 3).map(p => ({ id: `puzzle:${p.id}`, kind: 'puzzle' as const, target: p.id, label: p.title })),
    { id: `opening:${opening.id}`, kind: 'opening', target: opening.id, label: `تدرّب على ${opening.name}` },
    { id: 'game', kind: 'game', target: 'play', label: 'العب ٣ نقلات وراجع تحليلها' },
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
