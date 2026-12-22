import { afterEach, describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import { engineHistory, enginePositionCommand } from '../src/lib/engine-position';
import { StockfishEngine } from '../src/lib/engine';
import { reviewMove } from '../src/lib/analysis';
import { botMove, bots } from '../src/lib/bots';

const cycle = ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1'];
function repetitionPosition() {const game = new Chess();cycle.forEach(san => game.move(san));return game;}

describe('engine position history', () => {
  it('replays the history needed to distinguish a third repetition from the same FEN alone', () => {
    const game = repetitionPosition(), history = engineHistory(game);
    expect(enginePositionCommand(game.fen(), history)).toBe('position fen ' + new Chess().fen() + ' moves g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1');
    const clone = new Chess(game.fen());game.move('Ng8');clone.move('Ng8');
    expect(game.fen()).toBe(clone.fen());expect(game.isThreefoldRepetition()).toBe(true);expect(clone.isThreefoldRepetition()).toBe(false);
  });
  it('preserves custom roots, black-to-move starts, promotion and imported prefixes', () => {
    const game = new Chess('7k/8/8/8/8/8/p7/6K1 b - - 0 17');game.move('a1=Q+');game.move('Kf2');
    const imported = new Chess();imported.loadPgn(game.pgn());
    expect(engineHistory(imported).initialFen).toBe('7k/8/8/8/8/8/p7/6K1 b - - 0 17');
    expect(enginePositionCommand(imported.fen(), engineHistory(imported))).toContain(' moves a2a1q g1f2');
    const before = imported.history({verbose: true})[1].before;
    expect(enginePositionCommand(before, engineHistory(imported, 1))).toContain(' moves a2a1q');
    expect(engineHistory(imported, 0).moves).toEqual([]);
    expect(() => engineHistory(imported, 3)).toThrow();
  });
  it('retains castling, en passant and clocks when replaying a saved game', () => {
    for (const sans of [
      ['e4', 'a6', 'e5', 'd5', 'exd6'],
      ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'O-O'],
    ]) {
      const game = new Chess();sans.forEach(san => game.move(san));
      expect(engineHistory(game).moves.at(-1)).toBe(sans.length === 5 ? 'e5d6' : 'e1g1');
      expect(() => enginePositionCommand(game.fen(), engineHistory(game))).not.toThrow();
    }
  });
  it('refuses a mismatched or illegal history and still permits independent FEN analysis', () => {
    const game = repetitionPosition();
    expect(enginePositionCommand(game.fen())).toBe('position fen ' + game.fen());
    expect(() => enginePositionCommand(game.fen(), engineHistory(new Chess()))).toThrow('لا يطابق');
    expect(() => enginePositionCommand(game.fen(), {initialFen: new Chess().fen(), moves: ['e2e5']})).toThrow();
    expect(() => enginePositionCommand(game.fen(), {initialFen: new Chess().fen(), moves: ['e2e4\ngo infinite']})).toThrow();
  });
  it('uses the same original history for normal and forced-move review searches', async () => {
    const game = repetitionPosition(), history = engineHistory(game);
    const search = vi.fn(async (_fen, options) => {
      const move = options.move ?? 'f6g8';return {move, pv: [move], score: {kind: 'cp' as const, value: options.move ? -200 : 0}, depth: 18, nodes: options.nodes};
    });
    await reviewMove({search} as unknown as StockfishEngine, game.fen(), 'e7e5', 8, undefined, history);
    expect(search).toHaveBeenCalledTimes(4);
    for (const [fen, options] of search.mock.calls) expect(enginePositionCommand(fen, options.history)).toBe(enginePositionCommand(game.fen(), history));
  });
  it('passes the same history to both bot candidate and exploratory searches', async () => {
    const game = repetitionPosition(), line = {move: 'f6g8', pv: ['f6g8'], score: {kind: 'cp' as const, value: 0}, depth: 18, nodes: 160000};
    const searchMany = vi.fn().mockResolvedValue([line]), search = vi.fn(async (_fen, options) => ({...line, move: options.move, pv: [options.move]}));
    await botMove({searchMany, search} as unknown as StockfishEngine, game, bots[0], 1, new AbortController().signal, () => 0);
    expect(searchMany.mock.calls[0][1].history).toEqual(engineHistory(game));
    expect(search.mock.calls[0][1].history).toEqual(engineHistory(game));
  });
});

