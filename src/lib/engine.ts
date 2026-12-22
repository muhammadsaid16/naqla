import type { EngineLine } from './types';
import { enginePositionCommand, type SearchHistory } from './engine-position';
import { cachedFullEngine, enginePreference, saveEnginePreference, type EngineEdition } from './engine-pack';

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

  edition: EngineEdition = 'lite';

  select(edition:EngineEdition):Promise<void>{
    const job=this.queue.catch(()=>{}).then(async()=>{
      saveEnginePreference(edition);this.worker?.terminate();this.worker=null;this.boot=null;
      await this.init();
      if(this.edition!==edition)throw new Error('نزّل المحرك الكامل الأول، أو اختار المحرك الخفيف.');
    });
    this.queue=job;return job;
  }

  init(): Promise<void> {
    if (this.boot) return this.boot;
    this.boot = (async()=>{
      const full=enginePreference()==='full'?await cachedFullEngine().catch(()=>null):null;
      this.edition=full?'full':'lite';
      const wasmUrl=full?URL.createObjectURL(full):null;
      // A cached script Response replaces a Worker's URL and drops its fragment.
      // Keep the WASM blob URL on a tiny wrapper; importScripts cannot change it.
      const scriptUrl=wasmUrl?URL.createObjectURL(new Blob([
        'importScripts('+JSON.stringify(new URL('/engine/stockfish-19-single.js',location.origin).href)+');',
      ],{type:'text/javascript'})):null;
      return new Promise<void>((resolve, reject) => {
      try {
        const worker = new Worker(scriptUrl?scriptUrl+'#'+encodeURIComponent(wasmUrl!):'/engine/stockfish-19-lite-single.js');
        this.worker = worker;
        const timer = setTimeout(() => fail(new Error('تعذّر تحميل محرك الشطرنج. أعد المحاولة.')), 60000);
        const cleanup = () => { if(wasmUrl)URL.revokeObjectURL(wasmUrl);if(scriptUrl)URL.revokeObjectURL(scriptUrl); clearTimeout(timer); worker.removeEventListener('message', onMessage); worker.removeEventListener('error', onError); };
        const fail = (error: Error) => { cleanup(); worker.terminate(); this.worker = null; this.boot = null; reject(error); };
        const onError = (event:ErrorEvent) => {event.preventDefault();fail(new Error('المتصفح لم يتمكّن من تشغيل Stockfish. جرّب متصفحًا حديثًا.'));};
        const onMessage = (event: MessageEvent) => {
          const line = String(event.data);
          if (line === 'uciok') {
            worker.postMessage('setoption name Hash value 32');
            worker.postMessage('setoption name UCI_LimitStrength value false');
            worker.postMessage('isready');
          }
          if (line === 'readyok') { cleanup(); resolve(); }
        };
        worker.addEventListener('message', onMessage);
        worker.addEventListener('error', onError);
        worker.postMessage('uci');
      } catch { if(wasmUrl)URL.revokeObjectURL(wasmUrl);if(scriptUrl)URL.revokeObjectURL(scriptUrl);this.boot = null; reject(new Error('تشغيل المحرك غير متاح في هذا المتصفح.')); }
      });
    })().catch(error=>{
      this.boot=null;
      if(this.edition==='full'){
        this.edition='lite';saveEnginePreference('lite');
        window.dispatchEvent(new CustomEvent('naqlah:notice',{detail:'تعذّر تشغيل المحرك الكامل على الجهاز. رجعنا للمحرك الخفيف؛ التنزيل محفوظ لو حبيت تحاول تاني.'}));
        return this.init();
      }
      throw error;
    });
    return this.boot;
  }

  search(fen: string, options: { nodes?: number; movetime?: number; move?: string; skill?: number; signal?: AbortSignal; history?: SearchHistory } = {}): Promise<EngineLine> {
    return this.searchMany(fen, { ...options, count: 1 }).then(lines => lines[0]);
  }

  searchMany(fen: string, options: { nodes?: number; movetime?: number; move?: string; skill?: number; count?: number; signal?: AbortSignal; history?: SearchHistory } = {}): Promise<EngineLine[]> {
    const history = options.history ? {initialFen: options.history.initialFen, moves: [...options.history.moves]} : undefined;
    const job = this.queue.catch(() => {}).then(async () => {
      const position = enginePositionCommand(fen, history);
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
            else if (latest) { const best = line.split(' ')[1]; const lines = [...variations.entries()].sort((a,b)=>a[0]-b[0]).map(([,v])=>v); if ((options.count ?? 1) === 1) lines[0] = { ...latest, move: best, pv: latest.pv[0]===best?latest.pv:[best] }; resolve(lines); }
            else reject(new Error('لم يُرجع المحرك تحليلًا صالحًا لهذا الموقف.'));
          }
        };
        worker.addEventListener('message', onMessage);
        worker.addEventListener('error', onError);
        options.signal?.addEventListener('abort', onAbort, { once: true });
        worker.postMessage('setoption name Skill Level value ' + (options.skill ?? 20));
        worker.postMessage('setoption name MultiPV value ' + Math.max(1, Math.min(8, options.count ?? 1)));
        // Retain the transposition table between related searches; options still reset per job.
        worker.postMessage(position);
        worker.postMessage('go nodes ' + (options.nodes ?? 240000) + ' movetime ' + Math.max(100,Math.min(20000,options.movetime??8000)) + (options.move ? ' searchmoves ' + options.move : ''));
      });
    });
    this.queue = job;
    return job;
  }
}

export const engine = new StockfishEngine();
