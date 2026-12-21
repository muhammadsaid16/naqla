import { effectiveMastery } from './learning';
import type { Progress, Puzzle, Skill, SkillRecord } from './types';

/** Internal puzzle ability, not a competitive player Elo. Legacy records keep their counters. */
export function learnerAbility(progress: Progress, skill: Skill) {
  const record = progress.skills[skill];
  const hasBaseline = progress.assessment !== null || progress.practical !== null || record.successes + record.failures > 0;
  return { rating: record.rating ?? (hasBaseline ? 400 + 16 * effectiveMastery(progress, skill) : 600), deviation: record.ratingDeviation ?? 300 };
}
export function puzzleDifficulty(puzzle: Puzzle): number {
  return puzzle.rating ?? Math.min(1800, 600 + 180 * ((puzzle.decisions ?? 1) - 1) + 80 * Math.max(0, Math.ceil(puzzle.line.length / 2) - 1));
}
export const solveProbability = (ability: number, difficulty: number) => 1 / (1 + 10 ** ((difficulty - ability) / 400));
/** Aim for achievable but informative practice; this target is a product policy, not a measured optimum. */
export function learningFit(progress: Progress, puzzle: Puzzle): number {
  const ability = learnerAbility(progress, puzzle.skill);
  return 1 - Math.abs(solveProbability(ability.rating, puzzleDifficulty(puzzle)) - 0.75);
}
export function updateAbility(progress: Progress, puzzle: Puzzle, correct: boolean): SkillRecord {
  const old = progress.skills[puzzle.skill], ability = learnerAbility(progress, puzzle.skill);
  const expected = solveProbability(ability.rating, puzzleDifficulty(puzzle));
  const step = Math.max(20, Math.min(100, ability.deviation / 3));
  return { ...old, rating: Math.max(100, Math.min(3500, ability.rating + step * (Number(correct) - expected))),
    ratingDeviation: Math.max(60, ability.deviation * 0.97), ratedAttempts: (old.ratedAttempts ?? 0) + 1 };
}