class FakeWorker {
  static instances: FakeWorker[] = [];
  commands: string[] = [];
  listeners = new Set<(event: {data: string}) => void>();
  game = new Chess();
  constructor() {FakeWorker.instances.push(this);}
  addEventListener(type: string, callback: (event: {data: string}) => void) {if (type === 'message') this.listeners.add(callback);}
  removeEventListener(type: string, callback: (event: {data: string}) => void) {if (type === 'message') this.listeners.delete(callback);}
  terminate() {}
  emit(data: string) {queueMicrotask(() => this.listeners.forEach(callback => callback({data})));}
  postMessage(command: string) {
    this.commands.push(command);
    if (command === 'uci') this.emit('uciok');
    if (command === 'isready') this.emit('readyok');
    if (command.startsWith('position fen ')) {
      const [fen,moves]=command.slice('position fen '.length).split(' moves ');this.game=new Chess(fen);
      for(const move of moves?.split(' ')??[])this.game.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]});
    }
    if (command.startsWith('go ')) {
      const legal=this.game.moves({verbose:true})[0],move=legal.from+legal.to+(legal.promotion??'');
      this.emit('info depth 18 score cp 0 nodes 160000 pv '+move);this.emit('bestmove '+move);
    }
  }
}
describe('queued worker protocol', () => {
  afterEach(() => {vi.unstubAllGlobals();FakeWorker.instances = [];});
  it('snapshots queued history before the caller can change it and sends the full UCI position', async () => {
    vi.stubGlobal('Worker', FakeWorker);vi.stubGlobal('localStorage', {getItem: () => null});
    const game = repetitionPosition(), history = engineHistory(game), expected = enginePositionCommand(game.fen(), history);
    const pending = new StockfishEngine().search(game.fen(), {history});history.moves.push('e7e5');
    await pending;
    expect(FakeWorker.instances[0].commands).toContain(expected);
  });
  it('rejects a mismatched history before starting a worker', async () => {
    vi.stubGlobal('Worker', FakeWorker);vi.stubGlobal('localStorage', {getItem: () => null});
    await expect(new StockfishEngine().search(new Chess().fen(), {history: engineHistory(repetitionPosition())})).rejects.toThrow('لا يطابق');
    expect(FakeWorker.instances).toHaveLength(0);
  });
  it('rejects illegal forced moves, invalid budgets and cancelled jobs before booting',async()=>{
    vi.stubGlobal('Worker',FakeWorker);vi.stubGlobal('localStorage',{getItem:()=>null});
    const engine=new StockfishEngine(),ctrl=new AbortController();ctrl.abort();
    await expect(engine.search(new Chess().fen(),{move:'e2e5'})).rejects.toThrow('غير قانونية');
    for(const nodes of [NaN,Infinity,0,-1,1.2])await expect(engine.search(new Chess().fen(),{nodes})).rejects.toThrow('إعدادات');
    await expect(engine.search(new Chess().fen(),{signal:ctrl.signal})).rejects.toMatchObject({name:'AbortError'});
    expect(FakeWorker.instances).toHaveLength(0);
    await expect(engine.search(new Chess().fen())).resolves.toMatchObject({depth:18});
  });
  it('verifies a newly announced bound-only best move without copying an older root score',async()=>{
    class BoundWorker extends FakeWorker {
      postMessage(command:string){
        if(!command.startsWith('go ')){super.postMessage(command);return;}
        this.commands.push(command);
        if(command.includes('searchmoves d2d4')){
          this.emit('info depth 18 score cp 44 nodes 160100 pv d2d4 d7d5');this.emit('bestmove d2d4');
        }else{
          this.emit('info depth 16 score cp 100 nodes 200000 pv e2e4');
          this.emit('info depth 17 score cp 110 lowerbound nodes 240000 pv d2d4 d7d5');this.emit('bestmove d2d4');
        }
      }
    }
    vi.stubGlobal('Worker',BoundWorker);vi.stubGlobal('localStorage',{getItem:()=>null});
    const result=await new StockfishEngine().search(new Chess().fen(),{nodes:240000});
    expect(result).toMatchObject({move:'d2d4',pv:['d2d4','d7d5'],score:{kind:'cp',value:44},depth:18});
    expect(FakeWorker.instances[0].commands.filter(c=>c.startsWith('go '))).toEqual(['go nodes 240000 movetime 8000','go nodes 160000 movetime 8000 searchmoves d2d4']);
  });
  it('snapshots numeric search options as well as the move history',async()=>{
    vi.stubGlobal('Worker',FakeWorker);vi.stubGlobal('localStorage',{getItem:()=>null});
    const options={nodes:100000},pending=new StockfishEngine().search(new Chess().fen(),options);options.nodes=NaN;
    await pending;expect(FakeWorker.instances[0].commands).toContain('go nodes 100000 movetime 8000');
  });
});
