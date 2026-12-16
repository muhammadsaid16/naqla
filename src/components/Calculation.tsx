import {TaskWorkspace} from './TaskWorkspace';
import { useEffect, useRef, useState } from 'react';
import { Board } from './Board';
import { calculationComplete, calculationPosition, calculationTasks, assessCalculation } from '../lib/calculation';
import { engine } from '../lib/engine';
import { lineToSan, sanFor } from '../lib/analysis';
import type { CalculationResult } from '../lib/types';

export function Calculation({ ready, results, onSave, onBack }: { ready: boolean; results: CalculationResult[]; onSave: (result: CalculationResult) => void; onBack: () => void }) {
  const [taskId, setTaskId] = useState(calculationTasks[0].id);
  const [line, setLine] = useState<string[]>([]);
  const [result, setResult] = useState<CalculationResult | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const ctrl = useRef<AbortController | null>(null); const guard = useRef(false);
  const task = calculationTasks.find(t => t.id === taskId)!;
  const game = calculationPosition(taskId, line); const complete = calculationComplete(taskId, line);
  useEffect(() => () => ctrl.current?.abort(), []);
  function reset(id = taskId) { ctrl.current?.abort(); guard.current = false; setBusy(false); setTaskId(id); setLine([]); setResult(null); setError(''); }
  async function assess() {
    if (!ready || guard.current || !complete || result) return;
    guard.current = true; setBusy(true); setError(''); const controller = new AbortController(); ctrl.current = controller;
    try { const value = await assessCalculation(engine, taskId, line, controller.signal); if (!controller.signal.aborted) { setResult(value); onSave(value); } }
    catch (e) { if (!controller.signal.aborted) setError((e as Error).message); }
    finally { if (!controller.signal.aborted) { guard.current = false; setBusy(false); } }
  }
  let divergentFen = task.fen;
  const first = result?.losses.findIndex(loss => loss > 30) ?? -1;
  if (result && first >= 0) divergentFen = calculationPosition(taskId, line.slice(0, first)).fen();
  return <div className="calculation-lab"><button type="button" className="text-button" onClick={onBack}>ارجع لخطتك</button><h2 className="heading-5">تحدّي الحساب</h2><TaskWorkspace className="workspace-grid" label="الموقف ومراجعة الحساب" attention={!!result} focusKey={taskId}><section><Board reserve={200} fen={game.fen()} orientation={calculationPosition(taskId, []).turn()} disabled={!ready || busy || !!result || complete} onMove={move => { if (!guard.current && !result && !complete) setLine(old => [...old, move]); }} lastMove={line.at(-1)}>{complete ? 'توقعك جاهز للمراجعة' : line.length === 1 ? 'توقّع رد الخصم بنفسك' : 'اختار استمرارك'}</Board><div className="game-actions"><button type="button" className="button secondary" disabled={busy || !!result || !line.length} onClick={() => setLine(old => old.slice(0, -1))}>عدّل آخر توقع</button><button type="button" className="button primary" disabled={!ready || busy || !!result || !complete} onClick={() => void assess()}>{busy ? 'بنراجع كل قرار…' : 'أكد حسابي'}</button><button type="button" className="text-button" onClick={() => reset()}>ابدأ التوقع من جديد</button></div></section><aside className="course-card"><label className="form-label" htmlFor="calculation-task">موقف الحساب</label><select id="calculation-task" value={taskId} onChange={e => reset(e.target.value)}>{calculationTasks.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select><p className="body-3 muted">اختار نقلتك، وتوقّع أقوى رد للخصم، وبعدين نقلتك التالية. المحرك مش هيرد أو يكشف بدائل قبل تأكيد توقعك. دي مساحة تدريب منفصلة عن اختبار مستواك.</p><p className="sequence-status" role="status">{line.length} / 3 أنصاف نقلات · {game.turn() === 'w' ? 'الأبيض' : 'الأسود'} يلعب</p><p className="notation">{lineToSan(task.fen, line).join(' · ') || 'لسه مفيش نقلات'}</p>{error && <p className="error-message" role="alert">{error}</p>}{result ? <><h3 className="heading-5">{first < 0 ? 'حسبت الخط كويس.' : 'هنا الحساب اختلف.'}</h3><p className="body-3">{result.losses.filter(n => n <= 30).length} / {result.line.length} قرارات قريبة من الأفضل.</p>{first >= 0 && <p className="body-3 muted">أول اختلاف مؤثر عند نصف النقلة {first + 1}{first === 1 ? '، في توقع رد الخصم' : ''}: توقعت <bdi>{sanFor(divergentFen, result.line[first])}</bdi>، والمحرك فضّل <bdi>{sanFor(divergentFen, result.bests[first])}</bdi>.</p>}<p className="body-6 muted">كل قرار اتراجع من منظور الطرف اللي بيلعب. البدائل المقبولة مش لازم تطابق نقلة المحرك حرفيًا. النتيجة اتسجلت في تدريب الحساب.</p><Board fen={divergentFen} orientation={calculationPosition(taskId, []).turn()} disabled onMove={() => {}} hint={first >= 0 ? result.bests[first] : undefined} /></> : <><h3 className="heading-5">احسب للطرفين.</h3><p className="body-3 muted">رد الخصم لازم يكون قوي، مش الرد اللي نفسك يلعبه. تقدر تعدّل توقعك قبل التأكيد. لو الخط انتهى بمات أو تعادل قبل ثلاث نقلات، تقدر تؤكد فورًا.</p></>}<p className="body-6 muted">آخر {results.length} نتيجة حساب محفوظة، بحد أقصى ٣٠. تكرار نفس الموقف تدريب، ومش دليل لوحده على تحسن مستواك.</p></aside></TaskWorkspace></div>;
}
