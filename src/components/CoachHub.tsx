import {TaskWorkspace} from './TaskWorkspace';
import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Brain, CheckCircle, Lightbulb, Target } from '@phosphor-icons/react';
import { Board } from './Board';
import {SectionNav} from './SectionNav';
import { CoachInsights } from './CoachInsights';
import { CoachExplorer } from './CoachExplorer';
import { engine } from '../lib/engine';
import { detectMotif, lineToSan, playUci, sanFor } from '../lib/analysis';
import { assessCoach, coachHint, coachProfile, coachSession, focusNames, gameLesson, independentCoach, type CoachTask } from '../lib/coach';
import { skillNames, type CoachAttempt, type CoachFocus, type EngineLine, type Progress } from '../lib/types';

export function CoachHub({ progress, ready, initialId, onSave, onHelp, onOpening, onDefense }: { onOpening: (id: string) => void; onDefense: (id: string) => void; onHelp: (id: string, level: number) => void; progress: Progress; ready: boolean; initialId?: string; onSave: (a: CoachAttempt) => void }) {
  const [section,setSection]=useState<'profile'|'weekly'|'openings'|'defense'>('profile');
  const [tasks, setTasks] = useState<CoachTask[] | null>(() => initialId !== undefined ? coachSession(progress, initialId) : null);
  const [index, setIndex] = useState(0);
  const profile = coachProfile(progress);
  const lesson = gameLesson(progress.reviews.slice(-30));
  if (tasks) return <section className="coach-hub" aria-label="جلسة المدرب"><header className="learning-section-heading"><div><span className="eyebrow">مدرّبك الشخصي</span><h2 className="heading-5">{index < tasks.length ? <>جلسة المدرب · <bdi dir="ltr">{index + 1} / {tasks.length}</bdi></> : 'خلصت جلسة المدرب'}</h2></div><button type="button" className="text-button" onClick={() => { setTasks(null); setIndex(0); }}>ارجع لملف المدرب</button></header>{index < tasks.length ? <CoachExercise key={`${index}-${tasks[index].puzzle.id}`} task={tasks[index]} ready={ready} onHelp={onHelp} onSave={onSave} onNext={() => setIndex(i => i + 1)} /> : <div className="coach-finish"><CheckCircle size={32} aria-hidden="true" /><p className="body-3">قراراتك اتحفظت في ملفك. الحل بمساعدة يفضل مراجعة، والحل المستقل في موقف مختلف دليل إضافي على الفهم.</p><button type="button" className="button primary" onClick={() => { setTasks(null); setIndex(0); }}>شوف ملفي بعد الجلسة</button></div>}</section>;
  return <section className="coach-hub" aria-label="ملف المدرب الشخصي">
    <SectionNav label="أقسام مدربي" value={section} onChange={setSection} items={[{id:'profile',label:'جلستي'},{id:'weekly',label:'تقرير الأسبوع'},{id:'openings',label:'افتتاحياتي'},{id:'defense',label:'معمل الدفاع'}]}/>
    {section==='profile'?<>    <header className="coach-home-heading"><div className="icon-tile accent"><Brain size={28} aria-hidden="true" /></div><div><span className="eyebrow">خطوتك الجاية مع مدرّبك</span><h2 className="heading-4">نفهم قرارك، ونبني عليه.</h2><p className="body-3 muted">جلسة من موقف وموقف مشابه، حوالي ١٠ دقايق حسب تفكيرك. تختار بديلين وتتوقع الرد، وبعدها نراجع الحساب سوا.</p></div></header>
    <button type="button" className="button primary" disabled={!ready} onClick={() => { setTasks(coachSession(progress)); setIndex(0); }}><Target size={20} aria-hidden="true" />ابدأ جلستي مع المدرب</button>
    <div className="coach-overview"><div><span className="caption-2 muted">تركيزك الحالي</span><strong className="title-2">{skillNames[profile.skill]}</strong><p className="body-6 muted">{profile.observations < 3 ? 'لسه بنجمع أدلة. الاختيار مبدئي من اختبارك وسجل التدريب المتاح.' : 'الاختيار بيجمع نتائج اختباراتك ومحاولات التدريب، والمواقف المستحقة من لعبك لها الأولوية.'}</p></div><div><strong className="heading-5">{profile.independent}</strong><span className="body-6 muted">مواقف مختلفة اتحلت باستقلال في جلسات المدرب</span></div><div><strong className="heading-5"><bdi dir="ltr">{profile.helped} / {profile.recent}</bdi></strong><span className="body-6 muted">قرارات بمساعدة في آخر {profile.recent} محاولة مكتملة</span></div></div>

    {lesson && <article className="coach-lesson"><span className="eyebrow">درس من آخر {lesson.total} نقلة محفوظة</span><h3 className="title-2">{lesson.title}</h3><p className="body-6 muted">الفكرة ظهرت كبديل أقوى في {lesson.count} مواقف مستقرة التحليل. {lesson.advice}</p><button type="button" className="text-button accent-text" onClick={() => { setTasks(coachSession(progress, lesson.puzzleId)); setIndex(0); }}>راجع قرارًا من لعبي</button></article>}

    <details className="coach-profile"><summary className="title-3">الأدلة وراء خطة مدرّبك</summary><p className="body-6 muted">في آخر {profile.recent} محاولة مكتملة: {profile.predicted} توقعًا لرد الخصم، منها {profile.missedReply} توقعًا كان أضعف من رد المحرك. ده وصف للإجابات، مش تشخيص لطريقة تفكيرك أو تصنيف Elo.</p><div className="coach-skill-list">{profile.evidence.map(e => <div key={e.skill}><strong className="title-4">{skillNames[e.skill]}</strong><span className="body-6 muted">تقدير تدريبي {e.estimate}٪ · {e.attempts} محاولة تطبيق مسجلة</span></div>)}</div><p className="caption-2 muted">التلميحات وإعادة نفس الموقف في نفس اليوم لا ترفع سجل الإتقان. كل البيانات والتحليل على جهازك.</p></details></>:<>    <CoachInsights section={section} progress={progress} ready={ready} onOpening={onOpening} onDefense={onDefense} onTrain={id=>{setTasks(coachSession(progress,id));setIndex(0);}} /></>}
  </section>;
}

