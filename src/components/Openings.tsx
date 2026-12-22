const OpeningExplorer=lazy(()=>import('./OpeningExplorer').then(m=>({default:m.OpeningExplorer})));
import {SectionNav} from './SectionNav';
import {TaskWorkspace} from './TaskWorkspace';
import { saveText } from '../lib/platform';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Chess, type Color } from 'chess.js';
import { ArrowClockwise, BookOpen, CheckCircle, DownloadSimple, FlagCheckered, Lightbulb, MagnifyingGlass, Play, Target, X } from '@phosphor-icons/react';
import { Board } from './Board';
import { checkOpeningMove, openingFen, openings, openingFamily, OPENINGS_SOURCE, type Opening } from '../lib/openings';
import { engine } from '../lib/engine';
import { engineHistory } from '../lib/engine-position';
import { displayScore, scoreValue, playUci } from '../lib/analysis';
import type { Progress } from '../lib/types';

type Mode = 'learn' | 'train';
type Props = { progress: Progress; onComplete: (id: string, mode: Mode, assisted: boolean) => void; ready: boolean; initialId?: string; initialTraining?: boolean };

function MiniBoard({ lesson }: { lesson: Opening }) {
  const game = new Chess(openingFen(lesson, Math.min(8, lesson.steps.length)));
  const ranks = lesson.color === 'w' ? '87654321' : '12345678';
  const files = lesson.color === 'w' ? 'abcdefgh' : 'hgfedcba';
  return <div className="opening-mini-board" dir="ltr" aria-hidden="true">{[...ranks].flatMap(rank => [...files].map(file => {
    const square = (file + rank) as import('chess.js').Square;
    const piece = game.get(square);
    return <span className={(file.charCodeAt(0) - 97 + Number(rank)) % 2 ? 'dark' : 'light'} key={square}>{piece && <img src={`/pieces/${piece.color}${piece.type.toUpperCase()}.svg`} alt="" loading="lazy" />}</span>;
  }))}</div>;
}

