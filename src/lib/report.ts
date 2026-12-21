import { diagnosticMotif } from './tactical-patterns';
import { Chess } from 'chess.js';
import type { Review, Skill } from './types';

export function parsePgn(raw: string): Chess {
  if (raw.length > 256000) throw new Error('اختار مباراة واحدة أصغر من ٢٥٦ كيلوبايت.');
  const game = new Chess();
  try { game.loadPgn(raw); } catch { throw new Error('تعذّر قراءة PGN. تأكد إنه مباراة واحدة ونقلاته قانونية.'); }
  const length = game.history().length;
  if (!length) throw new Error('الملف مفيهوش نقلات للتحليل.');
  if (length > 400) throw new Error('الحد الحالي ٤٠٠ نصف نقلة للمباراة الواحدة.');
  return game;
}
export function summarizeGame(reviews: Review[]) {
  const reliable = reviews.filter(r => r.stable);
  const ordered = [...reliable].filter(r => r.loss >= 60).sort((a,b) => b.loss - a.loss);
  const weakness: Partial<Record<Skill, number>> = {};
  for (const r of ordered.filter(r => diagnosticMotif(r.motif))) weakness[r.motif.skill] = (weakness[r.motif.skill] ?? 0) + Math.min(r.loss, 1000);
  const skill = (Object.keys(weakness) as Skill[]).sort((a,b) => weakness[b]! - weakness[a]!)[0];
  return { total: reviews.length, serious: reliable.filter(r => r.loss >= 130).length, good: reliable.filter(r => r.loss < 60).length, moments: ordered.slice(0,3), skill };
}
