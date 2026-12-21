import type { Progress, Puzzle, Schedule } from './types';

export const positionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
export function localDate(time: number) {
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function positionSchedules(progress: Progress, fen: string, id?: string): Schedule[] {
  const key = positionKey(fen);
  const aliases = new Set(progress.puzzles.filter(p => positionKey(p.fen) === key).map(p => p.id));
  if (id) aliases.add(id);
  return Object.entries(progress.schedules).filter(([name, s]) => aliases.has(name) || s.position === key || s.coachPosition === key).map(([, s]) => s);
}
export function observedToday(progress: Progress, fen: string, now: number, id?: string): boolean {
  const day = localDate(now), key = positionKey(fen);
  return positionSchedules(progress, fen, id).some(s => s.evidenceAt !== undefined && (s.evidenceAt > now || localDate(s.evidenceAt) === day) || s.coachDay === day)
    || progress.coachAttempts.some(a => positionKey(a.fen) === key && a.counted && (a.at > now || localDate(a.at) === day));
}
export function previousPracticeHelp(progress: Progress, fen: string, now = Date.now(), id?: string): boolean {
  const day = localDate(now);
  return positionSchedules(progress, fen, id).some(s => s.helpDay === day || s.coachHelpDay === day);
}
export function canCountPractice(progress: Progress, puzzle: Puzzle, now: number, correct = true): boolean {
  return !observedToday(progress, puzzle.fen, now, puzzle.id)
    && (!correct || !positionSchedules(progress, puzzle.fen, puzzle.id).some(s => s.attempts > 0 && s.due > now));
}
