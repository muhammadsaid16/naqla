import type { EngineLine } from './types';

export function parseInfo(line: string): EngineLine | null {
  if (!line.startsWith('info ') || /\b(upperbound|lowerbound)\b/.test(line)) return null;
  const score = line.match(/\bscore (cp|mate) (-?\d+)/);
  const pv = line.match(/\bpv (.+)$/)?.[1].trim().split(/\s+/);
  if (!score || !pv?.length || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(pv[0])) return null;
  return {
    move: pv[0], pv,
    score: { kind: score[1] as 'cp' | 'mate', value: Number(score[2]) },
    depth: Number(line.match(/\bdepth (\d+)/)?.[1] ?? 0),
    nodes: Number(line.match(/\bnodes (\d+)/)?.[1] ?? 0),
  };
}

export class StockfishEngine {
  private worker: Worker | null = null;
  private boot: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  init(): Promise<void> {
    if (this.boot) return this.boot;
    this.boot = new Promise((resolve, reject) => {
      try {
        const worker = new Worker('/engine/stockfish-19-lite-single.js');
        this.worker = worker;
        const timer = setTimeout(() => fail(new Error('تعذّر تحميل محرك الشطرنج. أعد المحاولة.')), 30000);
        const cleanup = () => { clearTimeout(timer); worker.removeEventListener('message', onMessage); worker.removeEventListener('error', onError); };
        const fail = (error: Error) => { cleanup(); worker.terminate(); this.worker = null; this.boot = null; reject(error); };
        const onError = () => fail(new Error('المتصفح لم يتمكّن من تشغيل Stockfish. جرّب متصفحًا حديثًا.'));
        const onMessage = (event: MessageEvent) => {
          const line = String(event.data);
          if (line === 'uciok') {
            worker.postMessage('setoption name Hash value 32');
            worker.postMessage('setoption name Threads value 1');
            worker.postMessage('isready');
          }
          if (line === 'readyok') { cleanup(); resolve(); }
        };
        worker.addEventListener('message', onMessage);
        worker.addEventListener('error', onError);
        worker.postMessage('uci');
      } catch { this.boot = null; reject(new Error('تشغيل المحرك غير متاح في هذا المتصفح.')); }
    });
    return this.boot;
  }

  search(fen: string, options: { nodes?: number; move?: string; skill?: number; signal?: AbortSignal } = {}): Promise<EngineLine> {
    return this.searchMany(fen, { ...options, count: 1 }).then(lines => lines[0]);
  }

  searchMany(fen: string, options: { nodes?: number; move?: string; skill?: number; count?: number; signal?: AbortSignal } = {}): Promise<EngineLine[]> {
    const job = this.queue.catch(() => {}).then(async () => {
      await this.init();
      if (options.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      const worker = this.worker!;
      return new Promise<EngineLine[]>((resolve, reject) => {
        let latest: EngineLine | null = null;
        const variations = new Map<number, EngineLine>();
        const cleanup = () => {
          clearTimeout(timer);
          worker.removeEventListener('message', onMessage);
          worker.removeEventListener('error', onError);
          options.signal?.removeEventListener('abort', onAbort);
        };
        const onAbort = () => worker.postMessage('stop');
        const onError = () => { cleanup(); this.worker = null; this.boot = null; worker.terminate(); reject(new Error('توقف المحرك. أعد تحميل الصفحة للمحاولة مرة أخرى.')); };
        const timer = setTimeout(onError, 30000);
        const onMessage = (event: MessageEvent) => {
          const line = String(event.data);
          const parsed = parseInfo(line);
          if (parsed) { const rank = Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1); variations.set(rank, parsed); if (rank === 1) latest = parsed; }
          if (line.startsWith('bestmove ')) {
            cleanup();
            if (options.signal?.aborted) reject(new DOMException('Cancelled', 'AbortError'));
            else if (latest) { const best = line.split(' ')[1]; const lines = [...variations.entries()].sort((a,b)=>a[0]-b[0]).map(([,v])=>v); if ((options.count ?? 1) === 1) lines[0] = { ...latest, move: best }; resolve(lines); }
            else reject(new Error('لم يُرجع المحرك تحليلًا صالحًا لهذا الموقف.'));
          }
        };
        worker.addEventListener('message', onMessage);
        worker.addEventListener('error', onError);
        options.signal?.addEventListener('abort', onAbort, { once: true });
        worker.postMessage('setoption name Skill Level value ' + (options.skill ?? 20));
        worker.postMessage('setoption name MultiPV value ' + Math.max(1, Math.min(8, options.count ?? 1)));
        worker.postMessage('setoption name Clear Hash');
        worker.postMessage('position fen ' + fen);
        worker.postMessage('go nodes ' + (options.nodes ?? 60000) + (options.move ? ' searchmoves ' + options.move : ''));
      });
    });
    this.queue = job;
    return job;
  }
}

export const engine = new StockfishEngine();
