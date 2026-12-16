import { Chess } from 'chess.js';
import { playUci, scoreValue } from './analysis';
import type { StockfishEngine } from './engine';
import { transferPuzzles } from './transfer';
import type { CalculationResult, Progress } from './types';
import { localDate } from './progress';

export const calculationTasks = [
  { id: 'opera', title: 'احسب للنهاية', fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16' },
  ...transferPuzzles.filter(p => p.id.startsWith('lichess-')).slice(0, 5).map((p, i) => ({ id: p.id, title: `حساب من مباراة · ${i + 1}`, fen: p.fen })),
];
export function calculationPosition(taskId: string, line: string[]): Chess {
  const task = calculationTasks.find(t => t.id === taskId);
  if (!task || line.length > 3) throw new Error('تحدّي الحساب غير صالح.');
  const game = new Chess(task.fen); line.forEach(move => playUci(game, move)); return game;
}
export function calculationComplete(taskId: string, line: string[]): boolean {
  const game = calculationPosition(taskId, line);
  return line.length === 3 || (line.length > 0 && game.isGameOver());
}
export async function assessCalculation(engine: StockfishEngine, taskId: string, line: string[], signal?: AbortSignal): Promise<CalculationResult> {
  if (!calculationComplete(taskId, line)) throw new Error('كمّل توقعك لثلاث أنصاف نقلات الأول.');
  const game = calculationPosition(taskId, []); const losses: number[] = [], bests: string[] = [];
  for (const move of line) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    const best = await engine.search(game.fen(), { nodes: 160000, signal });
    const actual = best.move === move ? best : await engine.search(game.fen(), { nodes: 160000, move, signal });
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    losses.push(best.score.kind === 'mate' && best.score.value > 0 && actual.score.kind === 'mate' && actual.score.value > 0 ? 0 : Math.max(0, scoreValue(best.score) - scoreValue(actual.score)));
    bests.push(best.move); playUci(game, move);
  }
  return { id: crypto.randomUUID(), taskId, at: Date.now(), line: [...line], losses, bests };
}
export function validCalculation(value: CalculationResult): boolean {
  try {
    if (!value || typeof value.id !== 'string' || value.id.length > 100 || !Number.isFinite(value.at) || value.at < 0 || !Array.isArray(value.line) || !Array.isArray(value.losses) || !Array.isArray(value.bests) || value.line.length !== value.losses.length || value.line.length !== value.bests.length || !value.losses.every(n => Number.isFinite(n) && n >= 0) || !calculationComplete(value.taskId, value.line)) return false;
    const game = calculationPosition(value.taskId, []);
    for (let i = 0; i < value.line.length; i++) { playUci(new Chess(game.fen()), value.bests[i]); playUci(game, value.line[i]); }
    return true;
  } catch { return false; }
}
export function saveCalculation(progress: Progress, result: CalculationResult): Progress {
  if (!validCalculation(result) || progress.calculations.some(r => r.id === result.id)) return progress;
  return { ...progress, calculations: [...progress.calculations, result].slice(-30), sessions: [...new Set([...progress.sessions, localDate(result.at)])].slice(-366) };
}
