import {validRushRun,validVisionRun} from './training-records';
import { Chess } from 'chess.js';
import { playUci } from './analysis';
import { freshProgress } from './progress';
import { endgamePosition, endgameDrills } from './endgames';
import { validateAssessment, validatePractical } from './learning';
import { collectHighlights, isHighlight } from './highlights';
import { validCalculation } from './calculation';
import { validCoachAttempt } from './coach';
import { validMatch, validCup } from './play-modes';
import { botById } from './bots';
import { validGameEvidence } from './coach-insights';
import { validMemory } from './memory-scheduler';
import { validPatternAttempt } from './weakness-profile';
import type { Progress, Puzzle, Review } from './types';

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const nonnegative = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const move = (v: unknown): v is string => typeof v === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.length <= 5000;
const validFen = (fen: unknown) => { try { return typeof fen === 'string' && !!new Chess(fen); } catch { return false; } };
export function validPuzzle(v: Puzzle): boolean {
  if (v?.rating !== undefined && (!Number.isFinite(v.rating) || v.rating < 100 || v.rating > 4000)) return false;
  if (v?.diagnostic !== undefined && typeof v.diagnostic !== 'boolean') return false;
  if (v?.theme !== undefined && !['fork','safety','ladder','promotion'].includes(v.theme)) return false;
  if (!v || !text(v.id) || !validFen(v.fen) || !text(v.title) || !text(v.description) || !['tactics','safety','calculation','endgame'].includes(v.skill) || !['starter','game'].includes(v.source) || !nonnegative(v.createdAt) || !move(v.solution) || !Array.isArray(v.line) || v.line.length > 256 || !v.line.every(move) || (v.decisions !== undefined && (!Number.isInteger(v.decisions) || v.decisions < 1 || v.decisions > 3))) return false;
  try { playUci(new Chess(v.fen), v.solution); const game = new Chess(v.fen); v.line.forEach(m => playUci(game, m)); return true; } catch { return false; }
}
const validLine = (v: Review['best']) => !!v && move(v.move) && Array.isArray(v.pv) && v.pv.length <= 256 && v.pv.every(move) && v.score && ['cp','mate'].includes(v.score.kind) && Number.isFinite(v.score.value) && nonnegative(v.depth) && nonnegative(v.nodes);
export function validReview(v: Review): boolean {
  if(v?.tricky!==undefined&&(v.tricky?.version!==1||![v.tricky.responses,v.tricky.confirmation].every(lines=>Array.isArray(lines)&&lines.length===3&&lines.every(validLine))))return false;
  if(v?.assisted!==undefined&&typeof v.assisted!=='boolean')return false;
  if(v?.critical!==undefined&&!['check','promotion','only-move','narrow-choice'].includes(v.critical))return false;
  if(v?.alternatives!==undefined&&(!Array.isArray(v.alternatives)||v.alternatives.length>3||!v.alternatives.every(validLine)))return false;
  if (v?.source !== undefined && !['import','training'].includes(v.source)) return false;
  if (v?.gameId !== undefined && (typeof v.gameId !== 'string' || !v.gameId.length || v.gameId.length > 150)) return false;
  return !!v && text(v.id) && validFen(v.fen) && move(v.played) && text(v.san) && ['w','b'].includes(v.color) && nonnegative(v.ply) && validLine(v.best) && validLine(v.actual) && nonnegative(v.loss) && ['best','good','inaccuracy','mistake','blunder'].includes(v.grade) && typeof v.stable === 'boolean' && nonnegative(v.createdAt) && !!v.motif && ['mate','fork','pin','skewer','discovered','hanging','capture','promotion','calculation','unknown'].includes(v.motif.kind) && ['tactics','safety','calculation','endgame'].includes(v.motif.skill) && text(v.motif.title) && text(v.motif.explanation) && Array.isArray(v.motif.squares) && v.motif.squares.every(s => typeof s === 'string' && /^[a-h][1-8]$/.test(s));
}
export function parseProgress(value: unknown): Progress {
  if (!record(value) || value.version !== 1 || !Array.isArray(value.puzzles) || value.puzzles.length > 150 || !Array.isArray(value.reviews) || value.reviews.length > 500 || !Array.isArray(value.sessions) || value.sessions.length > 366 || !record(value.skills) || !record(value.schedules)) throw new Error('الملف مش نسخة تقدم صالحة من نقلة.');
  const base = freshProgress();
  const training=value as unknown as Progress;
  if(training.rushRuns!==undefined&&(!Array.isArray(training.rushRuns)||training.rushRuns.length>30||!training.rushRuns.every(validRushRun)||new Set(training.rushRuns.map(r=>r.id)).size!==training.rushRuns.length))throw new Error('سجل سباق الألغاز غير صالح.');
  if(training.visionRuns!==undefined&&(!Array.isArray(training.visionRuns)||training.visionRuns.length>30||!training.visionRuns.every(validVisionRun)||new Set(training.visionRuns.map(r=>r.id)).size!==training.visionRuns.length))throw new Error('سجل رؤية الرقعة غير صالح.');
  base.rushRuns=training.rushRuns??[];base.visionRuns=training.visionRuns??[];
  const data = value as unknown as Progress;
  if(data.patternAttempts!==undefined){
    if(!Array.isArray(data.patternAttempts)||data.patternAttempts.length>500||!data.patternAttempts.every(validPatternAttempt))throw new Error('سجل الأنماط التدريبية غير صالح.');
    base.patternAttempts=data.patternAttempts;
  }
  if (data.games !== undefined && (!Array.isArray(data.games) || data.games.length > 100 || !data.games.every(validGameEvidence) || new Set(data.games.map(g => g.id + ':' + g.color)).size !== data.games.length)) throw new Error('سجل افتتاحيات المباريات غير صالح.');
  base.games = data.games ?? [];
  if(data.matches!==undefined&&(!Array.isArray(data.matches)||data.matches.length>100||!data.matches.every(validMatch)||new Set(data.matches.map(m=>m.id)).size!==data.matches.length))throw new Error('سجل المباريات غير صالح.');
  base.matches=data.matches??[];
  if(data.onlineToken!==undefined&&(typeof data.onlineToken!=='string'||(data.onlineToken!==''&&!/^[a-f0-9]{64}$/.test(data.onlineToken))))throw new Error('مفتاح اللعب الأونلاين غير صالح.');
  base.onlineToken=data.onlineToken??'';
  if(data.favoriteBots!==undefined&&(!Array.isArray(data.favoriteBots)||data.favoriteBots.length>70||!data.favoriteBots.every(id=>!!botById(id))||new Set(data.favoriteBots).size!==data.favoriteBots.length))throw new Error('مفضلة البوتات غير صالحة.');
  base.favoriteBots=data.favoriteBots??[];
  if(data.botCup!=null&&!validCup(data.botCup))throw new Error('سجل الكأس غير صالح.');
  base.botCup=data.botCup??null;
  if (!data.puzzles.every(validPuzzle) || !data.reviews.every(validReview) || !data.sessions.every(d => /^\d{4}-\d{2}-\d{2}$/.test(d))) throw new Error('فيه مواقف أو سجل غير صالح في الملف.');
  if (data.highlights !== undefined && (!Array.isArray(data.highlights) || data.highlights.length > 100 || !data.highlights.every(r => validReview(r) && isHighlight(r)))) throw new Error('معرض النقلات غير صالح.');
  base.highlights = collectHighlights(data.highlights ?? [], data.reviews);
  if (data.calculations !== undefined && (!Array.isArray(data.calculations) || data.calculations.length > 30 || !data.calculations.every(validCalculation))) throw new Error('سجل الحساب غير صالح.');
  base.calculations = data.calculations ?? [];
  if (data.coachAttempts !== undefined && (!Array.isArray(data.coachAttempts) || data.coachAttempts.length > 100 || !data.coachAttempts.every(validCoachAttempt) || new Set(data.coachAttempts.map(a => a.id)).size !== data.coachAttempts.length)) throw new Error('ملف المدرب الشخصي غير صالح.');
  base.coachAttempts = data.coachAttempts ?? [];
  for (const s of ['tactics','safety','calculation','endgame'] as const) {
    const v = data.skills[s];
    if (!v || !nonnegative(v.successes) || !nonnegative(v.failures)) throw new Error('سجل المهارات غير صالح.');
    if ((v.rating !== undefined && (!Number.isFinite(v.rating) || v.rating < 100 || v.rating > 3500)) || (v.ratingDeviation !== undefined && (!Number.isFinite(v.ratingDeviation) || v.ratingDeviation < 60 || v.ratingDeviation > 300)) || (v.ratedAttempts !== undefined && (!Number.isInteger(v.ratedAttempts) || v.ratedAttempts < 0))) throw new Error('تقدير صعوبة المهارة غير صالح.');
    base.skills[s] = { ...v };
  }
  if (Object.keys(data.schedules).length > 5000) throw new Error('ملف المراجعات أكبر من الحد المسموح.');
  for (const [id, s] of Object.entries(data.schedules)) {
    if(s?.memory!==undefined&&!validMemory(s.memory))throw new Error('حالة ذاكرة التمرين غير صالحة.');
    if (!s || ![s.due,s.interval,s.ease,s.repetitions,s.attempts,s.successes].every(nonnegative) || s.successes > s.attempts) throw new Error('مواعيد المراجعة غير صالحة.');
    if ((s.position !== undefined && (typeof s.position !== 'string' || s.position.length > 120 || !validFen(s.position + ' 0 1'))) || (s.evidenceAt !== undefined && !nonnegative(s.evidenceAt)) || (s.helpDay !== undefined && (typeof s.helpDay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.helpDay)))) throw new Error('أدلة مراجعة التمرين غير صالحة.');
    if (s.coachDay !== undefined || s.coachPosition !== undefined || s.coachHelpDay !== undefined || s.coachHintLevel !== undefined) {
      const day = (d: unknown) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
      if (typeof s.coachPosition !== 'string' || s.coachPosition.length > 120 || !validFen(s.coachPosition + ' 0 1') || (s.coachDay === undefined && s.coachHelpDay === undefined) || (s.coachDay !== undefined && !day(s.coachDay)) || (s.coachHelpDay !== undefined && (!day(s.coachHelpDay) || !Number.isInteger(s.coachHintLevel) || s.coachHintLevel! < 1 || s.coachHintLevel! > 4)) || (s.coachHelpDay === undefined && s.coachHintLevel !== undefined)) throw new Error('سجل مراجعات المدرب غير صالح.');
    }
    Object.defineProperty(base.schedules, id, { value: { ...s }, enumerable: true, writable: true });
  }
  if (record(data.openings)) for (const [id, r] of Object.entries(data.openings)) {
    if (r && typeof r.studied === 'boolean' && [r.attempts,r.cleanRuns,r.lastCompletedAt].every(nonnegative) && r.cleanRuns <= r.attempts) Object.defineProperty(base.openings, id, { value: { ...r }, enumerable: true, writable: true });
  }
  if (data.assessment != null) {
    if (!record(data.assessment) || !Array.isArray(data.assessment.answers) || !validateAssessment(data.assessment)) throw new Error('نتيجة الاختبار غير صالحة.');
    base.assessment = data.assessment;
  }
  if (data.practical != null) {
    if (!record(data.practical) || !validatePractical(data.practical)) throw new Error('نتيجة الاختبار العملي غير صالحة.');
    base.practical={...data.practical,form:data.practical.form??'A'};
  }
  if (data.practicalHistory !== undefined && (!Array.isArray(data.practicalHistory) || data.practicalHistory.length>12 || !data.practicalHistory.every(r=>r && validatePractical(r)))) throw new Error('سجل الاختبارات غير صالح.');
  base.practicalHistory=(data.practicalHistory??(base.practical?[base.practical]:[])).map(r=>({...r,form:r.form??'A'}));
  if (base.practical && !base.practicalHistory.some(r=>r.at===base.practical!.at && r.form===base.practical!.form && r.answers.every(a=>base.practical!.answers.some(b=>a.taskId===b.taskId && a.skill===b.skill && a.played===b.played && a.correct===b.correct && a.loss===b.loss && a.skipped===b.skipped && JSON.stringify(a.steps??null)===JSON.stringify(b.steps??null))))) throw new Error('آخر اختبار لا يطابق سجل الاختبارات.');
  if (data.onboarded !== undefined && typeof data.onboarded!=='boolean') throw new Error('إعداد البداية غير صالح.');
  base.onboarded=data.onboarded??false;
  if (data.feedback!==undefined && (!Array.isArray(data.feedback) || data.feedback.length>20 || !data.feedback.every(f=>f && text(f.id) && nonnegative(f.at) && text(f.page) && ['clarity','bug','suggestion'].includes(f.category) && Number.isInteger(f.rating) && f.rating>=1 && f.rating<=5 && typeof f.note==='string' && f.note.length<=1000))) throw new Error('سجل الملاحظات غير صالح.');
  base.feedback=data.feedback??[];
  if(data.pilotId!==undefined && (typeof data.pilotId!=='string' || (data.pilotId!=='' && !/^[a-f0-9-]{36}$/.test(data.pilotId))))throw new Error('معرّف التجربة غير صالح.');
  base.pilotId=data.pilotId??'';
  if(data.endgames!==undefined && !record(data.endgames))throw new Error('سجل النهايات غير صالح.');
  for(const [id,r] of Object.entries(data.endgames??{})) {
    if(!r || ![r.attempts,r.wins,r.cleanWins,r.lastAt].every(nonnegative) || r.cleanWins>r.wins || r.wins>r.attempts || !(r.bestMoves===null||nonnegative(r.bestMoves)))throw new Error('سجل النهايات غير صالح.');
    Object.defineProperty(base.endgames,id,{value:{...r},enumerable:true,writable:true});
  }
  if(data.endgameRun!=null) {
    const run=data.endgameRun;
    if(!record(run)||!text(run.id)||!endgameDrills.some(d=>d.id===run.drillId)||typeof run.pgn!=='string'||run.pgn.length>100000||typeof run.assisted!=='boolean'||typeof run.finished!=='boolean')throw new Error('موقف النهاية المحفوظ غير صالح.');
    try { const game=endgamePosition(run); if(game.isGameOver()!==run.finished)throw new Error(); }catch{throw new Error('موقف النهاية المحفوظ غير صالح.');}
    base.endgameRun=run;
  }
  if (data.lessons !== undefined && !record(data.lessons)) throw new Error('سجل الدروس غير صالح.');
  for (const [id, l] of Object.entries(data.lessons ?? {})) {
    if (!l || !nonnegative(l.readAt) || !nonnegative(l.passedAt)) throw new Error('سجل الدروس غير صالح.');
    Object.defineProperty(base.lessons, id, { value: { readAt: l.readAt, passedAt: l.passedAt }, enumerable: true, writable: true });
  }
  if (data.plans !== undefined && !record(data.plans)) throw new Error('الخطط اليومية غير صالحة.');
  for (const [date, plan] of Object.entries(data.plans ?? {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !plan || !Array.isArray(plan.items) || plan.items.length > 10 || !Array.isArray(plan.done) || !plan.items.every(i => i && text(i.id) && text(i.label) && text(i.target) && ['puzzle','lesson','opening','game','endgame','coach'].includes(i.kind)) || !plan.done.every(d => plan.items.some(i => i.id === d))) throw new Error('مهمة يومية غير صالحة.');
    base.plans[date] = plan;
  }
  return { ...base, puzzles: data.puzzles, reviews: data.reviews, sessions: data.sessions };
}
export function readBackup(raw: string): Progress {
  if (raw.length > 5 * 1024 * 1024) throw new Error('اختار ملف تقدم أصغر من ٥ ميجابايت.');
  try { return parseProgress(JSON.parse(raw)); } catch (e) { if (e instanceof SyntaxError) throw new Error('ملف JSON غير قابل للقراءة.'); throw e; }
}
