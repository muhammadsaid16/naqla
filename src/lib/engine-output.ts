import type { EngineLine } from './types';

const UCI_MOVE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

export class UnreportedBestMoveError extends Error {
  constructor() {super('المحرك لم يرجع تقييمًا مطابقًا للنقلة المختارة. أعد التحليل.');}
}

/** One bounded verification of a new root reported only with a bound score. */
export function verificationBudget(options:{nodes?:number;movetime?:number}) {
  return {nodes:Math.min(options.nodes??240000,160000),movetime:Math.max(100,Math.min(options.movetime??8000,8000))};
}

export function parseInfo(line: string): EngineLine | null {
  if (!line.startsWith('info ') || /\b(upperbound|lowerbound)\b/.test(line)) return null;
  const score = line.match(/\bscore (cp|mate) (-?\d+)\b/);
  const pv = line.match(/\bpv (.+)$/)?.[1].trim().split(/\s+/);
  const depth = Number(line.match(/\bdepth (\d+)\b/)?.[1] ?? 0);
  const nodes = Number(line.match(/\bnodes (\d+)\b/)?.[1] ?? 0);
  if (!score || !pv?.length || pv.length > 256 || !pv.every(move => UCI_MOVE.test(move)) ||
    ![Number(score[2]), depth, nodes].every(Number.isSafeInteger)) return null;
  return { move: pv[0], pv, score: {kind: score[1] as 'cp' | 'mate', value: Number(score[2])}, depth, nodes };
}

/** Keep complete MultiPV iterations. A stopped iteration must not mix depths,
 * or attach a discarded root's score to Stockfish's announced best move. */
export class EngineOutput {
  private iterations = new Map<number, Map<number, EngineLine>>();
  private matching = new Map<string, EngineLine>();
  private candidates = new Map<number, EngineLine>();

  add(message: string, count: number) {
    const line = parseInfo(message);
    if (!line) return;
    const rank = Number(message.match(/\bmultipv (\d+)\b/)?.[1] ?? 1);
    if (!Number.isInteger(rank) || rank < 1 || rank > count) return;
    this.candidates.set(rank,line);
    const iteration = this.iterations.get(line.depth) ?? new Map<number, EngineLine>();
    iteration.set(rank, line);
    this.iterations.set(line.depth, iteration);
    this.matching.set(line.move, line);
    // Bound memory even for unusually deep searches.
    if (this.iterations.size > 8) this.iterations.delete(Math.min(...this.iterations.keys()));
  }

  finish(best: string, count: number, weakened = false, candidatePool = false): EngineLine[] {
    if (!UCI_MOVE.test(best)) throw new Error('لم يُرجع المحرك نقلة صالحة لهذا الموقف.');
    // Calibrated teaching bots intentionally sample the latest evaluated pool.
    // Those approximate, potentially mixed-depth candidates are never used as
    // a coherent comparison for learner grading or critical-position detection.
    if(candidatePool&&count>1&&this.candidates.size)return [...this.candidates].sort(([a],[b])=>a-b).map(([,line])=>line);
    for (const [, iteration] of [...this.iterations].sort(([a], [b]) => b - a)) {
      const lines = Array.from({length: count}, (_, i) => iteration.get(i + 1));
      if (lines.every((line): line is EngineLine => !!line) && lines[0]!.move === best &&
        new Set(lines.map(line => line!.move)).size === count) return lines as EngineLine[];
    }
    const matching = this.matching.get(best);
    if (matching) return [matching];
    // Skill Level can deliberately choose an unreported weaker root. It is a
    // legal playing choice, but is not evidence for grading or coaching.
    if (weakened) return [{move: best, pv: [best], score: {kind: 'cp', value: 0}, depth: 0, nodes: 0}];
    throw new UnreportedBestMoveError();
  }
}