export function Openings({ progress, onComplete, ready, initialId, initialTraining }: Props) {
  const [section,setSection]=useState<'courses'|'explorer'>(()=>location.hash.split('/')[1]==='explorer'?'explorer':'courses');
  const sections=<SectionNav label="أقسام الافتتاحيات" value={section} onChange={next=>{setSection(next);location.hash=next==='explorer'?'openings/explorer':'openings';}} items={[{id:'courses',label:'دروس الافتتاحيات'},{id:'explorer',label:'مستكشف الافتتاحيات'}]}/>;
  useEffect(()=>{const change=()=>setSection(location.hash.split('/')[1]==='explorer'?'explorer':'courses');window.addEventListener('hashchange',change);return()=>window.removeEventListener('hashchange',change);},[]);
  const [selected, setSelected] = useState<Opening | null>(() => openings.find(o => o.id === initialId) ?? null);
  const [filter, setFilter] = useState<'all' | Color>('all');
  const [query, setQuery] = useState('');
  const [initialMode, setInitialMode] = useState<Mode>(initialTraining ? 'train' : 'learn');
  const studied = openings.filter(o => progress.openings[o.id]?.studied).length;
  const tested = openings.filter(o => progress.openings[o.id]?.cleanRuns > 0).length;
  const needle = query.trim().toLocaleLowerCase().replace(/[أإآ]/g, 'ا');
  const matches = openings.filter(o => (!o.parent || !!needle) && (filter === 'all' || o.color === filter) && `${o.name} ${o.english} ${o.eco}`.toLocaleLowerCase().replace(/[أإآ]/g, 'ا').includes(needle));
  function open(lesson: Opening, mode: Mode) { setInitialMode(mode); setSelected(lesson); }
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [selected?.id]);

  if(section==='explorer')return <>{sections}<Suspense fallback={<p role="status" className="body-3 muted">بنجهّز شجرة الافتتاحيات…</p>}><OpeningExplorer ready={ready}/></Suspense></>;
  if (selected) return <OpeningLesson key={selected.id} lesson={selected} initialMode={initialMode} progress={progress} onBack={() => setSelected(null)} onComplete={onComplete} ready={ready} onNext={next => open(next, 'learn')} />;

  return <div className="openings-library">{sections}
    <section className="opening-intro"><div className="opening-intro-copy"><span className="eyebrow">البداية مش حفظ وبس</span><h2 className="heading-5">اعرف كل قطعة خارجة ليه.</h2><p className="body-3 muted">شوف الخط نقلة بنقلة، افهم خطة الطرفين، وبعدين جرّبه من غير ما تشوف الحل. كل درس بيغطي فرع محدد من الافتتاح.</p><button type="button" className="button primary" onClick={() => open(openings[0], 'learn')}><BookOpen size={18} />ابدأ بالإيطالي</button></div><div className="opening-intro-stats"><div><strong className="heading-4">{studied}<span> / {openings.length}</span></strong><span className="caption-2 muted">دروس راجعتها</span></div><div><strong className="heading-4">{tested}</strong><span className="caption-2 muted">خطوط لعبتها من غير مساعدة</span></div></div></section>
    <div className="opening-library-tools"><div className="opening-filters" role="group" aria-label="لون الافتتاح">{([{ id: 'all', label: 'كل الافتتاحيات' }, { id: 'w', label: 'بالأبيض' }, { id: 'b', label: 'بالأسود' }] as const).map(f => <button type="button" key={f.id} className={filter === f.id ? 'active' : ''} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>)}</div><label className="opening-search"><MagnifyingGlass size={18} /><span className="sr-only">ابحث عن افتتاح</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="اسم الافتتاح أو رمزه" /></label></div>
    <section className="opening-cards" aria-label="مكتبة الافتتاحيات">{matches.map(lesson => {
      const record = progress.openings[lesson.id];
      return <article className="opening-card" key={lesson.id}>
        <div className="opening-card-top"><span className="opening-color"><img src={`/pieces/${lesson.color}K.svg`} alt="" />{lesson.color === 'w' ? 'بالأبيض' : 'بالأسود'}</span><span className="caption-2 muted">{lesson.eco} · {lesson.level}</span></div>
        <div className="opening-card-body"><div><h3 className="heading-5">{lesson.name}</h3><span className="opening-english" lang="en" dir="ltr">{lesson.english}</span></div><MiniBoard lesson={lesson} /></div>
        <p className="body-6 muted">{lesson.summary}</p>
        <div className="opening-card-meta"><span className="caption-2 muted">{lesson.steps.filter(s => s.color === lesson.color).length} نقلات · {openingFamily(lesson).length} خطوط متاحة</span>{record?.cleanRuns ? <span className="opening-completed"><CheckCircle size={16} />اتدرّبت عليه</span> : record?.studied ? <span className="opening-completed"><CheckCircle size={16} />راجعت الدرس</span> : <span className="caption-2 muted">لسه جديد</span>}</div>
        <div className="opening-card-actions"><button type="button" className="button secondary" onClick={() => open(lesson, 'learn')}><BookOpen size={18} />افهم الافتتاح</button><button type="button" className="text-button" onClick={() => open(lesson, 'train')}><Target size={18} />اختبر نفسك</button></div>
      </article>;
    })}</section>
    {!matches.length && <section className="opening-no-results"><MagnifyingGlass size={32} /><h2 className="heading-5">مفيش افتتاح بالبحث ده.</h2><p className="body-3 muted">جرّب اسم بالعربي أو بالإنجليزي، أو ارجع للمكتبة كلها.</p><button type="button" className="button secondary" onClick={() => { setQuery(''); setFilter('all'); }}>اعرض كل الافتتاحيات</button></section>}
    <p className="caption-2 muted opening-source">أسماء الافتتاحيات وخطوطها المرجعية من <a href={OPENINGS_SOURCE} target="_blank" rel="noreferrer">قاعدة Lichess المفتوحة</a>. الشرح والتكملات التعليمية خاصة بالدروس.</p>
  </div>;
}

