import { starterPuzzles } from './puzzles';
import type { OpeningRecord, Progress, Puzzle, Review, Schedule, Skill } from './types';

export const STORAGE_KEY = 'naqlah:progress:v1';
const DAY = 86400000;
export function freshProgress(): Progress {
  return { version: 1, puzzles: [], schedules: {}, skills: { tactics: { successes: 0, failures: 0 }, safety: { successes: 0, failures: 0 }, calculation: { successes: 0, failures: 0 }, endgame: { successes: 0, failures: 0 } }, reviews: [], sessions: [], openings: {} };
}
export function loadProgress(): Progress {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (data?.version !== 1 || !Array.isArray(data.puzzles) || !Array.isArray(data.reviews) || !Array.isArray(data.sessions) || !data.schedules || !data.skills) return freshProgress();
    for (const skill of ['tactics', 'safety', 'calculation', 'endgame']) if (!Number.isFinite(data.skills[skill]?.successes) || !Number.isFinite(data.skills[skill]?.failures)) return freshProgress();
    // Add opening progress without discarding existing games, reviews or skills.
    const openings: Record<string, OpeningRecord> = {};
    if (data.openings && typeof data.openings === 'object' && !Array.isArray(data.openings)) {
      for (const [id, value] of Object.entries(data.openings)) {
        const record = value as OpeningRecord;
        if (record && typeof record.studied === 'boolean' && [record.attempts, record.cleanRuns, record.lastCompletedAt].every(n => Number.isFinite(n) && n >= 0) && record.cleanRuns <= record.attempts) openings[id] = record;
      }
    }
    return { ...data, openings };
  } catch { return freshProgress(); }
}

export function recordOpening(progress: Progress, id: string, mode: 'learn' | 'train', assisted = false, now = Date.now()): Progress {
  const previous = progress.openings[id] ?? { studied: false, attempts: 0, cleanRuns: 0, lastCompletedAt: 0 };
  return {
    ...progress,
    openings: { ...progress.openings, [id]: { studied: previous.studied || mode === 'learn', attempts: previous.attempts + Number(mode === 'train'), cleanRuns: previous.cleanRuns + Number(mode === 'train' && !assisted), lastCompletedAt: now } },
    sessions: [...new Set([...progress.sessions, localDate(now)])].slice(-366),
  };
}
export function scheduleAttempt(previous: Schedule | undefined, correct: boolean, assisted: boolean, now: number): Schedule {
  const last = previous ?? { due: now, interval: 0, ease: 2.3, repetitions: 0, attempts: 0, successes: 0 };
  const mastered = correct && !assisted;
  const repetitions = mastered ? last.repetitions + 1 : 0;
  const interval = mastered ? repetitions === 1 ? 1 : repetitions === 2 ? 3 : Math.min(90, Math.round(last.interval * last.ease)) : 0;
  return { due: now + (mastered ? interval * DAY : 10 * 60000), interval, ease: Math.max(1.3, Math.min(2.8, last.ease + (mastered ? 0.05 : -0.2))), repetitions, attempts: last.attempts + 1, successes: last.successes + (mastered ? 1 : 0) };
}
export function recordAttempt(progress: Progress, puzzle: Puzzle, correct: boolean, assisted: boolean, now = Date.now()): Progress {
  const skill = progress.skills[puzzle.skill];
  const success = correct && !assisted;
  return { ...progress, schedules: { ...progress.schedules, [puzzle.id]: scheduleAttempt(progress.schedules[puzzle.id], correct, assisted, now) }, skills: { ...progress.skills, [puzzle.skill]: { successes: skill.successes + Number(success), failures: skill.failures + Number(!success) } }, sessions: [...new Set([...progress.sessions, localDate(now)])].slice(-366) };
}
export function localDate(time: number) { const d = new Date(time); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
export function mastery(progress: Progress, skill: Skill): number {
  const s = progress.skills[skill];
  return Math.round(100 * (s.successes + 1) / (s.successes + s.failures + 2));
}
export function allPuzzles(progress: Progress): Puzzle[] { return [...progress.puzzles, ...starterPuzzles]; }
export function orderedPuzzles(progress: Progress, now = Date.now()): Puzzle[] {
  const priority = (p: Puzzle) => {
    const s = progress.schedules[p.id];
    const due = !s || s.due <= now;
    const weakness = 1 - mastery(progress, p.skill) / 100;
    const overdue = s ? Math.max(0, (now - s.due) / DAY) : 0;
    return (due ? 100 : 0) + weakness * 20 + Math.min(10, overdue) + (p.source === 'game' ? 5 : 0);
  };
  return allPuzzles(progress).sort((a, b) => priority(b) - priority(a));
}
export function addReview(progress: Progress, review: Review): Progress {
  let puzzles = progress.puzzles;
  if (review.loss >= 60 && review.stable && review.best.move !== review.played && !puzzles.some(p => p.fen.split(' ').slice(0, 4).join(' ') === review.fen.split(' ').slice(0, 4).join(' '))) {
    const puzzle: Puzzle = { id: 'game-' + review.id, fen: review.fen, solution: review.best.move, line: review.best.pv, title: review.motif.title, description: 'موقف من لعبك. جرّب تلاقي نقلة أفضل من المرة اللي فاتت.', skill: review.motif.skill, source: 'game', createdAt: Date.now() };
    puzzles = [puzzle, ...puzzles].slice(0, 150);
  }
  return { ...progress, puzzles, reviews: [...progress.reviews, review].slice(-500), sessions: [...new Set([...progress.sessions, localDate(Date.now())])].slice(-366) };
}
