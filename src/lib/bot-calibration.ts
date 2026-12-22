/** Increment whenever budgets, sampling, personalities, opening policy, or search history change. */
export const BOT_POLICY_VERSION = '2026-12-history-2';
export type CalibrationPair = {rank: number; pair: string; white: number; black: number};
export type CalibrationAnchor = {rank: number; pairs: number; score: number; elo: number; low: number; high: number};
export type BotCalibration = {version: 1; policy: string; referenceElo: number; scale: 'stockfish-uci'; qualified: boolean; anchors: CalibrationAnchor[]};

const logitElo = (p: number, reference: number) => reference + 400 * Math.log10(p / (1 - p));
/** A paired game is the sampling unit: each opening is played with both colors.
 * Wilson bounds are approximate; the reference engine's UCI Elo is not a human rating certification. */
export function calibrationAnchor(rank: number, pairs: CalibrationPair[], referenceElo: number): CalibrationAnchor {
  const seen = new Set<string>();
  const scores = pairs.filter(p => p.rank === rank).map(p => {
    if (seen.has(p.pair) || !p.pair || ![p.white, p.black].every(s => [0, 0.5, 1].includes(s))) throw new Error('Invalid or duplicate calibration pair');
    seen.add(p.pair); return (p.white + p.black) / 2;
  });
  if (!scores.length || !Number.isInteger(rank) || rank < 1 || rank > 65 || !Number.isFinite(referenceElo) || referenceElo < 1320 || referenceElo > 3190) throw new Error('Missing calibration evidence');
  const n = scores.length, score = scores.reduce((a,b) => a+b,0) / n, z = 1.96;
  const center = (score + z*z/(2*n))/(1+z*z/n);
  const radius = z*Math.sqrt(score*(1-score)/n+z*z/(4*n*n))/(1+z*z/n);
  const estimate = (score*n+0.5)/(n+1);
  return {rank, pairs: n, score, elo: logitElo(estimate, referenceElo),
    low: logitElo(Math.max(0.000001,center-radius),referenceElo), high: logitElo(Math.min(0.999999,center+radius),referenceElo)};
}
export function validCalibration(value: BotCalibration): boolean {
  return value?.version === 1 && value.qualified === true && value.policy === BOT_POLICY_VERSION && value.scale === 'stockfish-uci'
    && Number.isFinite(value.referenceElo) && value.referenceElo >= 1320 && value.referenceElo <= 3190
    && Array.isArray(value.anchors) && value.anchors.length >= 2 && value.anchors[0].rank === 1 && value.anchors.at(-1)?.rank === 65
    && value.anchors.every((a,i,list) => Number.isInteger(a.rank) && a.rank >= 1 && a.rank <= 65 && (!i || a.rank > list[i-1].rank)
      && Number.isInteger(a.pairs) && a.pairs >= 20 && [a.score,a.elo,a.low,a.high].every(Number.isFinite)
      && a.score >= 0 && a.score <= 1 && a.low <= a.elo && a.elo <= a.high);
}
/** Weighted isotonic regression prevents noisy anchor measurements from reversing rank order. */
export function calibratedBotElo(rank: number, data: BotCalibration): number | null {
  if (!validCalibration(data)) return null;
  const blocks: {from: number; to: number; weight: number; mean: number}[] = [];
  data.anchors.forEach((a,index) => {
    blocks.push({from:index,to:index,weight:a.pairs,mean:a.elo});
    while (blocks.length > 1 && blocks.at(-2)!.mean > blocks.at(-1)!.mean) {
      const b = blocks.pop()!, a = blocks.pop()!, weight = a.weight+b.weight;
      blocks.push({from:a.from,to:b.to,weight,mean:(a.mean*a.weight+b.mean*b.weight)/weight});
    }
  });
  const fitted = data.anchors.map(a=>a.elo);
  for (const b of blocks) for (let i=b.from;i<=b.to;i++) fitted[i]=b.mean;
  const bounded = Number.isFinite(rank) ? Math.max(1,Math.min(65,rank)) : 12;
  const right = data.anchors.findIndex(a=>a.rank>=bounded);
  if (right <= 0) return fitted[0];
  const left = right-1, fraction = (bounded-data.anchors[left].rank)/(data.anchors[right].rank-data.anchors[left].rank);
  return fitted[left]+fraction*(fitted[right]-fitted[left]);
}
