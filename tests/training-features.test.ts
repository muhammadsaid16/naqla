import { describe, it, expect, vi, afterEach } from 'vitest';
import { Chess } from 'chess.js';
import { collectHighlights, highlightFrames } from '../src/lib/highlights';
import { addReview, freshProgress } from '../src/lib/progress';
import { parseProgress } from '../src/lib/backup';
import { assessCalculation, calculationPosition, saveCalculation, validCalculation } from '../src/lib/calculation';
import { scenarioStatus, trainingScenarios } from '../src/lib/training-scenarios';
import { clockLabel, spendTime, validClock } from '../src/lib/decision-clock';
import { playUci } from '../src/lib/analysis';
import { saveBlob } from '../src/lib/platform';
import type { CalculationResult, EngineLine, Review } from '../src/lib/types';
import type { StockfishEngine } from '../src/lib/engine';

const fen = '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16';
const pv = ['b3b8', 'd7b8', 'd1d8'];
const line: EngineLine = { move: pv[0], pv, score: { kind: 'mate', value: 2 }, depth: 30, nodes: 240000 };
const review: Review = { id: 'opera', fen, played: pv[0], san: 'Qb8+', color: 'w', ply: 1, best: line, actual: line, loss: 0, grade: 'best', stable: true, createdAt: 1, motif: { kind: 'calculation', skill: 'calculation', title: 'حساب', explanation: 'خط قانوني', squares: [] } };
const result: CalculationResult = { id: 'calculation', taskId: 'opera', at: 100, line: pv, losses: [0, 0, 0], bests: pv };
afterEach(() => vi.unstubAllGlobals());

