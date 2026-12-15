import { afterEach, describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import { checkOpeningMove, openingFen, openings } from '../src/lib/openings';
import { freshProgress, loadProgress, recordOpening, STORAGE_KEY } from '../src/lib/progress';

afterEach(() => vi.unstubAllGlobals());

describe('opening lesson validity', () => {
  it.each(openings)('$id replays legally, including all castling and captures', lesson => {
    const game = new Chess();
    for (const [index, step] of lesson.steps.entries()) {
      expect(game.fen()).toBe(step.before);
      expect(step.color).toBe(game.turn());
      const move = game.move(step.san);
      expect(move.from + move.to + (move.promotion ?? '')).toBe(step.uci);
      expect(game.fen()).toBe(step.after);
      expect(openingFen(lesson, index + 1)).toBe(game.fen());
      expect(step.note.length).toBeGreaterThan(20);
    }
    expect(game.isGameOver()).toBe(false);
    const source = new Chess(); source.loadPgn(lesson.sourcePgn);
    expect(lesson.steps.slice(0, source.history().length).map(s => s.san)).toEqual(source.history());
  });
  it('keeps legal alternatives separate from illegal moves and the taught line', () => {
    expect(checkOpeningMove(openings[0], 0, 'e2e4').kind).toBe('correct');
    expect(checkOpeningMove(openings[0], 0, 'd2d4')).toEqual({ kind: 'deviation', san: 'd4' });
    expect(checkOpeningMove(openings[0], 0, 'e2e5').kind).toBe('illegal');
    expect(checkOpeningMove(openings[0], openings[0].steps.length, 'e2e4').kind).toBe('illegal');
  });
  it('has playable white and black courses with unique ids', () => {
    expect(new Set(openings.map(o => o.id)).size).toBe(openings.length);
    expect(openings.filter(o => o.color === 'b').length).toBeGreaterThan(0);
    expect(openings.filter(o => o.color === 'w').length).toBeGreaterThan(0);
  });
});

describe('opening learning progress', () => {
  it('migrates existing progress without losing puzzle or game history', () => {
    const { openings: _, ...legacy } = freshProgress();
    legacy.skills.tactics = { successes: 8, failures: 3 };
    legacy.sessions = ['2026-12-14'];
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === STORAGE_KEY ? JSON.stringify(legacy) : null });
    const migrated = loadProgress();
    expect(migrated.openings).toEqual({});
    expect(migrated.skills.tactics).toEqual({ successes: 8, failures: 3 });
    expect(migrated.sessions).toEqual(['2026-12-14']);
  });
  it('does not turn viewing a line or assisted training into independent mastery', () => {
    const p = recordOpening(freshProgress(), 'italian', 'learn', false, 1700000000000);
    expect(p.openings.italian).toMatchObject({ studied: true, attempts: 0, cleanRuns: 0 });
    const assisted = recordOpening(p, 'italian', 'train', true, 1700000001000);
    expect(assisted.openings.italian).toMatchObject({ studied: true, attempts: 1, cleanRuns: 0 });
    const independent = recordOpening(assisted, 'italian', 'train', false, 1700000002000);
    expect(independent.openings.italian).toMatchObject({ studied: true, attempts: 2, cleanRuns: 1 });
    expect(independent.skills).toEqual(freshProgress().skills);
    expect(independent.sessions).toHaveLength(1);
  });
  it('drops malformed opening records without dropping the rest of the profile', () => {
    const p = freshProgress();
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ ...p, openings: { bad: { studied: true, attempts: 0, cleanRuns: 9, lastCompletedAt: 1 }, okay: { studied: false, attempts: 1, cleanRuns: 1, lastCompletedAt: 1 } } }) });
    expect(Object.keys(loadProgress().openings)).toEqual(['okay']);
  });
});
