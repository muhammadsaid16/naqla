import {TaskWorkspace} from './TaskWorkspace';
import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from './Board';
import { practicalForms, formNames, practicalSettings, puzzleSource } from '../lib/transfer';
import { advancePractical, practicalAnswer } from '../lib/practical';
import { lineToSan, sanFor } from '../lib/analysis';
import { skillNames, type PracticalAnswer, type PracticalAssessment, type PracticalForm, type PracticalStep } from '../lib/types';

type Props = { form: PracticalForm; ready: boolean; onBack: () => void; onFinish: (value: PracticalAssessment) => void };
export function PracticalTest({ form, ready, onBack, onFinish }: Props) {
  const tasks = practicalForms[form];
  const required = practicalSettings[form].decisions;
  const advanced = required > 1;
  const [answers, setAnswers] = useState<PracticalAnswer[]>([]);
  const [steps, setSteps] = useState<PracticalStep[]>([]);
  const [fen, setFen] = useState(tasks[0].fen);
  const [result, setResult] = useState<PracticalAnswer | null>(null);
  const [review, setReview] = useState<{ fen: string; best: string; played: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const guard = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const task = tasks[answers.length];
  const source = puzzleSource(task.id);
  useEffect(() => () => controller.current?.abort(), []);

  async function attempt(move: string) {
    if (!ready || guard.current || result) return;
    guard.current = true;
    setBusy(true);
    setError('');
    const ctrl = new AbortController();
    controller.current = ctrl;
    try {
      const update = await advancePractical(task, steps, move, form, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setSteps(update.steps);
      setFen(update.fen);
      setReview(update.review);
      if (update.finished) setResult(practicalAnswer(task, update.steps, form));
    } catch (e) {
      if (!ctrl.signal.aborted) setError((e as Error).message);
    } finally {
      if (!ctrl.signal.aborted) { guard.current = false; setBusy(false); }
    }
  }

  function skip() {
    if (guard.current || result) return;
    setError('');
    setReview(null);
    setResult(practicalAnswer(task, steps, form, true));
  }
  function next() {
    if (!result) return;
    const list = [...answers, result];
    if (list.length === tasks.length) { onFinish({ form, at: Date.now(), answers: list }); return; }
    setAnswers(list);
    setSteps([]);
    setFen(tasks[list.length].fen);
    setResult(null);
    setReview(null);
    setError('');
  }
  const played = steps.flatMap(step => step.reply ? [step.played, step.reply] : [step.played]);
  return <section className="practical-test">
    <button type="button" className="text-button" onClick={onBack}>ارجع لخطتك</button>
    <header className="learning-section-heading"><div>
      <span className="eyebrow">اختبار عملي · {formNames[form]} · <bdi dir="ltr">{answers.length + 1} / {tasks.length}</bdi></span>
      <h2 className="heading-4">{advanced ? 'كمّل السلسلة ضد Stockfish' : 'اختار أقوى نقلة على الرقعة'}</h2>
      <p className="body-3 muted">{advanced ? 'ثلاثة قرارات صحيحة لكل موقف، أو مات مبكر. الغلط في أي قرار ينهي الموقف بدون نقطة. من غير تلميحات أو تراجع.' : 'أول إجابة بس هي اللي بتتحسب. احسب رد الخصم قبل ما تلعب.'}</p>
    </div><span className="skill-chip">{skillNames[task.skill]}</span></header>
    <TaskWorkspace className="lesson-layout" label="النتيجة والخيارات" attention={!!result} focusKey={task.id}><section>
      {advanced && <div className="sequence-status" role="status"><span>قرارات الموقف · {steps.length} / {required}</span><span>{result ? 'انتهى الموقف' : busy ? 'Stockfish بيحلّل…' : 'احسب رد الخصم قبل ما تلعب'}</span></div>}
      <Board fen={fen} lastMove={played.at(-1)} orientation={new Chess(task.fen).turn()} onMove={move => void attempt(move)} disabled={!ready || busy || !!result}>
        {result ? 'اتسجّلت المحاولة؛ راجع النتيجة أو كمّل.' : busy ? 'بنتحقق من قرارك ورد الخصم…' : advanced ? `دورك · القرار ${steps.length + 1} من ${required}` : `${new Chess(task.fen).turn() === 'w' ? 'الأبيض' : 'الأسود'} يلعب. الاختبار من غير تلميحات.`}
      </Board>
      {advanced && played.length > 0 && <p className="body-6 muted" dir="ltr" aria-label="النقلات التي لعبتها">{lineToSan(task.fen, played, played.length).join(' · ')}</p>}
    </section><aside className="course-card">
      <span className="eyebrow">{advanced ? 'قياس الحساب المتسلسل' : 'قياس التطبيق'}</span><h3 className="heading-5">فكّر بنفسك.</h3>
      <p className="body-3 muted">{advanced ? 'المواقف أصعب من الاختبارات الأساسية. Stockfish يختار رد الخصم من الوضع الحالي، ونقبل البدائل القوية. أول نقلة صحيحة لوحدها مش كفاية.' : 'الاختبار بيغطي التكتيكات، أمان القطع، الحساب، والنهايات. نقارن قرارك ببحث جديد للمحرك ونقبل البدائل القريبة من الأفضل.'}</p>
      {result ? <div className="learning-feedback" role="status">
        <strong>{result.correct ? advanced ? 'سلسلة كاملة وصحيحة.' : 'قرار قوي.' : advanced ? 'السلسلة دي محتاجة مراجعة.' : 'الموقف ده محتاج مراجعة.'}</strong>
        <p>{review ? <>{advanced ? 'آخر قرار' : 'اختيارك'}: <bdi dir="ltr">{sanFor(review.fen, review.played)}</bdi>. اختيار المحرك: <bdi dir="ltr">{sanFor(review.fen, review.best)}</bdi>.</> : 'اخترت تخطي الموقف.'}</p>
        <p className="body-6">{advanced ? 'النقطة للسلسلة المكتملة فقط. التخطي أو الخطأ بعد نقلة صحيحة لا يحتسب حلًا.' : 'ده قياس لقرار واحد في الموقف، مش إثبات إنك حسبت كل الاستمرار.'}</p>
        {source && <a className="text-button accent-text" href={source} target="_blank" rel="noreferrer">راجع الموقف الأصلي بعد محاولتك</a>}
      </div> : <button type="button" className="button secondary" disabled={busy} onClick={skip}>مش عارف، تخطّى الموقف</button>}
      {result && <button type="button" className="button primary" onClick={next}>{answers.length === tasks.length - 1 ? 'احفظ نتيجتي وشوف الخطة' : 'الموقف اللي بعده'}</button>}
      {error && <p className="error-message" role="alert">{error} جرّب نفس القرار تاني.</p>}
      <p className="body-6 muted">{advanced ? '٨ مواقف، موقفان لكل مهارة. نتائج المتقدم والخبير محفوظة في سجلّك، ولا تستبدل قياس الأساسيات أو تغيّر خطتك اليومية. الصعوبة مختارة من بيانات ألغاز Lichess؛ النتيجة ليست تصنيف Elo.' : 'النتيجة تقدير تدريبي من موقفين لكل مهارة، وليست Elo. الخروج قبل إكمال الاختبار يحتفظ بالنتيجة السابقة، عند الإعادة بنقترح نموذجًا مختلفًا. النماذج غير معايرة إحصائيًا، وتذكّر المواقف ممكن يأثر على النتيجة.'}</p>
    </aside></TaskWorkspace>
  </section>;
}
