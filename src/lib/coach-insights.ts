import { diagnosticMotif } from './tactical-patterns';
import { Chess } from 'chess.js';
import { playUci } from './analysis';
import {replayEvidence} from './line-evidence';
import { recognizeOpening } from './openings';
import { addReview } from './progress';
import type { EngineLine, GameEvidence, Progress, Review } from './types';

export function validGameEvidence(value: GameEvidence): boolean {
  if (!value || typeof value.id !== 'string' || !value.id.length || value.id.length > 150 || !['w','b'].includes(value.color) || !['play','import'].includes(value.source) || !Number.isFinite(value.at) || value.at < 0 || !Array.isArray(value.sans) || value.sans.length > 20) return false;
  try { const game = new Chess(); for (const san of value.sans) { if (typeof san !== 'string' || san.length > 12 || game.move(san).san !== san) return false; } return true; } catch { return false; }
}

/** Headers and the PGN's claimed date are deliberately not evidence of a new game. */
export function gameSignature(game: Chess): string {
  const moves = game.history({ verbose: true });
  return (moves[0]?.before ?? game.fen()) + '|' + moves.map(m => m.from + m.to + (m.promotion ?? '')).join(' ');
}

export function openingEvidence(game: Chess, id: string, color: 'w'|'b', source: GameEvidence['source'], at = Date.now()): GameEvidence | undefined {
  const history = game.history({ verbose: true });
  if ((history[0]?.before ?? game.fen()) !== new Chess().fen()) return;
  return { id, color, source, at, sans: history.slice(0,20).map(m => m.san) };
}

export function saveGameReviews(progress: Progress, reviews: Review[], evidence?: GameEvidence): Progress {
  let next = reviews.reduce(addReview, progress);
  if (!evidence || !validGameEvidence(evidence)) return next;
  const old = next.games.find(g => g.id === evidence.id && g.color === evidence.color);
  // A live undo can change the opening. Keep the date, but use the current branch.
  const updated = old ? { ...old, sans: evidence.sans } : evidence;
  next = { ...next, games: [...next.games.filter(g => g !== old), updated].slice(-100) };
  return next;
}

export function personalOpenings(progress: Progress) {
  const groups = new Map<string, { opening: NonNullable<ReturnType<typeof recognizeOpening>>; color: 'w'|'b'; games: number; imports: number; analyzed: number; mistakes: Review[] }>();
  for (const game of progress.games) {
    const opening = recognizeOpening(game.sans, game.color);
    if (!opening) continue;
    const key = opening.id + ':' + game.color;
    const group = groups.get(key) ?? { opening, color: game.color, games: 0, imports: 0, analyzed: 0, mistakes: [] };
    group.games++; group.imports += Number(game.source === 'import');
    const positions = new Set<string>();
    const replay = new Chess();
    const prefix = game.sans.map(san => { const before = replay.fen(); replay.move(san); return before; });
    const early = progress.reviews.filter(r => r.gameId === game.id && r.color === game.color && r.ply <= game.sans.length && r.stable && prefix[r.ply - 1] === r.fen && game.sans[r.ply - 1] === r.san).filter(r => {
      const key = r.fen.split(' ').slice(0,4).join(' '); if (positions.has(key)) return false; positions.add(key); return true;
    });
    group.analyzed += early.length;
    group.mistakes.push(...early.filter(r => r.loss >= 60));
    groups.set(key, group);
  }
  return [...groups.values()].sort((a,b) => b.games - a.games || b.mistakes.length - a.mistakes.length).map(g => ({ ...g, mistakes: g.mistakes.sort((a,b) => b.loss - a.loss) }));
}

export function weeklyCoachReport(progress: Progress, now = Date.now()) {
  const start = new Date(now); start.setHours(0,0,0,0); start.setDate(start.getDate() - 6);
  const previous = new Date(start); previous.setDate(previous.getDate() - 7);
  const seen = new Set<string>();
  const eligible = progress.reviews.filter(r => r.source === undefined && r.createdAt <= now).sort((a,b) => a.createdAt - b.createdAt).filter(r => {
    const key = [r.gameId ?? 'legacy', r.fen.split(' ').slice(0,4).join(' '), r.played].join('|');
    if (seen.has(key)) return false; seen.add(key); return true;
  });
  function window(from: number, to: number) {
    const all = eligible.filter(r => r.createdAt >= from && r.createdAt < to);
    const reviews = all.filter(r => r.stable);
    const mistakes = reviews.filter(r => r.loss >= 60);
    return { total: reviews.length, excluded: all.length - reviews.length, mistakes: mistakes.length, rate: reviews.length ? Math.round(100 * mistakes.length / reviews.length) : null, reviews, evidence: mistakes.sort((a,b) => b.loss - a.loss).slice(0,2) };
  }
  const current = window(start.getTime(), now + 1), past = window(previous.getTime(), start.getTime());
  const motifs = new Map<string, { title: string; count: number; review: Review }>();
  for (const r of current.reviews.filter(r => r.loss >= 60 && diagnosticMotif(r.motif))) { const old = motifs.get(r.motif.kind); motifs.set(r.motif.kind, { title: r.motif.title, count: (old?.count ?? 0) + 1, review: old && old.review.loss > r.loss ? old.review : r }); }
  const focus = [...motifs.values()].sort((a,b) => b.count - a.count)[0] ?? null;
  return { start: start.getTime(), previous: previous.getTime(), now, current, past, comparable: current.total >= 10 && past.total >= 10, focus };
}

const pieces: Record<string,string> = { p:'البيدق', n:'الحصان', b:'الفيل', r:'الرخ', q:'الوزير', k:'الملك' };
export function simpleCoachSteps(fen: string, line: EngineLine) {
  const game = new Chess(fen), side = game.turn();
  const steps: { fen: string; move?: string; san: string; text: string }[] = [{ fen, san: 'البداية', text: game.isCheck() ? 'الملك في كش. أول مهمة هي الخروج من الكش بنقلة قانونية.' : 'نبدأ من الموقف الأصلي. هنشوف نقلة واحدة في كل خطوة، ورد الطرف التاني بعدها.' }];
  const evidence=replayEvidence(fen,line);
  if(!evidence){steps[0].text='الخط المحفوظ مش متحقق بالكامل. أعد التحليل بدل استنتاج نتيجة من جزء ناقص.';return steps;}
  for (const entry of evidence.moves.slice(0,8)) {
    const raw=entry.from+entry.to+(entry.promotion??'');
    try {
      const move = playUci(game, raw);
      const actor = move.color === side ? 'أنت' : 'الخصم';
      const action = move.captured ? `أخذ ${pieces[move.captured]} على ${move.to}` : `حرّك ${pieces[move.piece]} من ${move.from} إلى ${move.to}`;
      const status = game.isCheckmate() ? 'كش مات: الملك في كش ومفيش رد قانوني.' : game.isDraw() ? 'الموقف انتهى بتعادل قانوني.' : game.isCheck() ? 'النقلة عملت كش؛ الطرف التاني لازم يحمي ملكه.' : 'راجع المربعات اللي اتغيرت قبل الخطوة الجاية.';
      steps.push({ fen: game.fen(), move: raw, san: move.san, text: `${actor}: ${action}.${move.promotion ? ` البيدق اترقّى إلى ${pieces[move.promotion]}.` : ''} ${status}` });
    } catch { break; }
  }
  return steps;
}
