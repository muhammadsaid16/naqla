import { diagnosticMotif } from './tactical-patterns';
import { starterPuzzles } from './puzzles';
import { transferPuzzles } from './transfer';
import { coursePuzzles } from './curriculum';
import { parseProgress } from './backup';
import { completeDaily, effectiveMastery } from './learning';
import { collectHighlights } from './highlights';
import { learningFit, updateAbility } from './adaptive-learning';
import { canCountPractice, localDate, positionKey, positionSchedules, previousPracticeHelp } from './practice-evidence';
import { reviewMemory, recallProbability } from './memory-scheduler';
import { puzzlePattern, recordPattern, weaknessProfile } from './weakness-profile';
import { generatedPuzzle,trainableGeneratedPuzzle } from './puzzle-quality';
export { localDate } from './practice-evidence';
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
export function scheduleAttempt(previous: Schedule | undefined, correct: boolean, assisted: boolean, now: number, eligible = true): Schedule {
  const last = previous ?? { due: now, interval: 0, ease: 2.3, repetitions: 0, attempts: 0, successes: 0 };
  const independent = correct && !assisted && last.helpDay !== localDate(now);
  const count = eligible && !(last.memory&&last.memory.last_review>now) && !(last.evidenceAt !== undefined && (last.evidenceAt > now || localDate(last.evidenceAt) === localDate(now))) && (!correct || last.attempts === 0 || last.due <= now);
  const activity = { ...last, attempts: last.attempts + 1, ...(assisted ? { helpDay: localDate(now) } : {}) };
  if (!count) return activity;
  const repetitions = independent ? last.repetitions + 1 : 0;
  const memory=!assisted&&last.helpDay!==localDate(now)?reviewMemory(last.memory,correct,now):last.memory;
  const due=independent?memory!.due:now+10*60000;
  const interval=independent?(due-now)/DAY:0;
  return { ...activity, ...(memory?{memory}:{}), evidenceAt: now, due, interval, ease: Math.max(1.3, Math.min(2.8, last.ease + (independent ? 0.05 : -0.2))), repetitions, successes: last.successes + Number(independent) };
}
export function recordAttempt(progress: Progress, puzzle: Puzzle, correct: boolean, assisted: boolean, now = Date.now(), patternCorrect=correct): Progress {
  const helped = assisted || previousPracticeHelp(progress, puzzle.fen, now, puzzle.id);
  const eligible = canCountPractice(progress, puzzle, now, correct);
  const previous = positionSchedules(progress, puzzle.fen, puzzle.id).sort((a,b) => (b.evidenceAt ?? 0) - (a.evidenceAt ?? 0))[0];
  const schedule = { ...scheduleAttempt(previous, correct, helped, now, eligible), position: positionKey(puzzle.fen) };
  const success = correct && !helped;
  const diagnostic = puzzle.diagnostic ?? (puzzle.source !== 'game' || progress.reviews.some(r => `game-${r.id}` === puzzle.id && diagnosticMotif(r.motif)));
  const skill = eligible && diagnostic ? {
    ...(helped ? progress.skills[puzzle.skill] : updateAbility(progress, puzzle, correct)),
    successes: progress.skills[puzzle.skill].successes + Number(success),
    failures: progress.skills[puzzle.skill].failures + Number(!success),
  } : progress.skills[puzzle.skill];
  const pattern=puzzlePattern(puzzle);
  const patternAttempts=eligible&&!helped&&diagnostic&&pattern?recordPattern(progress.patternAttempts??[],{fen:puzzle.fen,pattern,correct:patternCorrect,at:now}):progress.patternAttempts;
  const next = { ...progress, ...(patternAttempts?{patternAttempts}:{}), schedules: { ...progress.schedules, [puzzle.id]: schedule }, skills: { ...progress.skills, [puzzle.skill]: skill }, sessions: [...new Set([...progress.sessions, localDate(now)])].slice(-366) };
  return correct ? completeDaily(next, 'puzzle', puzzle.id, now) : next;
}
export function mastery(progress: Progress, skill: Skill): number {
  const s = progress.skills[skill];
  return Math.round(100 * (s.successes + 1) / (s.successes + s.failures + 2));
}
export function allPuzzles(progress: Progress): Puzzle[] { return [...progress.puzzles, ...starterPuzzles, ...coursePuzzles, ...transferPuzzles]; }
export function orderedPuzzles(progress: Progress, now = Date.now()): Puzzle[] {
  const patterns=weaknessProfile(progress,now).filter(p=>p.recurring);
  const priority = (p: Puzzle) => {
    const s = progress.schedules[p.id];
    const due = !s || s.due <= now;
    const weakness = 1 - effectiveMastery(progress, p.skill) / 100;
    const overdue = s ? Math.max(0, (now - s.due) / DAY) : 0;
    const pattern=puzzlePattern(p),focus=patterns.find(f=>f.pattern===pattern);
    const recall=recallProbability(s?.memory,now);
    return (due ? 100 : 0) + weakness * 20 + learningFit(progress, p) * 20 + (due && s && !s.successes ? 15 : 0) + Math.min(10, overdue) + (p.source === 'game' ? 5 : 0) + (focus?Math.min(12,focus.priority*24):0) + (due&&recall!==null?(1-recall)*8:0);
  };
  return allPuzzles(progress).filter(p=>p.source!=='game'||trainableGeneratedPuzzle(p)).map(p=>({p,priority:priority(p)})).sort((a,b)=>b.priority-a.priority).map(entry=>entry.p);
}
export function addReview(progress: Progress, review: Review): Progress {
  if (progress.reviews.some(r => r.id === review.id)) return progress;
  let puzzles = progress.puzzles;
  if (review.loss >= 60 && review.stable && review.best.move !== review.played && !puzzles.some(p => p.fen.split(' ').slice(0, 4).join(' ') === review.fen.split(' ').slice(0, 4).join(' '))) {
    const puzzle=generatedPuzzle(review);
    if(puzzle)puzzles = [puzzle, ...puzzles].slice(0, 150);
  }
  const next = { ...progress, puzzles, reviews: [...progress.reviews, review].slice(-500), highlights: collectHighlights(progress.highlights, [review]), sessions: [...new Set([...progress.sessions, localDate(Date.now())])].slice(-366) };
  return next.reviews.filter(r => r.source !== 'import' && localDate(r.createdAt) === localDate(Date.now())).length >= 3 ? completeDaily(next, 'game', 'play') : next;
}
