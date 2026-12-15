import { useEffect, useRef, useState } from 'react';
import { Board } from './Board';
import { practicalForms, formNames } from '../lib/transfer';
import { engine } from '../lib/engine';
import { playUci, sanFor, scoreValue } from '../lib/analysis';
import { skillNames, type PracticalAssessment } from '../lib/types';
import { Chess } from 'chess.js';

type Props={form:'A'|'B'|'C';ready:boolean;onBack:()=>void;onFinish:(value:PracticalAssessment)=>void};
export function PracticalTest({form,ready,onBack,onFinish}:Props) {
  const practicalTasks=practicalForms[form];
  const [answers,setAnswers]=useState<PracticalAssessment['answers']>([]);
  const [result,setResult]=useState<PracticalAssessment['answers'][number]|null>(null);
  const [bestMove,setBestMove]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const guard=useRef(false);
  const controller=useRef<AbortController|null>(null);
  const task=practicalTasks[answers.length];
  const position=new Chess(task.fen);
  if(result?.played)playUci(position,result.played);
  useEffect(()=>()=>controller.current?.abort(),[]);
  async function attempt(move:string) {
    if(!ready||guard.current||result)return;
    guard.current=true;setBusy(true);setError('');
    const ctrl=new AbortController();controller.current=ctrl;
    try {
      const best=await engine.search(task.fen,{nodes:160000,signal:ctrl.signal});
      const actual=best.move===move?best:await engine.search(task.fen,{nodes:160000,move,signal:ctrl.signal});
      if(ctrl.signal.aborted)return;
      const loss=Math.max(0,scoreValue(best.score)-scoreValue(actual.score));
      setBestMove(best.move);setResult({taskId:task.id,skill:task.skill,played:move,correct:loss<=30,loss});
    }catch(e){if(!ctrl.signal.aborted)setError((e as Error).message);}
    finally{if(!ctrl.signal.aborted){guard.current=false;setBusy(false);}}
  }
  function next(){if(!result)return;const list=[...answers,result];if(list.length===practicalTasks.length)onFinish({form,at:Date.now(),answers:list});else{setAnswers(list);setResult(null);setBestMove('');setError('');}}
  return <section className="practical-test">
    <button type="button" className="text-button" onClick={onBack}>ارجع لخطتك</button>
    <header className="learning-section-heading"><div><span className="eyebrow">اختبار عملي · {formNames[form]} · <bdi dir="ltr">{answers.length+1} / {practicalTasks.length}</bdi></span><h2 className="heading-4">اختار أقوى نقلة على الرقعة</h2><p className="body-3 muted">أول إجابة بس هي اللي بتتحسب. احسب رد الخصم قبل ما تلعب.</p></div><span className="skill-chip">{skillNames[task.skill]}</span></header>
    <div className="lesson-layout"><section><Board fen={position.fen()} lastMove={result?.played??undefined} orientation={new Chess(task.fen).turn()} onMove={move=>void attempt(move)} disabled={!ready||busy||!!result}>{result?'اتسجّل أول قرار؛ راجع النتيجة أو كمّل.':busy?'بنتحقق من قرارك…':`${new Chess(task.fen).turn()==='w'?'الأبيض':'الأسود'} يلعب. الاختبار من غير تلميحات.`}</Board></section>
    <aside className="course-card"><span className="eyebrow">قياس التطبيق</span><h3 className="heading-5">فكّر بنفسك.</h3><p className="body-3 muted">الاختبار بيغطي التكتيكات، أمان القطع، الحساب، والنهايات. نقارن قرارك ببحث جديد للمحرك ونقبل البدائل القريبة من الأفضل.</p>
    {result?<div className="learning-feedback" role="status"><strong>{result.correct?'قرار قوي.':'الموقف ده محتاج مراجعة.'}</strong><p>{result.played?<>اختيارك: <bdi dir="ltr">{sanFor(task.fen,result.played)}</bdi>.</>:'اخترت تخطي الموقف.'} {bestMove&&<>اختيار المحرك: <bdi dir="ltr">{sanFor(task.fen,bestMove)}</bdi>.</>}</p><p className="body-6">ده قياس لقرار واحد في الموقف، مش إثبات إنك حسبت كل الاستمرار.</p></div>:<button type="button" className="button secondary" disabled={busy} onClick={()=>{setError('');setResult({taskId:task.id,skill:task.skill,played:null,correct:false,loss:null});}}>مش عارف، تخطّى الموقف</button>}
    {result&&<button type="button" className="button primary" onClick={next}>{answers.length===practicalTasks.length-1?'احفظ نتيجتي وشوف الخطة':'الموقف اللي بعده'}</button>}
    {error&&<p className="error-message" role="alert">{error} جرّب نفس القرار تاني.</p>}
    <p className="body-6 muted">النتيجة تقدير تدريبي من موقفين لكل مهارة، وليست Elo. الخروج قبل إكمال الاختبار يحتفظ بالنتيجة السابقة، عند الإعادة بنقترح نموذجًا مختلفًا. النماذج غير معايرة إحصائيًا، وتذكّر المواقف ممكن يأثر على النتيجة.</p></aside></div>
  </section>;
}