function CoachExercise({ task, ready, onSave, onNext, onHelp }: { onHelp: (id: string, level: number) => void; task: CoachTask; ready: boolean; onSave: (a: CoachAttempt) => void; onNext: () => void }) {
  const root = task.puzzle.fen;
  const [candidates, setCandidates] = useState<string[]>([]);
  const [focus, setFocus] = useState<CoachFocus | ''>('');
  const [played, setPlayed] = useState<string | null>(null);
  const [prediction, setPrediction] = useState<string | null>(null);
  const [hintLevel, setHintLevel] = useState(task.assistance);
  const [hint, setHint] = useState<{ text: string; move?: string } | null>(task.assistance ? {text:'سبق استخدمت مساعدة في الموقف ده النهارده. تقدر تحلّه تاني، وهنفضل نسجّله بمساعدة.'} : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [outcome, setOutcome] = useState<Awaited<ReturnType<typeof assessCoach>> | null>(null);
  const [exploring, setExploring] = useState(false);
  const [view, setView] = useState(root);
  const controller = useRef<AbortController | null>(null);
  const running = useRef(false);
  const saved = useRef(false);
  const cachedBest = useRef<EngineLine | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const after = new Chess(root); if (played) playUci(after, played);
  const finished = !!played && after.isGameOver();
  const enough = candidates.length >= Math.min(2, new Chess(root).moves().length);
  const fen = outcome ? view : played ? after.fen() : root;
  async function help(reveal = false) {
    if (running.current || outcome) return;
    const level = reveal ? 4 : Math.min(3, hintLevel + 1);
    const ctrl = new AbortController(); controller.current = ctrl; running.current = true; setBusy(true); setError('');
    try {
      // The first prompt reveals no solution and does not need an engine lookup.
      if (level > 1 && !cachedBest.current) cachedBest.current = await engine.search(root, { nodes: 160000, signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      setHintLevel(level); onHelp(task.puzzle.id, level);
      if (reveal && cachedBest.current) { setCandidates([cachedBest.current.move]); setPlayed(cachedBest.current.move); setPrediction(null); setHint({ text: 'النقلة اتكشفت؛ المحاولة دي بمساعدة. توقّع رد الخصم وبعدين راجع السبب.' }); }
      else setHint(coachHint(root, cachedBest.current!, level));
    } catch (e) { if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'تعذّر تجهيز التلميح.'); }
    finally { if (!ctrl.signal.aborted) { running.current = false; setBusy(false); } }
  }
  async function submit() {
    if (running.current || !played || !focus || (!prediction && !finished) || outcome) return;
    const ctrl = new AbortController(); controller.current = ctrl; running.current = true; setBusy(true); setError('');
    try {
      const result = await assessCoach(engine, task, { candidates, played, prediction: finished ? null : prediction, focus, hintLevel }, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setOutcome(result); setView(root);
      if (!saved.current) { saved.current = true; onSave(result.result); }
    } catch (e) { if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'تعذّر مراجعة القرار. اختياراتك لسه موجودة.'); }
    finally { if (!ctrl.signal.aborted) { running.current = false; setBusy(false); } }
  }
  const minimumHint = hintLevel === 4;
  return <div className="coach-exercise">
    <div className="coach-task-heading"><span className="skill-chip">{task.kind === 'transfer' ? 'اختبار فهم في موقف مختلف' : task.puzzle.source === 'game' ? 'راجع قرارًا من لعبك' : 'تدريب موجّه'}</span></div>
    <TaskWorkspace className="coach-exercise-grid" label="قرارك ورد الخصم" attention={!!outcome} focusKey={task.puzzle.id}><section>
      <Board fen={fen} orientation={new Chess(root).turn()} hint={!played && !outcome ? hint?.move : undefined} disabled={!ready || busy || !!outcome || finished || (!!played && !!prediction)} onMove={move => {
        if (played) setPrediction(move);
        else setCandidates(old => old.includes(move) ? old : [...old.slice(-1), move]);
      }}>{outcome ? 'راجع البديل ورد الخصم على الرقعة.' : played ? finished ? 'النقلة أنهت الموقف؛ تقدر تراجع قرارك.' : 'دور الخصم: العب الرد اللي تتوقعه، قبل ما تشوف المحرك.' : 'اختار نقلتين مرشحتين على الرقعة؛ كل اختيار بيتسجل من نفس الموقف.'}</Board>
      {outcome && <div className="variation" dir="ltr">{lineToSan(root, outcome.best.pv, 6).map((san, i) => <button type="button" key={i} onClick={() => { const game = new Chess(root); outcome.best.pv.slice(0, i + 1).forEach(m => playUci(game, m)); setView(game.fen()); }}>{san}</button>)}</div>}
    </section><section className="coach-dialogue">
      {!outcome ? <>
        <fieldset className="coach-focus"><legend className="title-3">إيه أول حاجة فحصتها؟</legend><p className="caption-2 muted">اختيارك وصف منك؛ مش إجابة صح أو غلط.</p>{(Object.entries(focusNames) as [CoachFocus, string][]).map(([value, label]) => <label key={value}><input type="radio" name="coach-focus" value={value} checked={focus === value} onChange={() => setFocus(value)} disabled={busy} />{label}</label>)}</fieldset>
        {!played ? <><h3 className="title-2">إيه النقلتين اللي بتفكّر فيهم؟</h3><div className="coach-candidates">{candidates.map((move, i) => <div key={move}><span className="notation">{sanFor(root, move)}</span><button type="button" className="button secondary" disabled={!focus || !enough || busy} onClick={() => { setPlayed(move); setPrediction(null); }}>اختار المرشح {i + 1}</button></div>)}</div><p className="body-6 muted">{enough ? 'اختار النقلة اللي ترجّحها، وبعدها توقّع أقوى رد للخصم.' : 'العب اختيارين مختلفين من نفس الموقف. مش هنكشف تقييمهما دلوقتي.'}</p></> : <><h3 className="title-2">تتوقّع الخصم يرد بإيه؟</h3><p className="body-3">نقلتك: <bdi>{sanFor(root, played)}</bdi>{prediction && <> · توقعك: <bdi>{sanFor(after.fen(), prediction)}</bdi></>}</p><button type="button" className="text-button" disabled={busy} onClick={() => { if (prediction) setPrediction(null); else if (!minimumHint) setPlayed(null); }}>غيّر {prediction ? 'توقع الرد' : 'اختيارك'}</button><button type="button" className="button primary" disabled={!ready || busy || !focus || (!prediction && !finished)} onClick={() => void submit()}>راجع قراري وتوقّعي</button></>}
        {!played && <div className="game-actions"><button type="button" className="button secondary" disabled={!ready || busy || hintLevel >= 3} onClick={() => void help()}><Lightbulb size={18} aria-hidden="true" />{hintLevel ? 'التلميح التالي' : 'ساعدني بسؤال'}</button><button type="button" className="text-button" disabled={!ready || busy || !focus} onClick={() => void help(true)}>اكشف النقلة وسجّل مساعدة</button></div>}
        {hint && <p className="inline-note body-6" aria-live="polite">تلميح {hintLevel} / ٤: {hint.text}</p>}
        {busy && <p className="body-6 muted" role="status">بنراجع الاختيارات محليًا بنفس ميزانية البحث…</p>}
      </> : <>
        <span className="eyebrow">مراجعة مدرّبك</span><h3 className="heading-5">{independentCoach(outcome.result) ? 'قرار وحساب مستقلّان.' : outcome.result.loss <= 30 ? 'النقلة قوية؛ نراجع الحساب والمساعدة.' : 'لقينا فرصة أقوى نتعلّم منها.'}</h3>
        <p className="body-3 muted">{outcome.result.loss <= 30 ? 'نقلتك حافظت على تقييم قريب من أفضل اختيار.' : `البديل الأقوى في البحث هو ${sanFor(root, outcome.best.move)}.`} {outcome.result.replyLoss === null ? 'النقلة أنهت الموقف قانونيًا، فمفيش رد مطلوب.' : outcome.result.replyLoss <= 30 ? 'توقّعك قريب من أقوى رد للخصم.' : `رد المحرك ${sanFor(after.fen(), outcome.reply!.move)} أقوى من الرد اللي توقعته؛ جرّبه وشوف الفرق.`}</p>
        <div className="coach-candidates">{outcome.result.candidates.map((move,i)=><div key={move}><bdi>{sanFor(root,move)}</bdi><span className="body-6 muted">{outcome.result.candidateLosses[i]<=30 ? 'اختيار قوي في البحث' : 'أضعف من البديل المحسوب'}</span></div>)}</div><p className="body-6 muted">{detectMotif(root, outcome.best.pv).explanation}</p><p className="inline-note body-6">{hintLevel > 0 ? 'اتسجلت محاولة بمساعدة؛ المراجعة ترجع قريب، والحل ده مش إتقان مستقل.' : 'أول محاولة للموقف في اليوم تدخل سجل التدريب. تكراره اليوم لا يرفع الإتقان.'}</p>
        <button type="button" className="button secondary" onClick={() => setExploring(true)}>اسأل عن نقلتي والبدائل</button><button type="button" className="button primary" onClick={onNext}>{task.kind === 'review' ? 'اختبر الفهم في موقف مختلف' : 'أنهِ جلسة المدرب'}</button>
      </>}
      {error && <p className="error-message" role="alert">{error}</p>}<p className="body-6 muted">{task.reason}</p><p className="caption-2 muted">القرارات المكتملة محفوظة. التلميحات تفضل مسجلة لليوم حتى لو خرجت، والمسودة غير المؤكدة لا تدخل الإتقان.</p>
    </section></TaskWorkspace>
    {exploring && outcome && <CoachExplorer fen={root} best={outcome.best} actual={outcome.actual} onClose={() => setExploring(false)} />}
  </div>;
}
