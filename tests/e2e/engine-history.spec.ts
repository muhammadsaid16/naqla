import { test, expect } from '@playwright/test';
import { Chess } from 'chess.js';

const root = '6nk/8/8/8/8/8/8/KQ4N1 w - - 0 1';
const cycle = ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1'];

test('real Stockfish sees a losing move as a saving draw only when it receives the repetition history', async ({page}) => {
  await page.goto('/');await expect(page.getByText('المحرك جاهز', {exact: true})).toBeVisible();
  const result = await page.evaluate(async ({root, cycle}) => {
    const path = '/src/lib/';
    const {engine} = await import(path + 'engine.ts');
    const {engineHistory, enginePositionCommand} = await import(path + 'engine-position.ts');
    const chessPath = '/node_modules/chess.js/dist/esm/chess.js';
    const {Chess} = await import(chessPath);
    const game = new Chess(root);cycle.forEach((san: string) => game.move(san));
    const history = engineHistory(game), commands: string[] = [];
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function(message, transfer = []) {
      if (typeof message === 'string' && message.startsWith('position ')) commands.push(message);
      return Reflect.apply(post, this, [message, transfer]);
    };
    try {
      const withoutHistory = await engine.search(game.fen(), {nodes: 240000, move: 'f6g8'});
      const withHistory = await engine.search(game.fen(), {nodes: 240000, move: 'f6g8', history});
      const expected = enginePositionCommand(game.fen(), history);
      game.move('Ng8');
      return {withoutHistory, withHistory, commands, expected, repeated: game.isThreefoldRepetition()};
    } finally {Worker.prototype.postMessage = post;}
  }, {root, cycle});
  expect(result.repeated).toBe(true);
  expect(result.withoutHistory.score.value).toBeLessThan(result.withoutHistory.score.kind === 'cp' ? -100 : 0);
  expect(result.withHistory.score).toEqual({kind: 'cp', value: 0});
  expect(result.commands.at(-1)).toBe(result.expected);
});

test('a resumed custom-FEN coach game reviews and saves a real repetition draw correctly', async ({page}) => {
  const game = new Chess(root);cycle.forEach(san => game.move(san));
  await page.addInitScript(pgn => {
    if (!localStorage.getItem('naqlah:game:v1')) localStorage.setItem('naqlah:game:v1', JSON.stringify({
      pgn, color: 'b', level: 20, mode: 'coach', reviews: [],
    }));
  }, game.pgn());
  await page.goto('/#play/game');await expect(page.getByText('المحرك جاهز', {exact: true})).toBeVisible();
  await page.locator('[data-square=f6]').click();await page.locator('[data-square=g8]').click();
  await expect(page.locator('.game-status')).toContainText('تعادل');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!).reviews.length)).toBe(1);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('naqlah:progress:v1')!));
  expect(saved.reviews[0].actual.score).toEqual({kind: 'cp', value: 0});
  expect(saved.reviews[0].loss).toBe(0);
  expect(saved.matches[0].result).toBe('1/2-1/2');
  await page.reload();await expect(page.locator('.game-status')).toContainText('تعادل');
});