function OpeningLesson({ lesson, initialMode, progress, onBack, onComplete, ready, onNext }: { lesson: Opening; initialMode: Mode; progress: Progress; onBack: () => void; onComplete: Props['onComplete']; ready: boolean; onNext: (lesson: Opening) => void }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [ply, setPly] = useState(0);
  const [orientation, setOrientation] = useState<Color>(lesson.color);
  const [run, setRun] = useState(0);
  const [assisted, setAssisted] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [hint, setHint] = useState<string>();
  const [feedback, setFeedback] = useState('');
  const [deviation, setDeviation] = useState<string | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState('');
  const completed = useRef(false);
  const assistedRef = useRef(false);
  const analysis = useRef<AbortController | null>(null);
  const step = lesson.steps[ply];
  const previous = lesson.steps[ply - 1];
  const done = ply === lesson.steps.length;
  const opponentTurn = mode === 'train' && !done && step.color !== lesson.color;
  const nextLesson = openings[(openings.findIndex(o => o.id === lesson.id) + 1) % openings.length];
  const record = progress.openings[lesson.id];

  useEffect(() => () => analysis.current?.abort(), []);
  useEffect(() => {
    if (!opponentTurn) return;
    const timer = setTimeout(() => { setPly(p => p + 1); setHint(undefined); setFeedback(''); setDeviation(null); setEvaluation(''); }, 650);
    return () => clearTimeout(timer);
  }, [ply, mode, run, opponentTurn]);
  useEffect(() => {
    if (done && !completed.current) { completed.current = true; onComplete(lesson.id, mode, assistedRef.current); }
  }, [done, lesson.id, mode, onComplete]);

  function cancelEvaluation() { analysis.current?.abort(); analysis.current = null; setEvaluating(false); setEvaluation(''); }
  function restart(nextMode: Mode) {
    cancelEvaluation(); completed.current = false; assistedRef.current = false; setMode(nextMode); setPly(0); setMistakes(0); setAssisted(false); setHint(undefined); setFeedback(''); setDeviation(null); setRun(value => value + 1);
  }
  function navigate(p: number) { cancelEvaluation(); setPly(p); setHint(undefined); setFeedback(''); setDeviation(null); }
  function move(move: string) {
    if (mode !== 'train' || done || opponentTurn || evaluating) return;
    const result = checkOpeningMove(lesson, ply, move);
    if (result.kind === 'illegal') return;
    cancelEvaluation();
    if (result.kind === 'correct') { setPly(p => p + 1); setHint(undefined); setDeviation(null); setFeedback('بالضبط. دي النقلة اللي بتخدم فكرة الخط هنا.'); }
    else { assistedRef.current = true; setAssisted(true); setMistakes(m => m + 1); setDeviation(move); setFeedback(`نقلة ${result.san} قانونية، لكنها خارج خط الدرس. ده مش معناه إنها غلطة. جرّب تفتكر خطة الافتتاح.`); }
  }
  function getHint(showMove = false) {
    if (!step || opponentTurn || done || evaluating) return;
    assistedRef.current = true; setAssisted(true); setHint(step.uci); setDeviation(null); setEvaluation('');
    setFeedback(showMove ? `نقلة الخط هنا هي ${step.san}. جرّب تلعبها بنفسك على الرقعة.` : 'ركّز على القطعة المظللة، وفكّر في دورها في خطة الافتتاح.');
  }
  async function evaluateDeviation() {
    if (!deviation || !ready || evaluating || done) return;
    analysis.current?.abort(); const controller = new AbortController(); analysis.current = controller;
    const fen = openingFen(lesson, ply); setEvaluating(true); setEvaluation('');
    try {
      const game = new Chess(lesson.steps[0].before);
      lesson.steps.slice(0, ply).forEach(step => playUci(game, step.uci));
      const history = engineHistory(game);
      const best = await engine.search(fen, { nodes: 60000, signal: controller.signal, history });
      const actual = best.move === deviation ? best : await engine.search(fen, { nodes: 60000, move: deviation, signal: controller.signal, history });
      if (controller.signal.aborted) return;
      const loss = Math.max(0, scoreValue(best.score) - scoreValue(actual.score));
      setEvaluation(`${loss < 60 ? 'نقلتك قريبة من اختيار المحرك في البحث ده.' : 'المحرك لقى بديلًا أقوى في البحث ده.'} تقييم الموقف بعد اختيارك: ${displayScore(actual.score, step.color)} من منظور الأبيض. التدريب هنا بيختبر خط الدرس تحديدًا.`);
    } catch (error) { if (!controller.signal.aborted) setEvaluation(error instanceof Error ? error.message : 'تعذّر تحليل النقلة. تقدر تكمل الدرس.'); }
    finally { if (!controller.signal.aborted) setEvaluating(false); }
  }
  function exportLine() {
    const game = new Chess();
    game.setHeader('Event', lesson.english);
    game.setHeader('White', 'Opening lesson');
    game.setHeader('Black', 'Naqlah');
    for (const s of lesson.steps) { game.move(s.san); game.setComment(s.note); }
    saveText(game.pgn(), `naqlah-${lesson.id}.pgn`, 'application/x-chess-pgn');
  }

  return <div className="opening-lesson">
    <div className="opening-lesson-top"><button type="button" className="text-button" onClick={onBack}><X size={18} />مكتبة الافتتاحيات</button><button type="button" className="text-button" onClick={exportLine}><DownloadSimple size={18} />نزّل الخط PGN</button></div>
    <div className="opening-lesson-heading"><div><span className="eyebrow">{lesson.eco} · {lesson.color === 'w' ? 'هتلعب بالأبيض' : 'هتلعب بالأسود'}</span><h2 className="heading-4">{lesson.name}</h2><p className="body-6 muted">{lesson.summary}</p></div><div className="opening-mode" role="group" aria-label="طريقة التعلّم"><button type="button" className={mode === 'learn' ? 'active' : ''} aria-pressed={mode === 'learn'} onClick={() => restart('learn')}><BookOpen size={18} />افهم الخط</button><button type="button" className={mode === 'train' ? 'active' : ''} aria-pressed={mode === 'train'} onClick={() => restart('train')}><Target size={18} />اختبر نفسك</button></div></div>
    {openingFamily(lesson).length > 1 && <div className="opening-branches" role="group" aria-label="فروع الافتتاح">{openingFamily(lesson).map(b => <button type="button" key={b.id} aria-pressed={b.id === lesson.id} className={b.id === lesson.id ? 'active' : ''} onClick={() => onNext(b)}>{b.branchLabel ?? 'الخط الأساسي'}</button>)}</div>}
    <TaskWorkspace className="opening-lesson-grid" label="الشرح والنقلات" attention={done} focusKey={lesson.id}>
      <section className="opening-board-column" aria-label="رقعة درس الافتتاح">
        <div className="opening-board-status"><span className="title-4">{done ? 'وصلت لنهاية الخط' : mode === 'learn' ? 'الشرح خطوة بخطوة' : opponentTurn ? 'رد الخصم في الخط…' : 'دورك. افتكر الفكرة.'}</span><span className="caption-2 muted"><bdi dir="ltr">{ply} / {lesson.steps.length}</bdi> نصف نقلة</span></div>
        <div className="opening-progress-track" role="progressbar" aria-label="تقدم خط الافتتاح" aria-valuenow={ply} aria-valuemin={0} aria-valuemax={lesson.steps.length}><span style={{ transform: `scaleX(${ply / lesson.steps.length})` }} /></div>
        <Board fen={openingFen(lesson, ply)} orientation={orientation} onMove={move} disabled={mode === 'learn' || done || opponentTurn || evaluating} lastMove={previous?.uci} hint={hint} onFlip={() => setOrientation(c => c === 'w' ? 'b' : 'w')}
          onPrevious={mode === 'learn' ? () => navigate(Math.max(0, ply - 1)) : undefined} onNext={mode === 'learn' ? () => navigate(Math.min(lesson.steps.length, ply + 1)) : undefined} canPrevious={ply > 0} canNext={!done}>
          {mode === 'learn' ? 'راجع النقلات بالأسهم، أو افتح نقلة من السجل.' : opponentTurn ? 'الخصم بيرد بالنقلة المحددة في الدرس.' : done ? 'راجع الفكرة، وبعدين اختبر نفسك من جديد.' : 'اختار القطعة وبعدين مربع الوصول.'}
        </Board>
        {mode === 'learn' && <div className="opening-learn-controls"><button type="button" className="button primary" disabled={done} onClick={() => navigate(ply + 1)}><Play size={18} weight="fill" />النقلة الجاية</button><button type="button" className="button secondary" onClick={() => restart('train')}><Target size={18} />جرّب من غير شرح</button></div>}
        {mode === 'train' && !done && <div className="opening-train-controls"><button type="button" className="button secondary" onClick={() => getHint()} disabled={opponentTurn || evaluating}><Lightbulb size={18} />تلميح للفكرة</button><button type="button" className="text-button" onClick={() => getHint(true)} disabled={opponentTurn || evaluating}>اعرض النقلة</button><button type="button" className="icon-button" onClick={() => restart('train')} aria-label="أعد تدريب الافتتاح"><ArrowClockwise size={20} /></button></div>}
        {(feedback || evaluating || evaluation) && <div className={`opening-feedback ${deviation ? 'deviation' : ''}`} aria-live="polite"><p className="body-6">{feedback}</p>{deviation && <button type="button" className="text-button accent-text" disabled={!ready || evaluating} onClick={() => void evaluateDeviation()}>{evaluating ? 'بنحلّل نقلتك…' : 'قيّم نقلتي بـ Stockfish'}</button>}{evaluation && <p className="body-6 muted opening-evaluation">{evaluation}</p>}</div>}

      </section>
      <aside className="opening-lesson-side">
        {done ? <section className="opening-finish"><div className="icon-tile accent"><FlagCheckered size={26} /></div><h3 className="heading-5">{mode === 'learn' ? 'فهمت شكل الخط.' : assisted ? 'وصلت للنهاية. ثبّت الفكرة.' : 'لعبت الخط من غير مساعدة.'}</h3><p className="body-3 muted">{lesson.takeaway}</p>{mode === 'train' && <p className="body-6 muted">{assisted ? `استخدمت مساعدة أو خرجت عن الخط. المحاولات خارجه: ${mistakes}. المراجعة دي مسجّلة كتدريب بمساعدة.` : 'اتسجلت مراجعة مستقلة في تقدمك. ده اختبار للخط ده، مش لإتقان الافتتاح بكل فروعه.'}</p>}<button type="button" className="button primary full" onClick={() => restart('train')}>{mode === 'learn' ? 'اختبر نفسك دلوقتي' : 'جرّب الخط تاني'}</button><button type="button" className="button secondary full" onClick={() => onNext(nextLesson)}>افتح {nextLesson.name}</button></section> : <section className="opening-explanation-card"><header className="card-heading"><div className="icon-tile accent"><BookOpen size={24} /></div><div><h3 className="title-2">الفكرة ورا النقلة</h3><span className="caption-2 muted">{mode === 'train' ? 'الشرح بعد ما تلعب' : 'افهم دور الطرفين'}</span></div></header><div className="opening-step-explanation">{previous ? <><span className="opening-last-move"><span className="caption-2 muted">{previous.color === lesson.color ? 'نقلتك في الخط' : 'رد الخصم'}</span><strong className="notation">{previous.san}</strong></span><p className="body-3">{previous.note}</p></> : <><h4 className="heading-5">ابدأ من الفكرة.</h4><p className="body-3 muted">{mode === 'learn' ? 'اضغط «النقلة الجاية» وشوف كل قطعة بتتحرك ليه. تقدر ترجع لأي موقف وتراجعه.' : `هتلعب بـ${lesson.color === 'w' ? 'الأبيض' : 'الأسود'}. افتكر أول نقلة في ${lesson.name}، والخصم هيرد تلقائيًا من الخط.`}</p></>}</div>{mode === 'train' && assisted && <p className="opening-assisted caption-2">المحاولة الحالية بمساعدة</p>}</section>}
        <section className="opening-move-list"><header><h3 className="title-3">نقلات الخط</h3><span className="caption-2 muted">{mode === 'train' ? 'اللي لعبته بس ظاهر هنا' : 'اختار نقلة لمراجعة فكرتها'}</span></header><div className="opening-notation" dir="ltr">{lesson.steps.map((s, index) => {
          if (mode === 'train' && index >= ply) return null;
          return <span className="opening-notation-item" key={index}>{index % 2 === 0 && <span className="caption-2 muted">{Math.floor(index / 2) + 1}.</span>}<button type="button" className={ply === index + 1 ? 'active' : ''} disabled={mode === 'train'} onClick={() => navigate(index + 1)}>{s.san}</button></span>;
        })}{mode === 'train' && !ply && <p className="body-6 muted" dir="rtl">النقلات هتظهر بعد ما تلعبها.</p>}</div></section>
        <section className="opening-plan"><span className="eyebrow">خطة الافتتاح</span><h3 className="title-2">٣ أفكار تاخدهم معاك</h3><ul>{lesson.plans.map(plan => <li className="body-6 muted" key={plan}>{plan}</li>)}</ul></section>
        <section className="opening-watch"><span className="eyebrow">خد بالك</span><p className="body-6">{lesson.watch}</p></section>
        <details className="opening-reference"><summary className="caption-2">عن خط الدرس ومصدره</summary><p className="body-6 muted">الدرس بيعلم فرعًا واحدًا، والخصم هنا بيرد من الخط المحدد. التدريب مش مباراة حرة، ومش بيعتبر أي نقلة خارجه غلطة.</p><p className="caption-2 muted">ده الخط المرجعي لتسمية الافتتاح؛ باقي النقلات تكملة تعليمية.</p><p className="notation caption-2" dir="ltr">{lesson.sourcePgn}</p><a href={`${OPENINGS_SOURCE.replace('/tree/', '/blob/')}/${lesson.sourceFile}.tsv`} target="_blank" rel="noreferrer" className="text-button accent-text">مرجع Lichess</a>{record && <p className="caption-2 muted">مراجعات تدريب مكتملة: {record.attempts} · منها {record.cleanRuns} من غير مساعدة.</p>}</details>
      </aside>
    </TaskWorkspace>
  </div>;
}
