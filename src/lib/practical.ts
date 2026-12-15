import { Chess } from 'chess.js';
import { playUci, scoreValue } from './analysis';
import { engine, type StockfishEngine } from './engine';
import { practicalSettings } from './transfer';
import type { PracticalAnswer, PracticalForm, PracticalStep, Puzzle } from './types';

export function practicalPosition(task: Puzzle, steps: PracticalStep[]): Chess {
  const game = new Chess(task.fen);
  const color = game.turn();
  for (const [index, step] of steps.entries()) {
    if (!step || !Number.isFinite(step.loss) || step.loss < 0 || game.isGameOver() || game.turn() !== color) throw new Error('سلسلة قرارات غير صالحة.');
    playUci(game, step.played);
    if (step.loss > 30 && (index !== steps.length - 1 || step.reply !== null)) throw new Error('السلسلة استمرت بعد قرار غير صحيح.');
    if (step.reply !== null) {
      if (typeof step.reply !== 'string' || game.isGameOver()) throw new Error('رد الخصم غير صالح.');
      playUci(game, step.reply);
    }
  }
  return game;
}

export function practicalOutcome(task: Puzzle, steps: PracticalStep[], form: PracticalForm, skipped = false) {
  const game = practicalPosition(task, steps);
  const required = practicalSettings[form].decisions;
  if (steps.length > required) throw new Error('قرارات أكثر من المطلوب.');
  const loss = steps.length ? Math.max(...steps.map(step => step.loss)) : null;
  const mate = game.isCheckmate() && game.turn() !== new Chess(task.fen).turn();
  const complete = steps.length === required || mate;
  const correct = !skipped && loss !== null && loss <= 30 && complete && (required === 1 || !game.isGameOver() || mate);
  return { game, correct, loss, finished: skipped || (loss !== null && loss > 30) || steps.length === required || game.isGameOver() };
}

export function practicalAnswer(task: Puzzle, steps: PracticalStep[], form: PracticalForm, skipped = false): PracticalAnswer {
  const outcome = practicalOutcome(task, steps, form, skipped);
  if (!outcome.finished) throw new Error('الموقف لسه ما اكتملش.');
  return { taskId: task.id, skill: task.skill, played: steps[0]?.played ?? null, correct: outcome.correct, loss: outcome.loss,
    ...(practicalSettings[form].decisions > 1 ? { steps, ...(skipped ? { skipped: true } : {}) } : {}) };
}

export function validateAdvancedAnswer(task: Puzzle, answer: PracticalAnswer, form: PracticalForm): boolean {
  try {
    if (!Array.isArray(answer.steps) || (answer.skipped !== undefined && typeof answer.skipped !== 'boolean')) return false;
    const expected = practicalAnswer(task, answer.steps, form, answer.skipped === true);
    return answer.played === expected.played && answer.loss === expected.loss && answer.correct === expected.correct;
  } catch { return false; }
}

export async function advancePractical(task: Puzzle, previous: PracticalStep[], move: string, form: PracticalForm, signal: AbortSignal,
  search: StockfishEngine['search'] = engine.search.bind(engine)) {
  const { nodes, decisions } = practicalSettings[form];
  if (previous.length >= decisions) throw new Error('الموقف اكتمل بالفعل.');
  const game = practicalPosition(task, previous);
  const fen = game.fen();
  const best = await search(fen, { nodes, signal });
  signal.throwIfAborted();
  const actual = best.move === move ? best : await search(fen, { nodes, move, signal });
  signal.throwIfAborted();
  const bothWinByMate = best.score.kind === 'mate' && best.score.value > 0 && actual.score.kind === 'mate' && actual.score.value > 0;
  const step: PracticalStep = { played: move, loss: bothWinByMate ? 0 : Math.max(0, scoreValue(best.score) - scoreValue(actual.score)), reply: null };
  playUci(game, move);
  if (step.loss <= 30 && previous.length + 1 < decisions && !game.isGameOver()) {
    const reply = await search(game.fen(), { nodes, signal });
    signal.throwIfAborted();
    playUci(game, reply.move);
    step.reply = reply.move;
  }
  const steps = [...previous, step];
  const outcome = practicalOutcome(task, steps, form);
  return { steps, fen: game.fen(), finished: outcome.finished, review: { fen, best: best.move, played: move } };
}
