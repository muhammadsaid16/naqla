import type { EngineLine } from './types';
import { enginePositionCommand, type SearchHistory } from './engine-position';
import { cachedFullEngine, enginePreference, saveEnginePreference, type EngineEdition } from './engine-pack';
import { EngineOutput, UnreportedBestMoveError, verificationBudget } from './engine-output';
import { Chess } from 'chess.js';
export { parseInfo } from './engine-output';

export type EngineSearchOptions = {nodes?: number; movetime?: number; move?: string; skill?: number; count?: number; signal?: AbortSignal; history?: SearchHistory; candidatePool?: boolean};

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

  search(fen: string, options: Omit<EngineSearchOptions,'count'|'candidatePool'> = {}): Promise<EngineLine> {
    return this.searchMany(fen, { ...options, count: 1 }).then(lines => lines[0]);
  }

  searchMany(fen: string, options: EngineSearchOptions = {}): Promise<EngineLine[]> {
    if (options.signal?.aborted) return Promise.reject(new DOMException('Cancelled', 'AbortError'));
    // Snapshot the complete job before it waits behind another search.
    options = { ...options, history: options.history ? {initialFen: options.history.initialFen, moves: [...options.history.moves]} : undefined };
    const job = this.queue.catch(() => {}).then(async () => {
      options.signal?.throwIfAborted();
      const position = enginePositionCommand(fen, options.history);
      const game = new Chess(fen), legal = game.moves({verbose: true}).map(m => m.from + m.to + (m.promotion ?? ''));
      if (!legal.length) throw new Error('الموقف انتهى؛ مفيش نقلات قانونية للتحليل.');
      if (options.move !== undefined && !legal.includes(options.move)) throw new Error('النقلة المطلوب تحليلها غير قانونية.');
      for (const [key, value] of Object.entries({nodes: options.nodes, movetime: options.movetime, count: options.count, skill: options.skill})) {
        if (value !== undefined && (!Number.isSafeInteger(value) || value < (key === 'skill' ? 0 : 1))) throw new Error('إعدادات البحث غير صالحة.');
      }
      const count = options.move ? 1 : Math.min(8, legal.length, options.count ?? 1);
      const skill = Math.min(20, options.skill ?? 20);
      await this.init();
      if (options.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      const worker = this.worker!;
      return new Promise<EngineLine[]>((resolve, reject) => {
        let output = new EngineOutput(), outputCount = count, verificationMove: string | undefined;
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
          output.add(line, outputCount);
          if (line.startsWith('bestmove ')) {
            if (options.signal?.aborted) {cleanup();reject(new DOMException('Cancelled', 'AbortError'));}
            else {
              try {
                const best=line.split(' ')[1];
                if (!legal.includes(best) || ((verificationMove??options.move) && best!==(verificationMove??options.move))) throw new Error('المحرك لم يرجع النقلة القانونية المطلوبة.');
                const lines=output.finish(best, outputCount, skill < 20, options.candidatePool);
                cleanup();resolve(lines);
              }
              catch (error) {
                if(error instanceof UnreportedBestMoveError&&!verificationMove&&!options.move){
                  // A node/time stop can expose a new root only as lowerbound.
                  // Verify that exact move rather than relabelling an old score.
                  verificationMove=line.split(' ')[1];output=new EngineOutput();outputCount=1;
                  const budget=verificationBudget(options);
                  worker.postMessage('setoption name MultiPV value 1');
                  worker.postMessage(position);
                  worker.postMessage(`go nodes ${budget.nodes} movetime ${budget.movetime} searchmoves ${verificationMove}`);
                }else{cleanup();reject(error);}
              }
            }
          }
        };
        worker.addEventListener('message', onMessage);
        worker.addEventListener('error', onError);
        options.signal?.addEventListener('abort', onAbort, { once: true });
        worker.postMessage('setoption name Skill Level value ' + skill);
        worker.postMessage('setoption name MultiPV value ' + count);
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
