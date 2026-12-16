import { saveText } from '../lib/platform';
import { useEffect, useRef, useState } from 'react';
import { Chess, type Color } from 'chess.js';
import { ArrowCounterClockwise, ArrowLineDown, CaretDown, Flag, Lightbulb, Plus, Robot, User, X } from '@phosphor-icons/react';
import { Board } from './Board';
import { Coach } from './Coach';
import { GameReport, PgnReview } from './GameReport';
import { recognizeOpening } from '../lib/openings';
import { validReview } from '../lib/backup';
import { Modal } from './Modal';
import { engine } from '../lib/engine';
import { brilliantEvidence, displayScore, playUci, reviewMove, uci } from '../lib/analysis';
import type { Review } from '../lib/types';

const GAME_KEY = 'naqlah:game:v1';
type SavedGame = { pgn: string; color: Color; level: number; reviews: Review[]; resigned?: boolean };
function loadGame(): SavedGame {
  try {
    const saved = JSON.parse(localStorage.getItem(GAME_KEY) ?? 'null');
    if (saved && ['w', 'b'].includes(saved.color) && [0, 6, 14].includes(saved.level) && typeof saved.pgn === 'string' && Array.isArray(saved.reviews) && saved.reviews.every(validReview)) { const test = new Chess(); test.loadPgn(saved.pgn); return saved; }
  } catch { /* A broken saved game must not break the app. */ }
  return { pgn: '', color: 'w', level: 6, reviews: [] };
}
export function Play({ ready, onReview, onTrain, notify, onOpening, onLesson, onImported }: { onOpening: (id: string) => void; onLesson: (id: string) => void; onImported: (reviews: Review[]) => void; ready: boolean; onReview: (review: Review) => void; onTrain: (id?: string) => void; notify: (text: string) => void }) {
  const [analysisMode, setAnalysisMode] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [saved] = useState(loadGame);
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
  const [newGame, setNewGame] = useState(false);
  const [newColor, setNewColor] = useState<Color>(color);
  const [newLevel, setNewLevel] = useState(level);
  const [resign, setResign] = useState(false);
  const [resigned, setResigned] = useState(!!saved.resigned);
  const [gameVersion, setGameVersion] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const history = game.current.history({ verbose: true });
  const historyEnd = useRef<HTMLDivElement>(null);
  const storageWarning = useRef(false);
  const isEnded = game.current.isGameOver() || resigned;
  const currentReview = viewPly !== null ? reviews.find(r => r.ply === viewPly) ?? null : reviews.at(-1) ?? null;

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    game.current.setHeader('Result', resigned || game.current.isCheckmate() ? (resigned ? color === 'w' : game.current.turn() === 'w') ? '0-1' : '1-0' : game.current.isDraw() ? '1/2-1/2' : '*');
    try { localStorage.setItem(GAME_KEY, JSON.stringify({ pgn: game.current.pgn(), color, level, reviews, resigned })); }
    catch { if (!storageWarning.current) { notify('تعذّر حفظ المباراة في المتصفح. تقدر تكمل اللعب، لكن الحفظ مش متاح.'); storageWarning.current = true; } }
  }, [fen, color, level, reviews, resigned]);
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
    if (busyRef.current || !ready || game.current.turn() !== color || isEnded || explored || viewPly !== null) return;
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
      setReviews(previous => [...previous, review]); onReview(review);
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
    game.current = new Chess(); setColor(newColor); setLevel(newLevel); setOrientation(newColor); setReviews([]); setHint(undefined); setError(''); setExplored(null); setViewPly(null); setResigned(false); setBusy(''); busyRef.current = false; setNewGame(false); setFen(game.current.fen());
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
  let status = resigned ? 'أنهيت المباراة. تقدر تراجع نقلاتك أو تبدأ مباراة جديدة.' : game.current.isCheckmate() ? (game.current.turn() === color ? 'كش مات. راجع المواقف واتعلّم منها.' : 'كش مات. أحسنت اللعب.') : game.current.isStalemate() ? 'تعادل بالخنق. مفيش نقلة قانونية.' : game.current.isThreefoldRepetition() ? 'تعادل بتكرار الموقف ثلاث مرات.' : game.current.isDraw() ? 'انتهت المباراة بالتعادل.' : game.current.isCheck() ? 'كش. احمِ الملك أولًا.' : game.current.turn() === color ? 'دورك. فكّر قبل ما تحرّك.' : 'دور Stockfish.';

  const opening = recognizeOpening(history.map(m => m.san),color);
  if (analysisMode) return <PgnReview ready={ready} onBack={() => setAnalysisMode(false)} onSave={onImported} onPractice={id => onTrain(id)} onOpening={onOpening} onLesson={onLesson} />;
  return <>
    <div className="play-tools"><button type="button" className="button secondary" disabled={!!busy} onClick={() => { setBrilliantReview(null); setAnalysisMode(true); }}>حلّل مباراة PGN</button><button type="button" className="text-button" disabled={!!busy || !reviews.length} onClick={() => setShowReport(value => !value)}>{showReport ? 'أخفي التقرير' : 'تقرير المباراة'}</button>{opening && <button type="button" className="text-button accent-text" onClick={() => onOpening(opening.id)}>خط قريب: {opening.name}</button>}</div>
    <div className="workspace-grid">
      <section className="game-column" aria-label="اللعب والتدريب">
        <div className="game-topline"><div className="section-label"><span className="live-dot" /><span className="title-4">مباراة تدريبية</span><span className="caption-2 muted">بدون ساعة</span></div><button type="button" className="text-button" onClick={() => { setNewColor(color); setNewLevel(level); setNewGame(true); }}><Plus size={18} />مباراة جديدة</button></div>
        <div className="player-row"><div className="player-avatar bot"><Robot size={26} weight="duotone" /></div><div className="player-details"><span className="title-3">Stockfish <span className="tiny-label">19</span></span><span className="caption-2 muted">{level === 0 ? 'مبتدئ' : level === 6 ? 'متوازن' : 'تحدّي'} · {color === 'w' ? 'الأسود' : 'الأبيض'}</span></div><button className="difficulty-control" type="button" onClick={() => { setNewColor(color); setNewLevel(level); setNewGame(true); }}>مستوى اللعب<CaretDown size={14} /></button></div>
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
      <Coach review={currentReview} busy={busy.startsWith('بنحلّل') ? busy : ''} onExplore={value => { if (!busy) { setBrilliantReview(null); setExplored(value); } }} onTrain={() => onTrain(currentReview?.stable && currentReview.loss >= 60 ? `game-${currentReview.id}` : undefined)} />
    </div>
    {(isEnded || showReport) && <GameReport reviews={reviews} sans={history.map(m => m.san)} onPosition={r => { setBrilliantReview(null); setExplored(r.fen); setViewPly(r.ply); window.scrollTo({top:0,behavior:'smooth'}); }} onPractice={id => onTrain(id)} onOpening={onOpening} onLesson={onLesson} />}
    {newGame && <Modal title="مباراة جديدة، فرصة جديدة" onClose={() => setNewGame(false)}><p className="body-3 muted">اختار لونك ومستوى الخصم. هنراجع كل نقلة بتلعبها. بدء مباراة جديدة يستبدل المباراة الحالية.</p><fieldset className="choice-field"><legend className="title-3">هتلعب بأنهي لون؟</legend><div className="choice-row">{(['w', 'b'] as Color[]).map(c => <button key={c} type="button" className={`choice ${newColor === c ? 'selected' : ''}`} onClick={() => setNewColor(c)} aria-pressed={newColor === c}><img src={`/pieces/${c}K.svg`} alt="" />{c === 'w' ? 'الأبيض' : 'الأسود'}</button>)}</div></fieldset><label className="form-label title-3" htmlFor="level">مستوى الخصم</label><select id="level" value={newLevel} onChange={e => setNewLevel(Number(e.target.value))}><option value={0}>مبتدئ · مساحة أكبر للتجربة</option><option value={6}>متوازن · تحدّي مناسب للتعلّم</option><option value={14}>تحدّي · خصم أصعب</option></select><p className="caption-2 muted">دي مستويات المحرك، مش تصنيف Elo معتمد.</p><button type="button" className="button primary full" onClick={startGame}>ابدأ المباراة</button></Modal>}
    {resign && <Modal title="تنهي المباراة هنا؟" onClose={() => setResign(false)}><p className="body-3 muted">تقدر تراجع أخطاءك في التمارين. المباراة هتفضل في الرقعة لحد ما تبدأ واحدة جديدة.</p><div className="modal-actions"><button type="button" className="button primary" onClick={() => { setResigned(true); game.current.setHeader('Result', color === 'w' ? '0-1' : '1-0'); setResign(false); }}>أنهي المباراة</button><button type="button" className="button secondary" onClick={() => setResign(false)}>كمّل اللعب</button></div></Modal>}
  </>;
}
