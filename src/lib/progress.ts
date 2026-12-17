import { starterPuzzles } from './puzzles';
import { transferPuzzles } from './transfer';
import { coursePuzzles } from './curriculum';
import { parseProgress } from './backup';
import { completeDaily, effectiveMastery } from './learning';
import { collectHighlights } from './highlights';
import type { OpeningRecord, Progress, Puzzle, Review, Schedule, Skill } from './types';

export const STORAGE_KEY = 'naqlah:progress:v1';
const DAY = 86400000;
export function freshProgress(): Progress {
  return { version: 1, rushRuns: [], visionRuns: [], puzzles: [], schedules: {}, skills: { tactics: { successes: 0, failures: 0 }, safety: { successes: 0, failures: 0 }, calculation: { successes: 0, failures: 0 }, endgame: { successes: 0, failures: 0 } }, reviews: [], highlights: [], calculations: [], coachAttempts: [], games: [], onlineToken: '', matches: [], favoriteBots: [], botCup: null, sessions: [], openings: {}, assessment: null, practical: null, practicalHistory: [], onboarded: false, feedback: [], pilotId: '', endgames: {}, endgameRun: null, lessons: {}, plans: {} };
}
export function loadProgress(): Progress {
  try { return parseProgress(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')); }
  catch { return freshProgress(); }
}

export function recordOpening(progress: Progress, id: string, mode: 'learn' | 'train', assisted = false, now = Date.now()): Progress {
  const previous = progress.openings[id] ?? { studied: false, attempts: 0, cleanRuns: 0, lastCompletedAt: 0 };
  const next = {
    ...progress,
    openings: { ...progress.openings, [id]: { studied: previous.studied || mode === 'learn', attempts: previous.attempts + Number(mode === 'train'), cleanRuns: previous.cleanRuns + Number(mode === 'train' && !assisted), lastCompletedAt: now } },
    sessions: [...new Set([...progress.sessions, localDate(now)])].slice(-366),
  };
  return mode === 'train' ? completeDaily(next, 'opening', id, now) : next;
}
export function scheduleAttempt(previous: Schedule | undefined, correct: boolean, assisted: boolean, now: number): Schedule {
  const last = previous ?? { due: now, interval: 0, ease: 2.3, repetitions: 0, attempts: 0, successes: 0 };
  const mastered = correct && !assisted;
  const repetitions = mastered ? last.repetitions + 1 : 0;
  const interval = mastered ? repetitions === 1 ? 1 : repetitions === 2 ? 3 : Math.min(90, Math.round(last.interval * last.ease)) : 0;
  return { ...last, due: now + (mastered ? interval * DAY : 10 * 60000), interval, ease: Math.max(1.3, Math.min(2.8, last.ease + (mastered ? 0.05 : -0.2))), repetitions, attempts: last.attempts + 1, successes: last.successes + (mastered ? 1 : 0) };
}
export function recordAttempt(progress: Progress, puzzle: Puzzle, correct: boolean, assisted: boolean, now = Date.now()): Progress {
  const skill = progress.skills[puzzle.skill];
  const success = correct && !assisted;
  const next = { ...progress, schedules: { ...progress.schedules, [puzzle.id]: scheduleAttempt(progress.schedules[puzzle.id], correct, assisted, now) }, skills: { ...progress.skills, [puzzle.skill]: { successes: skill.successes + Number(success), failures: skill.failures + Number(!success) } }, sessions: [...new Set([...progress.sessions, localDate(now)])].slice(-366) };
  return correct ? completeDaily(next, 'puzzle', puzzle.id, now) : next;
}
export function localDate(time: number) { const d = new Date(time); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
export function mastery(progress: Progress, skill: Skill): number {
  const s = progress.skills[skill];
  return Math.round(100 * (s.successes + 1) / (s.successes + s.failures + 2));
}
export function allPuzzles(progress: Progress): Puzzle[] { return [...progress.puzzles, ...starterPuzzles, ...coursePuzzles, ...transferPuzzles]; }
export function orderedPuzzles(progress: Progress, now = Date.now()): Puzzle[] {
  const priority = (p: Puzzle) => {
    const s = progress.schedules[p.id];
    const due = !s || s.due <= now;
    const weakness = 1 - effectiveMastery(progress, p.skill) / 100;
    const overdue = s ? Math.max(0, (now - s.due) / DAY) : 0;
    return (due ? 100 : 0) + weakness * 20 + Math.min(10, overdue) + (p.source === 'game' ? 5 : 0);
  };
  return allPuzzles(progress).sort((a, b) => priority(b) - priority(a));
}
export function addReview(progress: Progress, review: Review): Progress {
  if (progress.reviews.some(r => r.id === review.id)) return progress;
  let puzzles = progress.puzzles;
  if (review.loss >= 60 && review.stable && review.best.move !== review.played && !puzzles.some(p => p.fen.split(' ').slice(0, 4).join(' ') === review.fen.split(' ').slice(0, 4).join(' '))) {
    const puzzle: Puzzle = { id: 'game-' + review.id, theme: review.motif.kind==='fork'?'fork':review.motif.kind==='hanging'?'safety':review.motif.kind==='promotion'?'promotion':review.motif.kind==='mate'?'ladder':undefined, fen: review.fen, solution: review.best.move, line: review.best.pv, decisions: review.best.pv.length >= 5 ? 3 : review.best.pv.length >= 3 ? 2 : 1, title: review.motif.title, description: 'موقف من لعبك. اختار نقلة قوية، وكمّل الحساب مع ردود المحرك لو التمرين متسلسل.', skill: review.motif.skill, source: 'game', createdAt: Date.now() };
    puzzles = [puzzle, ...puzzles].slice(0, 150);
  }
  const next = { ...progress, puzzles, reviews: [...progress.reviews, review].slice(-500), highlights: collectHighlights(progress.highlights, [review]), sessions: [...new Set([...progress.sessions, localDate(Date.now())])].slice(-366) };
  return next.reviews.filter(r => r.source !== 'import' && localDate(r.createdAt) === localDate(Date.now())).length >= 3 ? completeDaily(next, 'game', 'play') : next;
}
