import { trainingScenarios, scenarioStatus } from '../lib/training-scenarios';
import { clockLabel, clockOptions, validClock, type DecisionClock } from '../lib/decision-clock';
import { useDecisionClock } from './useDecisionClock';
import { checkpointGame, saveText } from '../lib/platform';
import { useEffect, useRef, useState } from 'react';
import { Chess, type Color } from 'chess.js';
import { ArrowCounterClockwise, ArrowLineDown, CaretDown, Flag, Lightbulb, Plus, Robot, User, X } from '@phosphor-icons/react';
import { Board } from './Board';
import { Coach } from './Coach';
import { GameReport, PgnReview } from './GameReport';
import { openingEvidence } from '../lib/coach-insights';
import { recognizeOpening } from '../lib/openings';
import { validReview } from '../lib/backup';
import { Modal } from './Modal';
import { engine } from '../lib/engine';
import { brilliantEvidence, displayScore, playUci, reviewMove, uci } from '../lib/analysis';
import type { GameEvidence, Review } from '../lib/types';

const GAME_KEY = 'naqlah:game:v1';
type SavedGame = { id?: string; pgn: string; color: Color; level: number; reviews: Review[]; resigned?: boolean; clock?: DecisionClock; scenario?: string; revision?: number };
function loadGame(): SavedGame {
  try {
    const saved = JSON.parse(localStorage.getItem(GAME_KEY) ?? 'null');
    if (saved && ['w', 'b'].includes(saved.color) && [0, 6, 14].includes(saved.level) && typeof saved.pgn === 'string' && Array.isArray(saved.reviews) && saved.reviews.every(validReview)) { const test = new Chess(); test.loadPgn(saved.pgn);
      if (saved.clock !== undefined && !validClock(saved.clock)) delete saved.clock;
      const scenario = trainingScenarios.find(s=>s.id===saved.scenario);
      if (!scenario || scenario.color!==saved.color || (test.history({verbose:true})[0]?.before??test.fen())!==scenario.fen) delete saved.scenario;
      return saved; }
  } catch { /* A broken saved game must not break the app. */ }
  return { pgn: '', color: 'w', level: 6, reviews: [] };
}
export function Play({ ready, onReview, onTrain, notify, onOpening, onLesson, onImported, showScenarios = false, initialScenario, externalPaused = false, onCoach }: { onCoach: (id: string) => void; externalPaused?: boolean; initialScenario?: string; showScenarios?: boolean; onOpening: (id: string) => void; onLesson: (id: string) => void; onImported: (reviews: Review[], evidence?: GameEvidence) => void; ready: boolean; onReview: (review: Review, evidence?: GameEvidence) => void; onTrain: (id?: string) => void; notify: (text: string) => void }) {
  const selectedScenario = trainingScenarios.find(s => s.id === initialScenario) ?? trainingScenarios[0];
  const [analysisMode, setAnalysisMode] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [saved] = useState(loadGame);
  const gameId = useRef(typeof saved.id === 'string' && saved.id.length <= 150 ? saved.id : crypto.randomUUID());
  const game = useRef<Chess>((() => { const chess = new Chess(); if (saved.pgn) chess.loadPgn(saved.pgn); return chess; })());
  const [fen, setFen] = useState(game.current.fen());
  const [color, setColor] = useState<Color>(saved.color);
  const [level, setLevel] = useState(saved.level);
  const [orientation, setOrientation] = useState<Color>(saved.color);
  const [reviews, setReviews] = useState<Review[]>(saved.reviews);
  const [brilliantReview, setBrilliantReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState('');
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const [hint, setHint] = useState<string>();
  const [explored, setExplored] = useState<string | null>(null);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [newGame, setNewGame] = useState(showScenarios || !!initialScenario);
  const [scenario, setScenario] = useState(saved.scenario ?? '');
  const [newScenario, setNewScenario] = useState((showScenarios || initialScenario) ? selectedScenario.id : saved.scenario ?? '');
  const [newClock, setNewClock] = useState(saved.clock?.limitMs ?? 0);
  const [newColor, setNewColor] = useState<Color>((showScenarios || initialScenario) ? selectedScenario.color : color);
  const [newLevel, setNewLevel] = useState(level);
  const [coachExploring, setCoachExploring] = useState(false);
  const [resign, setResign] = useState(false);
  const [resigned, setResigned] = useState(!!saved.resigned);
  const [gameVersion, setGameVersion] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const history = game.current.history({ verbose: true });
  const historyEnd = useRef<HTMLDivElement>(null);
  const storageWarning = useRef(false);
  const clockControl = useDecisionClock(saved.clock ?? {limitMs:0,remainingMs:0}, ready && !busy && !resigned && !game.current.isGameOver() && game.current.turn()===color && explored===null && viewPly===null && !newGame && !resign && !analysisMode && !showReport && !externalPaused && !coachExploring);
  const timedOut = clockControl.clock.limitMs > 0 && clockControl.clock.remainingMs === 0;
  const isEnded = game.current.isGameOver() || resigned || timedOut;
  const goal = scenarioStatus(scenario, game.current, reviews, resigned);
  const saveLatest = useRef<(force?: boolean)=>void>(()=>{});
  const revision = useRef(Number.isSafeInteger(saved.revision) && saved.revision! >= 0 ? saved.revision! : 0);
  const lastSaved = useRef({ payload: '', raw: '' });
  const nativeCheckpoint = useRef({ signature: '', at: -Infinity });
  const currentReview = viewPly !== null ? reviews.find(r => r.ply === viewPly) ?? null : reviews.at(-1) ?? null;

  saveLatest.current = (force = false) => {
    game.current.setHeader('Result', resigned || game.current.isCheckmate() ? (resigned ? color === 'w' : game.current.turn() === 'w') ? '0-1' : '1-0' : game.current.isDraw() ? '1/2-1/2' : '*');
    game.current.setHeader('Termination', timedOut ? 'training time expired' : isEnded ? 'normal' : 'unterminated');
    try {
      const data = {id:gameId.current,pgn:game.current.pgn(),color,level,reviews,resigned,scenario,clock:clockControl.snapshot()};
      const payload = JSON.stringify(data);
      let raw = lastSaved.current.raw;
      if (payload !== lastSaved.current.payload) {
        raw = JSON.stringify({...data,revision:++revision.current});
        localStorage.setItem(GAME_KEY, raw); lastSaved.current = {payload,raw};
      }
      const signature = [fen,color,level,reviews.length,resigned,scenario,clockControl.clock.limitMs,clockControl.paused,timedOut].join(':');
      if (force || signature !== nativeCheckpoint.current.signature || performance.now() - nativeCheckpoint.current.at >= 5000) {
        checkpointGame(raw); nativeCheckpoint.current = { signature, at: performance.now() };
      }
    }
    catch { if (!storageWarning.current) { notify('تعذّر حفظ المباراة في المتصفح. تقدر تكمل اللعب، لكن الحفظ مش متاح.'); storageWarning.current = true; } }
  };
  useEffect(() => () => { controller.current?.abort(); saveLatest.current(true); }, []);
  useEffect(() => { saveLatest.current(); }, [fen,color,level,reviews,resigned,scenario,clockControl.clock,clockControl.paused,timedOut]);
  useEffect(() => { const list = historyEnd.current?.parentElement; if (list) list.scrollTop = list.scrollHeight; }, [history.length]);
  useEffect(() => { if (!analysisMode && ready && game.current.turn() !== color && !isEnded && !busyRef.current) void botMove(); }, [ready, color, fen, isEnded, gameVersion, analysisMode]);

  async function botMove(existingSignal?: AbortSignal) {
    const own = !existingSignal;
    if (own) { controller.current?.abort(); controller.current = new AbortController(); }
    const signal = existingSignal ?? controller.current!.signal;
    if (game.current.isGameOver() || resigned || game.current.turn() === color || signal.aborted) return;
    busyRef.current = true; setBusy('Stockfish بيفكّر في رده…');
    try {
      const result = await engine.search(game.current.fen(), { nodes: 40000, skill: level, signal });
      if (signal.aborted) return;
      playUci(game.current, result.move); setFen(game.current.fen());
      setError('');
    } catch (e) { if (!signal.aborted) setError(e instanceof Error ? e.message : 'تعذّر إكمال نقلة المحرك.'); }
    finally { if (!signal.aborted) { busyRef.current = false; setBusy(''); } }
  }
  async function movePlayer(move: string) {
    if (busyRef.current || !ready || game.current.turn() !== color || isEnded || explored || viewPly !== null || (clockControl.snapshot().limitMs > 0 && clockControl.snapshot().remainingMs <= 0)) return;
    const before = game.current.fen();
    try { playUci(game.current, move); } catch { return; }
    setBrilliantReview(null);
    busyRef.current = true; setBusy('بنحلّل نقلتك ونراجع البدائل…'); setHint(undefined); setError('');
    controller.current?.abort(); controller.current = new AbortController(); const signal = controller.current.signal;
    const ply = game.current.history().length;
    setFen(game.current.fen());
    try {
      const review = await reviewMove(engine, before, move, ply, signal);
      if (signal.aborted) return;
      review.gameId = gameId.current; if (scenario) review.source = 'training';
      setReviews(previous => [...previous, review]); onReview(review, openingEvidence(game.current, gameId.current, color, 'play'));
      if (brilliantEvidence(review)) setBrilliantReview(review);
      await botMove(signal);
    } catch (e) { if (!signal.aborted) setError(e instanceof Error ? e.message : 'تعذّر تحليل النقلة.'); }
    finally { if (!signal.aborted) { busyRef.current = false; setBusy(''); } }
  }
  async function getHint() {
    if (busyRef.current || !ready || isEnded || game.current.turn() !== color) return;
    busyRef.current = true; setBusy('بندور على تلميح…');
    controller.current?.abort(); controller.current = new AbortController(); const signal = controller.current.signal;
    try { const result = await engine.search(fen, { nodes: 60000, signal }); if (!signal.aborted) { setHint(result.move); notify('فكّر في القطعة المظللة. اختار مربع الوصول بنفسك.'); } }
    catch (e) { if (!signal.aborted) setError(e instanceof Error ? e.message : 'تعذّر عرض التلميح.'); }
    finally { if (!signal.aborted) { busyRef.current = false; setBusy(''); } }
  }
  function startGame() {
    setBrilliantReview(null);
    controller.current?.abort(); controller.current = null;
    const start=trainingScenarios.find(s=>s.id===newScenario);
    gameId.current = crypto.randomUUID();
    clockControl.reset(newClock); setScenario(start?.id??'');
    game.current = start ? new Chess(start.fen) : new Chess(); setColor(start?.color??newColor); setLevel(start ? 14 : newLevel); setOrientation(start?.color??newColor); setReviews([]); setHint(undefined); setError(''); setExplored(null); setViewPly(null); setResigned(false); setBusy(''); busyRef.current = false; setNewGame(false); setFen(game.current.fen());
    // Also trigger the opening when restarting with the same color and initial FEN.
    setGameVersion(previous => previous + 1);
  }
  function undoTurn() {
    if (busyRef.current || history.length === 0) return;
    setBrilliantReview(null);
    controller.current?.abort();
    const last = game.current.undo();
    if (last?.color !== color && game.current.history().length) game.current.undo();
    const length = game.current.history().length;
    setReviews(previous => previous.filter(r => r.ply <= length)); setFen(game.current.fen()); setHint(undefined); setViewPly(null); setExplored(null);
    notify('رجعنا للموقف السابق. سجل التدريب السابق محفوظ.');
  }
  function exportPgn() {
    saveText(game.current.pgn(), 'naqlah-game.pgn', 'application/x-chess-pgn');
  }
  function showPly(ply: number) { setBrilliantReview(null); setExplored(null); setViewPly(ply === history.length ? null : ply); setHint(undefined); }
  const shownFen = explored ?? (viewPly !== null ? viewPly === 0 ? history[0]?.before ?? fen : history[viewPly - 1]?.after ?? fen : fen);
  const lastMove = viewPly !== null ? viewPly > 0 ? uci(history[viewPly - 1]) : undefined : history.length ? uci(history.at(-1)!) : undefined;
  let status = timedOut ? 'انتهى وقت تفكيرك في التدريب. راجع المباراة أو ابدأ محاولة جديدة.' : resigned ? 'أنهيت المباراة. تقدر تراجع نقلاتك أو تبدأ مباراة جديدة.' : game.current.isCheckmate() ? (game.current.turn() === color ? 'كش مات. راجع المواقف واتعلّم منها.' : 'كش مات. أحسنت اللعب.') : game.current.isStalemate() ? 'تعادل بالخنق. مفيش نقلة قانونية.' : game.current.isThreefoldRepetition() ? 'تعادل بتكرار الموقف ثلاث مرات.' : game.current.isDraw() ? 'انتهت المباراة بالتعادل.' : game.current.isCheck() ? 'كش. احمِ الملك أولًا.' : game.current.turn() === color ? 'دورك. فكّر قبل ما تحرّك.' : 'دور Stockfish.';

  const opening = recognizeOpening(history.map(m => m.san),color);
  if (analysisMode) return <PgnReview onCoach={onCoach} ready={ready} onBack={() => setAnalysisMode(false)} onSave={onImported} onPractice={id => onTrain(id)} onOpening={onOpening} onLesson={onLesson} />;
  return <>
    <div className="play-tools"><button type="button" className="button secondary" onClick={()=>{setNewScenario(trainingScenarios[0].id);setNewColor(trainingScenarios[0].color);setNewClock(clockControl.clock.limitMs);setNewGame(true);}}>مباريات بهدف</button><button type="button" className="button secondary" disabled={!!busy} onClick={() => { setBrilliantReview(null); setAnalysisMode(true); }}>حلّل مباراة PGN</button><button type="button" className="text-button" disabled={!!busy || !reviews.length} onClick={() => setShowReport(value => !value)}>{showReport ? 'أخفي التقرير' : 'تقرير المباراة'}</button>{opening && <button type="button" className="text-button accent-text" onClick={() => onOpening(opening.id)}>خط قريب: {opening.name}</button>}</div>
    {goal&&<section className={`course-card scenario-goal ${goal.state}`} role="status"><h2 className="title-2">{trainingScenarios.find(s=>s.id===scenario)!.title}</h2><p className="body-3">{goal.message}</p><span className="caption-2 muted">{goal.moves} قرارات للاعب{scenario==='exposed-king'?' · الهدف ٦':''} · التقييم محدود بالبحث. التلميح والتراجع مسموحين للتعلم.</span></section>}
    {clockControl.clock.limitMs>0&&<section className="decision-clock" aria-label="ساعة تفكيرك"><div><span className="body-6">وقت تفكيرك</span><strong className={timedOut?'danger-text':''} role="timer" aria-live="off" dir="ltr">{clockLabel(clockControl.clock.remainingMs)}</strong></div><p className="body-6 muted">{timedOut?'انتهى وقت التدريب':clockControl.paused?'الساعة متوقفة':'الساعة شغالة'} · التحليل ورد المحرك والمراجعة والخروج من الصفحة مش بيتخصموا. التراجع مش بيرجّع وقت.</p></section>}
    <div className="workspace-grid">
      <section className="game-column" aria-label="اللعب والتدريب">
        <div className="game-topline"><div className="section-label"><span className="live-dot" /><span className="title-4">مباراة تدريبية</span><span className="caption-2 muted">{clockControl.clock.limitMs ? 'بوقت تفكير' : 'بدون ساعة'}</span></div><button type="button" className="text-button" onClick={() => { setNewColor(color); setNewLevel(level); setNewScenario(scenario); setNewClock(clockControl.clock.limitMs); setNewGame(true); }}><Plus size={18} />مباراة جديدة</button></div>
        <div className="player-row"><div className="player-avatar bot"><Robot size={26} weight="duotone" /></div><div className="player-details"><span className="title-3">Stockfish <span className="tiny-label">19</span></span><span className="caption-2 muted">{level === 0 ? 'مبتدئ' : level === 6 ? 'متوازن' : 'تحدّي'} · {color === 'w' ? 'الأسود' : 'الأبيض'}</span></div><button className="difficulty-control" type="button" onClick={() => { setNewColor(color); setNewLevel(level); setNewScenario(scenario); setNewClock(clockControl.clock.limitMs); setNewGame(true); }}>مستوى اللعب<CaretDown size={14} /></button></div>
        <Board fen={shownFen} orientation={orientation} onMove={movePlayer} disabled={!ready || !!busy || game.current.turn() !== color || isEnded || explored !== null || viewPly !== null} lastMove={lastMove} hint={hint}
          brilliantReview={explored === null && viewPly === null ? brilliantReview : null} celebrateBrilliant
          onFlip={() => setOrientation(o => o === 'w' ? 'b' : 'w')} onPrevious={() => showPly(Math.max(0, (viewPly ?? history.length) - 1))} onNext={() => showPly(Math.min(history.length, (viewPly ?? history.length) + 1))} canPrevious={!busy && (viewPly ?? history.length) > 0} canNext={!busy && viewPly !== null && viewPly < history.length}>
          {explored || viewPly !== null ? <button type="button" className="text-button accent-text" onClick={() => { setExplored(null); setViewPly(null); }}>ارجع للمباراة <X size={14} /></button> : 'اختار القطعة وبعدين مربع الوصول'}
        </Board>
        <span className="sr-only" role="status">{brilliantReview ? `نقلة عبقرية. ${brilliantReview.san}. تضحية قوية حسب التحليل الحالي.` : ''}</span>
        <div className="player-row human"><div className="player-avatar"><User size={24} weight="duotone" /></div><div className="player-details"><span className="title-3">أنت</span><span className="caption-2 muted">{color === 'w' ? 'بتلعب بالأبيض' : 'بتلعب بالأسود'}</span></div><span className="turn-label">{busy ? 'بنراجع الموقف' : isEnded ? 'انتهت المباراة' : game.current.turn() === color ? 'دورك دلوقتي' : 'دور الخصم'}</span></div>
        <div className="game-status" aria-live="polite"><span className={`status-dot ${busy ? 'working' : ''}`} /><span className="body-6">{!ready ? 'بنحمّل محرك الشطرنج…' : busy || status}</span></div>
        {error && <div className="error-message" role="alert"><span>{error}</span>{game.current.turn() !== color && <button type="button" className="text-button" onClick={() => void botMove()}>كمل المباراة</button>}</div>}
        <div className="game-actions"><button type="button" className="button secondary" disabled={!!busy || !ready || isEnded || game.current.turn() !== color || explored !== null || viewPly !== null} onClick={() => void getHint()}><Lightbulb size={18} />تلميح صغير</button><button type="button" className="icon-button" aria-label="تراجع عن آخر دور" title="تراجع عن آخر دور" onClick={undoTurn} disabled={!!busy || !history.length}><ArrowCounterClockwise size={20} /></button><button type="button" className="icon-button" aria-label="نزّل المباراة PGN" title="نزّل المباراة PGN" onClick={exportPgn} disabled={!history.length}><ArrowLineDown size={20} /></button><button type="button" className="icon-button" aria-label="إنهاء المباراة" title="إنهاء المباراة" onClick={() => setResign(true)} disabled={!!busy || isEnded || !history.length}><Flag size={20} /></button></div>
        <section className="move-history"><header><h2 className="title-4">سجل النقلات</h2><span className="caption-2 muted">{history.length} نصف نقلة</span></header><div className="history-list" dir="ltr">{history.length === 0 ? <p className="empty-history body-6" dir="rtl">لسه أول الطريق. نقلتك الأولى هتظهر هنا.</p> : Array.from({ length: Math.ceil(history.length / 2) }, (_, i) => <div className="history-row" key={i}><span className="caption-2 muted">{i + 1}.</span>{history.slice(i * 2, i * 2 + 2).map((m, j) => { const ply = i * 2 + j + 1; const review = reviews.find(r => r.ply === ply); return <button type="button" key={ply} className={`history-move ${viewPly === ply ? 'active' : ''}`} onClick={() => showPly(ply)} disabled={!!busy}><span>{m.san}</span>{review && <span className={`move-mark ${review.grade}`} aria-label={review.grade}>{review.grade === 'best' ? '✓' : review.loss >= 130 ? '?' : review.loss >= 60 ? '?!' : '·'}</span>}</button>; })}</div>)}<div ref={historyEnd} /></div></section>
      </section>
      <Coach onPauseChange={setCoachExploring} review={currentReview} busy={busy.startsWith('بنحلّل') ? busy : ''} onExplore={value => { if (!busy) { setBrilliantReview(null); setExplored(value); } }} onTrain={() => onTrain(currentReview?.stable && currentReview.loss >= 60 ? `game-${currentReview.id}` : undefined)} />
    </div>
    {(isEnded || showReport) && <GameReport onCoach={onCoach} reviews={reviews} sans={history.map(m => m.san)} onPosition={r => { setBrilliantReview(null); setExplored(r.fen); setViewPly(r.ply); window.scrollTo({top:0,behavior:'smooth'}); }} onPractice={id => onTrain(id)} onOpening={onOpening} onLesson={onLesson} />}
    {newGame && <Modal title="مباراة جديدة، فرصة جديدة" onClose={() => setNewGame(false)}><p className="body-3 muted">اختار لونك ومستوى الخصم. هنراجع كل نقلة بتلعبها. بدء مباراة جديدة يستبدل المباراة الحالية.</p><label className="form-label" htmlFor="training-scenario">بداية المباراة</label><select id="training-scenario" value={newScenario} onChange={e=>{setNewScenario(e.target.value);const s=trainingScenarios.find(s=>s.id===e.target.value);if(s)setNewColor(s.color);}}><option value="">مباراة عادية من البداية</option>{trainingScenarios.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select>{newScenario&&<p className="body-3 muted">{trainingScenarios.find(s=>s.id===newScenario)?.goal} · ردود المحرك بمستوى التحدّي.</p>}<label className="form-label" htmlFor="decision-clock">وقت تفكيرك للمباراة</label><select id="decision-clock" value={newClock} onChange={e=>setNewClock(Number(e.target.value))}>{clockOptions.map(ms=><option key={ms} value={ms}>{ms?`${ms/60000} دقائق لتفكيرك`:'بدون ساعة'}</option>)}</select><p className="body-6 muted">ساعة تدريب للاعب فقط، مش ساعة بطولة. الوقت محفوظ، وبيتوقف أثناء التحليل والمراجعة وفي الخلفية.</p><fieldset className="choice-field" disabled={!!newScenario}><legend className="title-3">هتلعب بأنهي لون؟</legend><div className="choice-row">{(['w', 'b'] as Color[]).map(c => <button key={c} type="button" className={`choice ${newColor === c ? 'selected' : ''}`} onClick={() => setNewColor(c)} aria-pressed={newColor === c}><img src={`/pieces/${c}K.svg`} alt="" />{c === 'w' ? 'الأبيض' : 'الأسود'}</button>)}</div></fieldset><label className="form-label title-3" htmlFor="level">مستوى الخصم</label><select id="level" disabled={!!newScenario} value={newScenario?14:newLevel} onChange={e => setNewLevel(Number(e.target.value))}><option value={0}>مبتدئ · مساحة أكبر للتجربة</option><option value={6}>متوازن · تحدّي مناسب للتعلّم</option><option value={14}>تحدّي · خصم أصعب</option></select><p className="caption-2 muted">دي مستويات المحرك، مش تصنيف Elo معتمد.</p><button type="button" className="button primary full" onClick={startGame}>ابدأ المباراة</button></Modal>}
    {resign && <Modal title="تنهي المباراة هنا؟" onClose={() => setResign(false)}><p className="body-3 muted">تقدر تراجع أخطاءك في التمارين. المباراة هتفضل في الرقعة لحد ما تبدأ واحدة جديدة.</p><div className="modal-actions"><button type="button" className="button primary" onClick={() => { setResigned(true); game.current.setHeader('Result', color === 'w' ? '0-1' : '1-0'); setResign(false); }}>أنهي المباراة</button><button type="button" className="button secondary" onClick={() => setResign(false)}>كمّل اللعب</button></div></Modal>}
  </>;
}
