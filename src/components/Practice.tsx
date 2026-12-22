import {TaskWorkspace} from './TaskWorkspace';
import { useEffect, useRef, useState } from 'react';
import { Chess, type Color } from 'chess.js';
import { ArrowClockwise, CheckCircle, Clock, Lightbulb, Target, Trophy } from '@phosphor-icons/react';
import { Board } from './Board';
import { engine } from '../lib/engine';
import { engineHistory } from '../lib/engine-position';
import { detectMotif, lineToSan, playUci, sanFor } from '../lib/analysis';
import { allPuzzles, orderedPuzzles } from '../lib/progress';
import { previousPracticeHelp } from '../lib/practice-evidence';
import { evaluateTrainingMoves, trustedTrainingSearch } from '../lib/training-analysis';
import { checkGeneratedAttempt } from '../lib/puzzle-quality';
import type { Progress, Puzzle } from '../lib/types';
import { distinctSuccesses, nextTransfer, puzzleTheme, themeNames, transferPuzzles, puzzleSource } from '../lib/transfer';
import { skillNames } from '../lib/types';

export function Practice({ progress, onAttempt, ready, initialId }: { initialId?: string; progress: Progress; onAttempt: (puzzle: Puzzle, correct: boolean, assisted: boolean) => void; ready: boolean }) {
  const [puzzle, setPuzzle] = useState<Puzzle>(() => allPuzzles(progress).find(p => p.id === initialId) ?? orderedPuzzles(progress)[0]);
  const [decisions, setDecisions] = useState(0);
  const [playedLine, setPlayedLine] = useState<string[]>([]);
  const [lineFen, setLineFen] = useState(puzzle.fen);
  const [fen, setFen] = useState(puzzle.fen);
  const [orientation, setOrientation] = useState<Color>(new Chess(puzzle.fen).turn());
  const [status, setStatus] = useState<'idle' | 'checking' | 'correct' | 'wrong' | 'revealed'>('idle');
  const [assisted, setAssisted] = useState(() => previousPracticeHelp(progress, puzzle.fen, Date.now(), puzzle.id));
  const [hint, setHint] = useState<string>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [solution, setSolution] = useState<string>(puzzle.solution);
  const [variation, setVariation] = useState<string[]>(puzzle.line);
  const [stability, setStability] = useState(true);
  const [checked, setChecked] = useState(false);
  const attempts = useRef(0);
  const counted = useRef(false);
  const submitting = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const all = allPuzzles(progress);
  const solved = Object.values(progress.schedules).filter(s => s.successes > 0).length;
  const due = all.filter(p => !progress.schedules[p.id] || progress.schedules[p.id].due <= Date.now()).length;
  const theme=puzzleTheme(puzzle);
  const related=nextTransfer(progress,puzzle);
  const done = status === 'correct' || status === 'revealed';

  useEffect(() => () => controller.current?.abort(), []);
  function choose(next: Puzzle) {
    controller.current?.abort(); submitting.current = false;
    setDecisions(0); setPlayedLine([]); setLineFen(next.fen);
    setPuzzle(next); setFen(next.fen); setOrientation(new Chess(next.fen).turn()); setStatus('idle'); setAssisted(previousPracticeHelp(progress, next.fen, Date.now(), next.id)); setHint(undefined); setMessage(''); setError(''); setSolution(next.solution); setVariation(next.line); setStability(true); setChecked(false); attempts.current = 0; counted.current = false;
  }
  function finish(correct: boolean, assistance: boolean) {
    if (!counted.current) { counted.current = true; onAttempt(puzzle, correct, assistance); }
  }
  function currentPosition() {
    const game = new Chess(puzzle.fen);playedLine.forEach(san => game.move(san));return game;
  }
  async function attempt(move: string) {
    if (!ready || submitting.current || status === 'checking' || done) return;
    controller.current?.abort(); controller.current = new AbortController(); const signal = controller.current.signal;
    submitting.current = true; setStatus('checking'); setError(''); setMessage('');
    try {
      let bestMove = solution;
      let pv = variation;
      // Re-analyse saved/generated tasks rather than treating one stored move as the only truth.
      const position = currentPosition();
      const options={ nodes: 160000, signal, history: engineHistory(position) };
      const { best, actual: [actual], losses: [loss] } = puzzle.source==='game'?await checkGeneratedAttempt(engine,puzzle,fen,move,options):await evaluateTrainingMoves(engine.search.bind(engine), fen, [move], options);
      if (signal.aborted) return;
      bestMove = best.move; pv = best.pv; setSolution(bestMove); setVariation(pv); setLineFen(fen); setChecked(true);
      const correct = loss <= 30;
      setStability(best.score.kind !== 'mate' || actual.score.kind === 'mate');
      if (correct) {
        const game = position; const played = playUci(game, move);
        const count = decisions + 1;
        setDecisions(count); setHint(undefined);
        const log = [...playedLine, played.san];
        if (count < (puzzle.decisions ?? 1) && !game.isGameOver()) {
          setFen(game.fen()); setMessage('قرار قوي. المحرك بيحسب رد الخصم؛ بعدها كمّل أنت.');
          const reply = await trustedTrainingSearch(engine.search.bind(engine), game.fen(), { nodes: 160000, signal, history: engineHistory(game) });
          if (signal.aborted) return;
          log.push(playUci(game, reply.move).san);
          setFen(game.fen()); setPlayedLine(log);
          if (!game.isGameOver()) { setStatus('idle'); setMessage(`كمّل الحساب. خلصت ${count} من ${puzzle.decisions} قرارات.`); return; }
        }
        setFen(game.fen()); setPlayedLine(log);
        setStatus('correct'); setMessage(attempts.current || assisted ? 'وصلت للحل. هنرجع للموقف قريب عشان تثبت الفكرة من غير مساعدة.' : 'نقلة قوية. المراجعة الجاية اتحددت حسب سجلّك في التمرين.');
        finish(true, assisted || attempts.current > 0);
      } else {
        attempts.current += 1; finish(false, assisted); setStatus('wrong'); setMessage('فيه بديل أقوى. جرّب تحسب رد الخصم، وابدأ بالكش والأخذ والتهديد.');
      }
    } catch (e) { if (!signal.aborted) { setFen(fen); setDecisions(decisions); setPlayedLine(playedLine); setStatus('idle'); setError(e instanceof Error ? e.message : 'تعذّر التحقق من النقلة.'); } }
    finally { if (!signal.aborted) submitting.current = false; }
  }
  async function reveal() {
    if (!ready || status === 'checking' || done) return;
    controller.current?.abort(); controller.current = new AbortController(); const signal = controller.current.signal;
    setStatus('checking'); setError('');
    try {
      const best = await engine.search(fen, { nodes: 160000, signal, history: engineHistory(currentPosition()) });
      if (signal.aborted) return;
      setSolution(best.move); setVariation(best.pv); setLineFen(fen); setChecked(true); setAssisted(true); setStatus('revealed');
      setMessage('راجع الفكرة. التمرين هيرجع بعد ١٠ دقايق، وفتح الحل مش بيتحسب إتقان.');
      const game = new Chess(fen); playUci(game, best.move); setFen(game.fen()); finish(false, true);
    } catch (e) { if (!signal.aborted) { setStatus('idle'); setError(e instanceof Error ? e.message : 'تعذّر عرض الحل.'); } }
  }
  async function getHint() {
    if (!ready || status === 'checking' || done) return;
    controller.current?.abort(); controller.current = new AbortController(); const signal = controller.current.signal;
    setStatus('checking');
    try {
      const best = await engine.search(fen, { nodes: 100000, signal, history: engineHistory(currentPosition()) });
      if (signal.aborted) return;
      setSolution(best.move); setVariation(best.pv); setAssisted(true); finish(false, true); setHint(best.move); setStatus('idle'); setMessage('ركّز على القطعة المظللة. لسه عليك تختار مربع الوصول.');
    } catch (e) { if (!signal.aborted) { setStatus('idle'); setError(e instanceof Error ? e.message : 'تعذّر عرض التلميح.'); } }
  }
  function nextPuzzle() {
    const next = orderedPuzzles(progress).find(p => p.id !== puzzle.id) ?? puzzle; choose(next);
  }

  return <TaskWorkspace className="practice-layout" label="التلميحات والتمارين" attention={done||status==='wrong'} focusKey={puzzle.id}>
    <section className="practice-board-column">
      <div className="practice-heading"><div><span className="eyebrow">{puzzle.source === 'game' ? 'من نقلاتك أنت' : 'تمرين تأسيسي'}</span><h2 className="heading-5">{puzzle.title}</h2></div><span className="skill-chip">{skillNames[puzzle.skill]}</span></div>
      <p className="body-3 muted puzzle-description">{puzzle.description}</p>{(puzzle.decisions ?? 1) > 1 && <div className="sequence-status"><span>تدريب متسلسل · {decisions} / {puzzle.decisions} قرارات</span><span dir="ltr">{playedLine.join(' · ')}</span></div>}
      <Board allowExplore={done} exploreReady={true} fen={fen} orientation={orientation} onMove={move => void attempt(move)} disabled={!ready || status === 'checking' || done} hint={hint} onFlip={() => setOrientation(o => o === 'w' ? 'b' : 'w')}>{status === 'checking' ? 'بنتحقق من نقلتك…' : done ? 'خلصت الموقف. راجع الفكرة أو جرّب تمرين تاني.' : `${new Chess(fen).turn() === 'w' ? 'الأبيض' : 'الأسود'} يلعب. دور على نقلة قوية.`}</Board>
      {!done&&<div className="game-actions"><button type="button" className="button secondary" onClick={() => void getHint()} disabled={!ready || status === 'checking'}><Lightbulb size={18} />تلميح</button><button type="button" className="text-button" onClick={() => void reveal()} disabled={!ready || status === 'checking'}>اعرض الحل</button></div>}

    </section>
    <aside className="practice-side">
      <a className="button secondary" href="#practice/levels">اختار مستوى الألغاز</a>
      {done&&<div className="game-actions"><button type="button" className="button primary" onClick={nextPuzzle}>التمرين اللي بعده</button><button type="button" className="button secondary" onClick={() => choose(puzzle)}>أعد التمرين من البداية</button></div>}
      {message && <div className={`puzzle-feedback ${status === 'correct' ? 'success' : status === 'wrong' ? 'warning' : ''}`} aria-live="polite">{status === 'correct' ? <CheckCircle size={24} /> : <Lightbulb size={24} />}<p className="body-3">{message}</p></div>}
      {error && <p className="error-message" role="alert">{error}</p>}
      {done && related && <section className="transfer-prompt course-card"><span className="eyebrow">نفس الفكرة في موقف مختلف</span><h3 className="heading-5">اختبر الفهم في رقعة جديدة.</h3><p className="body-3 muted">{theme&&themeNames[theme]}: نجحت من غير مساعدة في {theme?distinctSuccesses(progress,theme):0} من {transferPuzzles.filter(p=>p.theme===theme).length} مواقف متنوعة. إعادة نفس الموقف لا تزود العدد.</p><button type="button" className="button primary" onClick={()=>choose(related)}>{progress.schedules[related.id]?'راجع نفس الفكرة في موقف تاني':'جرّب نفس الفكرة في موقف جديد'}</button></section>}
      {done && checked && <section className="explanation practice-explanation"><span className="eyebrow">ليه النقلة دي؟</span><h3 className="title-2">{detectMotif(lineFen, variation).title}</h3><p className="body-3 muted">{detectMotif(lineFen, variation).explanation}</p><div className="solution-move"><span className="caption-2 muted">اختيار المحرك</span><strong className="notation">{sanFor(lineFen, solution)}</strong></div><div className="variation" dir="ltr">{lineToSan(lineFen, variation, 6).map((san, i) => <button type="button" key={i} onClick={() => { const game = new Chess(lineFen); for (const m of variation.slice(0, i + 1)) playUci(game, m); setFen(game.fen()); }}>{san}</button>)}</div>{!stability && <span className="caption-2 muted">التقييم حساس لعمق البحث. راجع الخط كاملًا.</span>}</section>}
      <div className="practice-summary"><div className="icon-tile accent"><Target size={24} /></div><h2 className="heading-5">تدريب على مقاسك.</h2><p className="body-3 muted">المواقف الأضعف والمراجعات المستحقة بتظهر الأول. الحل من غير تلميح يبعد ميعاد المراجعة.</p><div className="practice-counts"><div><strong>{due}</strong><span className="caption-2 muted">جاهز للمراجعة</span></div><div><strong>{solved}</strong><span className="caption-2 muted">اتحل من غير مساعدة</span></div></div></div>
      {puzzleSource(puzzle.id)&&<p className="body-6 muted"><a href={puzzleSource(puzzle.id)} target="_blank" rel="noreferrer">مصدر الموقف: Lichess · CC0</a></p>}
      <section className="course-card"><h3 className="title-2">مواقف متنوعة لنفس المهارة</h3><p className="body-6 muted">اختار فكرة وجرّبها بقطع وترتيب ودور مختلفين.</p><div className="transfer-topics">{(['fork','safety','ladder','promotion'] as const).map(t=><button type="button" className="quiz-choice" key={t} onClick={()=>choose(transferPuzzles.filter(p=>p.theme===t).sort((a,b)=>Number(!!progress.schedules[a.id])-Number(!!progress.schedules[b.id]))[0])}>{themeNames[t]} · {distinctSuccesses(progress,t)} / {transferPuzzles.filter(p=>p.theme===t).length}</button>)}</div></section>
      <section className="puzzle-library"><header><h3 className="title-3">مكتبة تمارينك</h3><span className="caption-2 muted">{all.length} مواقف</span></header>{orderedPuzzles(progress).map(p => { const schedule = progress.schedules[p.id]; const waiting = schedule && schedule.due > Date.now(); return <button type="button" key={p.id} className={`puzzle-item ${p.id === puzzle.id ? 'active' : ''}`} onClick={() => choose(p)}><span className="puzzle-item-icon">{schedule?.successes ? <CheckCircle size={20} /> : p.source === 'game' ? <ArrowClockwise size={20} /> : <Target size={20} />}</span><span><strong className="title-4">{p.title}</strong><span className="caption-2 muted">{p.source === 'game' ? 'من لعبك' : skillNames[p.skill]}{(p.decisions ?? 1) > 1 ? ' · متسلسل' : ''}{waiting ? ' · مراجعة لاحقًا' : ' · جاهز'}</span></span></button>; })}</section>
      <p className="caption-2 muted library-note"><Clock size={16} />تقدر تراجع أي موقف بدري، لكن الأفضل تبدأ بالمستحق.</p>
    </aside>
  </TaskWorkspace>;
}
