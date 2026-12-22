import { diagnosticMotif } from './tactical-patterns';
import { positionAdvice, movePurpose } from './position-coach';
import { Chess } from 'chess.js';
import { detectMotif, playUci, moveLoss } from './analysis';
import type { StockfishEngine } from './engine';
import { effectiveMastery, weakestSkill, completeDaily } from './learning';
import { allPuzzles, localDate, orderedPuzzles, recordAttempt } from './progress';
import { nextTransfer, puzzleTheme, transferPuzzles, practicalForms } from './transfer';
import { canCountPractice, observedToday, positionKey, previousPracticeHelp } from './practice-evidence';
import { evaluateTrainingMoves } from './training-analysis';
import { engineHistory } from './engine-position';
import { weaknessProfile, puzzlePattern, recordPattern } from './weakness-profile';
import { compareReview } from './move-comparison';
import { generatedPuzzle,validateGeneratedRoot,validateGeneratedLesson } from './puzzle-quality';
export { positionKey } from './practice-evidence';
import type { CoachAttempt, CoachFocus, EngineLine, PatternKind, Progress, Puzzle, Review, Skill } from './types';

export const focusNames: Record<CoachFocus, string> = { checks: 'الكش وأمان الملك', captures: 'الأخذ والقطع المكشوفة', threats: 'تهديد الخصم وردّه' };
function countedToday(progress: Progress, fen: string, now: number) {
  return observedToday(progress, fen, now);
}
export function previousCoachHelp(progress: Progress, fen: string, now = Date.now()) {
  return Math.max(previousPracticeHelp(progress, fen, now) ? 1 : 0, ...Object.values(progress.schedules).filter(s => s.coachPosition === positionKey(fen) && s.coachHelpDay === localDate(now)).map(s => s.coachHintLevel ?? 0));
}
export function saveCoachHelp(progress: Progress, puzzleId: string, level: number, now = Date.now()): Progress {
  const puzzle = allPuzzles(progress).find(p => p.id === puzzleId);
  if (!puzzle || !Number.isInteger(level) || level < 1 || level > 4) return progress;
  const old = progress.schedules[puzzleId] ?? { due: now, interval: 0, ease: 2.3, repetitions: 0, attempts: 0, successes: 0 };
  const previous = previousCoachHelp(progress, puzzle.fen, now);
  if (previous >= level) return progress;
  return { ...progress, schedules: { ...progress.schedules, [puzzleId]: { ...old, coachPosition: positionKey(puzzle.fen), coachHelpDay: localDate(now), coachHintLevel: Math.max(previous, level), position: positionKey(puzzle.fen), helpDay: localDate(now) } } };
}
export function independentCoach(a: CoachAttempt) {
  return a.counted && a.hintLevel === 0 && a.loss <= 30 && (a.replyLoss === null || a.replyLoss <= 30);
}
export function coachProfile(progress: Progress) {
  const attempts = progress.coachAttempts;
  // Distinct, unassisted observations diagnose weaknesses; replays remain in the activity log.
  const seen = new Set<string>();
  const recent = attempts.slice(-20);
  const diagnostic = [...attempts].reverse().filter(a => {
    const key = positionKey(a.fen);
    if (!a.counted || a.hintLevel > 0 || seen.has(key)) return false;
    seen.add(key); return true;
  }).slice(0, 20);
  const patterns=weaknessProfile(progress),patternFocus=patterns.find(p=>p.recurring)??null;
  return {
    patterns,patternFocus,
    skill: patternFocus?.skill??(diagnostic.filter(a => a.replyLoss !== null).length >= 3 && diagnostic.filter(a => a.replyLoss !== null && a.replyLoss > 30).length > diagnostic.filter(a => a.replyLoss !== null).length / 2 ? 'calculation' as Skill : weakestSkill(progress)),
    observations: attempts.length,
    independent: new Set(attempts.filter(independentCoach).map(a => positionKey(a.fen))).size,
    helped: recent.filter(a => a.hintLevel > 0).length,
    predicted: recent.filter(a => a.replyLoss !== null).length,
    missedReply: recent.filter(a => a.replyLoss !== null && a.replyLoss > 30).length,
    recent: recent.length,
    evidence: (['tactics', 'safety', 'calculation', 'endgame'] as Skill[]).map(skill => ({
      skill, estimate: Math.round(effectiveMastery(progress, skill)),
      attempts: progress.skills[skill].successes + progress.skills[skill].failures,
    })),
  };
}
export type CoachTask = { puzzle: Puzzle; kind: 'review' | 'transfer'; sourceFen: string | null; reason: string; repeated: boolean; assistance: number };
function matchesPattern(puzzle:Puzzle,pattern:PatternKind):boolean {
  if(pattern!=='reply')return puzzlePattern(puzzle)===pattern;
  // Reply training needs a live opponent decision, not an immediate mate.
  try{const game=new Chess(puzzle.fen);playUci(game,puzzle.solution);return !game.isGameOver()&&game.moves().length>1;}catch{return false;}
}
export function coachSession(progress: Progress, initialId?: string, now = Date.now()): CoachTask[] {
  const heldout = new Set(Object.values(practicalForms).flat().map(p => positionKey(p.fen)));
  const ordered = orderedPuzzles(progress, now).filter(p => !heldout.has(positionKey(p.fen)));
  const profile = coachProfile(progress);
  const ready = ordered.filter(p => !progress.schedules[p.id] || progress.schedules[p.id].due <= now);
  const pool = ready.length ? ready : ordered;
  const sourceReview = progress.reviews.find(r => `game-${r.id}` === initialId);
  const primary = ordered.find(p => p.id === initialId)
    ?? (sourceReview ? ordered.find(p => p.source === 'game' && positionKey(p.fen) === positionKey(sourceReview.fen)) ?? ordered.find(p => positionKey(p.fen) === positionKey(sourceReview.fen)) : undefined)
    ?? pool.find(p => profile.patternFocus&&matchesPattern(p,profile.patternFocus.pattern))
    ?? pool.find(p => p.source === 'game')
    ?? pool.find(p => p.id.startsWith('rush-') || p.id.startsWith('level-'))
    ?? pool.find(p => p.skill === profile.skill) ?? pool[0];
  const transfer = nextTransfer(progress, primary) ?? transferPuzzles.find(p => p.skill === primary.skill && positionKey(p.fen) !== positionKey(primary.fen));
  const tasks: CoachTask[] = [{ puzzle: primary, kind: 'review', sourceFen: null,
    repeated: countedToday(progress, primary.fen, now), assistance: previousCoachHelp(progress, primary.fen, now),
    reason: profile.patternFocus&&matchesPattern(primary,profile.patternFocus.pattern)?`تركيز على ${profile.patternFocus.label}: عندنا ${profile.patternFocus.total} مواقف مختلفة، منها ${profile.patternFocus.misses} محتاجة مراجعة. هنختبر الفكرة في موقف جديد.`:primary.id.startsWith('level-') ? 'موقف من مكتبة مستويات الألغاز. هنراجع قرارك ونختبر الحساب قبل كشف الحل.' : primary.id.startsWith('rush-') ? 'موقف من أخطاء سباق الألغاز. هنراجعه بهدوء ونختبر الحساب قبل كشف الحل.' : primary.source === 'game' ? 'موقف من خطأ محفوظ في لعبك، عشان نراجع قرارك قبل كشف البديل.' : `اختيار مبني على تقدير المهارة ومحاولاتك${profile.observations < 3 ? '؛ لسه بنجمع أدلة عن مستواك' : ''}.` }];
  if (transfer && positionKey(transfer.fen) !== positionKey(primary.fen)) tasks.push({ puzzle: transfer, kind: 'transfer', sourceFen: primary.fen, repeated: countedToday(progress, transfer.fen, now), assistance: previousCoachHelp(progress, transfer.fen, now), reason: puzzleTheme(primary) === puzzleTheme(transfer) ? 'نفس الفكرة في موقف مختلف. هنقيس قرارك وتوقعك قبل كشف أي حل.' : 'تطبيق مختلف لنفس المهارة؛ النمط التكتيكي ممكن يختلف. هنقيس قرارك وتوقعك قبل كشف الحل.' });
  return tasks;
}
export function gameLesson(reviews: Review[]) {
  const eligible = reviews.filter(r => r.stable && r.loss >= 60 && diagnosticMotif(r.motif)&&generatedPuzzle(r));
  const groups = new Map<Review['motif']['kind'], Review[]>();
  for (const r of eligible) groups.set(r.motif.kind, [...(groups.get(r.motif.kind) ?? []), r]);
  const group = [...groups.values()].sort((a, b) => b.length - a.length || Math.max(...b.map(r => r.loss)) - Math.max(...a.map(r => r.loss)))[0];
  if (!group) return null;
  const evidence = [...group].sort((a, b) => b.loss - a.loss).slice(0, 2);
  return { title: evidence[0].motif.title, count: group.length, total: reviews.length, evidence,
    puzzleId: `game-${evidence[0].id}`, advice: compareReview(evidence[0])?.text??evidence[0].motif.explanation };
}
export function coachHint(fen: string, best: EngineLine, level: number): { text: string; move?: string } {
  if (level <= 1) {
    const advice=positionAdvice(new Chess(fen));
    // Assessments reveal neither the answer piece nor its square at step one.
    return {text:advice.kind==='threat'?'فيه أخذ قانوني على واحدة من قطعك. احسب نتيجة التبادل، وقارن الدفاع باللعب النشط؛ الهجوم وحده مش خسارة مؤكدة.':advice.kind==='opening'?'إحنا في الافتتاح. قارن تأثير نقلتك على الوسط وتطوير القطع وأمان الملك.':advice.kind==='endgame'?'إحنا في نهاية لعب. قارن نشاط الملك ومسارات البيادق قبل ما تختار.':advice.text};
  }
  if (level === 2) {
    const motif = detectMotif(fen, best.pv);
    return { text: !diagnosticMotif(motif) || motif.kind === 'calculation' ? movePurpose(fen,best.move) ?? positionAdvice(new Chess(fen)).text : motif.explanation };
  }
  return { text: 'القطعة المظللة عندها اختيار قوي. حدّد مربع الوصول واحسب الرد بنفسك.', move: best.move };
}
function searchLoss(best: EngineLine, actual: EngineLine) {
  return moveLoss(best.score, actual.score);
}
export async function assessCoach(engine: StockfishEngine, task: CoachTask, input: Pick<CoachAttempt, 'candidates' | 'played' | 'prediction' | 'focus' | 'hintLevel'>, signal?: AbortSignal) {
  const game = new Chess(task.puzzle.fen);
  if(task.puzzle.source==='game')validateGeneratedRoot(task.puzzle);
  const search = engine.search.bind(engine);
  const graded = await evaluateTrainingMoves(search, game.fen(), input.candidates, { nodes: 160000, signal, history: engineHistory(game) });
  if(task.puzzle.source==='game')validateGeneratedLesson(task.puzzle,game.fen(),graded.best);
  const best = graded.best, actual = graded.actual[input.candidates.indexOf(input.played)];
  if (!actual) throw new Error('اختار نقلة من مرشحيك الأول.');
  const candidateLosses = graded.losses;
  playUci(game, input.played);
  let reply: EngineLine | null = null;
  let replyLoss: number | null = null;
  if (!game.isGameOver()) {
    if (!input.prediction) throw new Error('اختار توقعك لرد الخصم الأول.');
    const response = await evaluateTrainingMoves(search, game.fen(), [input.prediction], { nodes: 160000, signal, history: engineHistory(game) });
    reply = response.best;
    replyLoss = response.losses[0];
  } else if (input.prediction !== null) throw new Error('الموقف انتهى ومفيش رد للخصم.');
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  const result: CoachAttempt = { ...input, candidates: [...input.candidates], id: crypto.randomUUID(), at: Date.now(),
    puzzleId: task.puzzle.id, fen: task.puzzle.fen, skill: task.puzzle.skill,
    kind: task.kind, sourceFen: task.sourceFen, candidateLosses, counted: !task.repeated, loss: searchLoss(best, actual), replyLoss };
  if (!validCoachAttempt(result)) throw new Error('تعذّر حفظ قرار المدرب. جرّب الموقف من البداية.');
  return { result, best, actual, reply };
}
export function validCoachAttempt(a: CoachAttempt): boolean {
  try {
    if (!a || typeof a.id !== 'string' || !a.id.length || a.id.length > 100 || typeof a.puzzleId !== 'string' || !a.puzzleId.length || a.puzzleId.length > 200 || !Number.isFinite(a.at) || a.at <= 0 || !['tactics', 'safety', 'calculation', 'endgame'].includes(a.skill) || !['review', 'transfer'].includes(a.kind) || !Object.hasOwn(focusNames, a.focus) || !Number.isInteger(a.hintLevel) || a.hintLevel < 0 || a.hintLevel > 4 || !Number.isFinite(a.loss) || a.loss < 0 || !Array.isArray(a.candidates) || a.candidates.length < 1 || a.candidates.length > 2 || new Set(a.candidates).size !== a.candidates.length || !a.candidates.includes(a.played)) return false;
    if (typeof a.counted !== 'boolean' || !Array.isArray(a.candidateLosses) || a.candidateLosses.length !== a.candidates.length || !a.candidateLosses.every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0) || a.candidateLosses[a.candidates.indexOf(a.played)] !== a.loss) return false;
    if (a.kind === 'transfer' ? typeof a.sourceFen !== 'string' || positionKey(a.sourceFen) === positionKey(a.fen) || !new Chess(a.sourceFen) : a.sourceFen !== null) return false;
    a.candidates.forEach(move => playUci(new Chess(a.fen), move));
    const game = new Chess(a.fen); playUci(game, a.played);
    if (game.isGameOver()) return a.prediction === null && a.replyLoss === null;
    if (typeof a.prediction !== 'string' || typeof a.replyLoss !== 'number' || !Number.isFinite(a.replyLoss) || a.replyLoss < 0) return false;
    playUci(game, a.prediction); return true;
  } catch { return false; }
}
export function saveCoachAttempt(progress: Progress, result: CoachAttempt): Progress {
  if (!validCoachAttempt(result) || progress.coachAttempts.some(a => a.id === result.id)) return progress;
  result = { ...result, hintLevel: Math.max(result.hintLevel, previousCoachHelp(progress, result.fen, result.at)) };
  const puzzle = allPuzzles(progress).find(p => p.id === result.puzzleId && positionKey(p.fen) === positionKey(result.fen) && p.skill === result.skill);
  if (!puzzle) return progress;
  if (result.kind === 'transfer' && !progress.coachAttempts.some(a => a.kind === 'review' && positionKey(a.fen) === positionKey(result.sourceFen!) && localDate(a.at) === localDate(result.at))) return progress;
  const correct = result.loss <= 30 && (result.replyLoss === null || result.replyLoss <= 30);
  const already = !canCountPractice(progress, puzzle, result.at, correct);
  let next = already ? progress : recordAttempt(progress, puzzle, correct, result.hintLevel > 0, result.at,result.loss<=30);
  if (!already) next = { ...next, schedules: { ...next.schedules, [puzzle.id]: { ...next.schedules[puzzle.id], coachDay: localDate(result.at), coachPosition: positionKey(result.fen) } } };
  if(!already&&result.hintLevel===0&&result.replyLoss!==null)next={...next,patternAttempts:recordPattern(next.patternAttempts??[],{fen:result.fen,pattern:'reply',correct:result.replyLoss<=30,at:result.at})};
  next = { ...next, coachAttempts: [...next.coachAttempts, { ...result, counted: !already }].slice(-100), sessions: [...new Set([...next.sessions, localDate(result.at)])].slice(-366) };
  if (result.kind === 'transfer') next = completeDaily(next, 'coach', 'session', result.at);
  return next;
}