describe('persisted best move gallery', () => {
  it('archives a Brilliant independently of the last 500 reviews and deduplicates replayed positions', () => {
    let p = addReview(freshProgress(), review);
    for (let i = 0; i < 510; i++) p = addReview(p, { ...review, id: 'ordinary-' + i, grade: 'good', loss: 20 });
    expect(p.reviews.some(r => r.id === review.id)).toBe(false);
    expect(p.highlights).toEqual([review]);
    p = addReview(p, { ...review, id: 'repeated' });
    expect(p.highlights).toHaveLength(1);
    expect(parseProgress(JSON.parse(JSON.stringify(p))).highlights).toEqual([review]);
  });
  it('keeps uncertain and illegal moves out and renders the actual move rather than a different best PV', () => {
    expect(collectHighlights([], [{ ...review, stable: false }, { ...review, played: 'a1a8' }])).toEqual([]);
    const ordinary = { ...review, fen: new Chess().fen(), played: 'e2e4', actual: { ...line, pv: ['d2d4'] } };
    expect(highlightFrames(ordinary)).toHaveLength(2);
    expect(new Chess(highlightFrames(ordinary)[1]).get('e4')?.type).toBe('p');
  });
  it('migrates legacy progress and rejects malformed gallery or calculation fields', () => {
    const old = { ...freshProgress(), reviews: [review] } as Record<string, unknown>; delete old.highlights; delete old.calculations;
    expect(parseProgress(old).highlights).toHaveLength(1); expect(parseProgress(old).calculations).toEqual([]);
    expect(() => parseProgress({ ...freshProgress(), highlights: [{ ...review, stable: false }] })).toThrow();
    expect(() => parseProgress({ ...freshProgress(), calculations: [{ ...result, line: ['a1a8'] }] })).toThrow();
  });
});
describe('predict both sides before analysis', () => {
  it('checks each decision from its own position using equal budgets and stores no baseline mastery', async () => {
    const search = vi.fn(async (position: string) => {
      const i = pv.findIndex((_, index) => calculationPosition('opera', pv.slice(0, index)).fen() === position);
      return { ...line, move: pv[i], pv: pv.slice(i), score: { kind: 'cp', value: 0 } };
    });
    const value = await assessCalculation({ search } as unknown as StockfishEngine, 'opera', pv);
    expect(value.losses).toEqual([0, 0, 0]); expect(search.mock.calls).toHaveLength(3);
    const p = freshProgress(); const next = saveCalculation(p, value);
    expect(next.calculations).toHaveLength(1); expect(next.skills).toEqual(p.skills); expect(next.practical).toBeNull();
    expect(saveCalculation(next, value)).toBe(next); expect(parseProgress(JSON.parse(JSON.stringify(next))).calculations).toEqual([value]);
  });
  it('rejects partial or illegal predictions, illegal best replies and mismatched score arrays', async () => {
    expect(validCalculation({ ...result, line: pv.slice(0, 2), losses: [0, 0], bests: pv.slice(0, 2) })).toBe(false);
    expect(validCalculation({ ...result, bests: ['a1a8', ...pv.slice(1)] })).toBe(false);
    expect(validCalculation({ ...result, losses: [NaN, 0, 0] })).toBe(false);
    const search = vi.fn(); await expect(assessCalculation({ search } as unknown as StockfishEngine, 'opera', pv.slice(0, 2))).rejects.toThrow(); expect(search).not.toHaveBeenCalled();
  });
  it('cancels without committing partial results', async () => {
    const ctrl = new AbortController(); const search = vi.fn(async () => { ctrl.abort(); return line; });
    await expect(assessCalculation({ search } as unknown as StockfishEngine, 'opera', pv, ctrl.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
describe('themed game goals and decision clock', () => {
  it('starts every scenario from a playable position and requires actual draw or mate for those goals', () => {
    for (const task of trainingScenarios) expect(new Chess(task.fen).isGameOver()).toBe(false);
    const game = new Chess(trainingScenarios.find(s => s.id === 'save-draw')!.fen);
    expect(scenarioStatus('save-draw', game, [])?.state).toBe('playing');
    const drawn = new Chess('7k/8/8/8/8/8/8/K7 w - - 0 1');
    expect(scenarioStatus('save-draw', drawn, [])?.state).toBe('success');
    expect(scenarioStatus('development', drawn, [])?.state).toBe('retry');
    const mate = new Chess(fen); pv.forEach(m => playUci(mate, m));
    expect(scenarioStatus('development', mate, [])?.state).toBe('success');
    expect(scenarioStatus('development', mate, [], true)?.state).toBe('retry');
  });
  it('does not award successful defense for merely surviving six moves after large losses', () => {
    const game = new Chess(trainingScenarios[0].fen);
    for (let i = 0; i < 12; i++) game.move(game.moves()[0]);
    const safe = Array.from({ length: 6 }, (_, i) => ({ ...review, id: String(i), best: { ...line, score: { kind: 'cp' as const, value: -100 } }, actual: { ...line, score: { kind: 'cp' as const, value: -100 } } }));
    expect(scenarioStatus('exposed-king', game, safe)?.state).toBe('success');
    expect(scenarioStatus('exposed-king', game, safe.map(r => ({ ...r, loss: 300 })))?.state).toBe('retry');
  });
  it('clamps elapsed thinking time, rejects corrupt clocks and formats expiration correctly', () => {
    const clock = { limitMs: 180000, remainingMs: 1000 };
    expect(spendTime(clock, 250)).toEqual({ ...clock, remainingMs: 750 });
    expect(spendTime(clock, -500)).toEqual(clock); expect(spendTime(clock, 10000).remainingMs).toBe(0);
    expect(validClock({ limitMs: 180000, remainingMs: Infinity })).toBe(false); expect(validClock({ limitMs: 180000, remainingMs: 200000 })).toBe(false);
    expect(clockLabel(1)).toBe('0:01'); expect(clockLabel(0)).toBe('0:00');
  });
});
describe('offline binary export to Android', () => {
  it('sends binary bytes and a matching MIME to the main-frame bridge', async () => {
    const postMessage = vi.fn(); vi.stubGlobal('location', { origin: 'https://appassets.androidplatform.net' }); vi.stubGlobal('window', { NaqlahNative: { postMessage } });
    await saveBlob(new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0])], { type: 'image/png' }), 'naqlah-move.png');
    expect(JSON.parse(postMessage.mock.calls[0][0])).toMatchObject({ action: 'saveBinary', filename: 'naqlah-move.png', mime: 'image/png', base64: 'iVBORw0KGgoAAAAA' });
  });
  it('reports unsupported binary export and refuses oversized payloads before conversion', async () => {
    vi.stubGlobal('location', { origin: 'https://appassets.androidplatform.net' }); vi.stubGlobal('window', {});
    await expect(saveBlob(new Blob(['data']), 'move.png')).rejects.toThrow('Android System WebView');
    await expect(saveBlob(new Blob([new Uint8Array(8 * 1024 * 1024 + 1)]), 'move.png')).rejects.toThrow('٨ ميجابايت');
  });
});
