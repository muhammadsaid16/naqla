import { ChatCircleText } from '@phosphor-icons/react';
import type { CoachComment, CommentaryFrequency } from '../lib/coach-commentary';

export function CoachConversation({comments,frequency,onFrequency,busy,canAsk,helpLevel,helpText,onAsk,automatic,compact=false,showMoveGrades=false}:{compact?:boolean;showMoveGrades?:boolean;
  comments:CoachComment[];frequency:CommentaryFrequency;onFrequency:(value:CommentaryFrequency)=>void;
  busy:boolean;canAsk:boolean;helpLevel:number;helpText:string;onAsk:()=>void;automatic:boolean;
}) {
  const shown=compact?1:2;
  const qualityKinds=new Set(['book','best','good','inaccuracy','mistake','blunder','brilliant','tricky','uncertain']);
  const visible=frequency==='off'?[]:comments.filter(comment=>showMoveGrades||!qualityKinds.has(comment.kind));
  return <section className={`live-coach coach-conversation ${compact?'compact':''}`} aria-label="تعليقات المدرب أثناء اللعب">
    <header className="conversation-heading"><img src="/bots/70.svg" alt="" width="56" height="56"/><div><h2 className="title-2">مدربك معاك</h2><p className="body-6 muted">نلعب، نفكّر، ونتعلّم سوا.</p></div></header>
    <div className="comment-frequency"><label htmlFor="coach-comment-frequency">تعليقات المدرب</label><select id="coach-comment-frequency" value={frequency} onChange={e=>onFrequency(e.target.value as CommentaryFrequency)}><option value="chatty">كتيرة ومتنوعة</option><option value="brief">اللحظات المهمة</option><option value="off">إيقاف التعليقات</option></select></div>
    {frequency==='off'?<p className="body-6 muted">التعليقات التلقائية مقفولة. لسه تقدر تطلب تلميح أو تراجع نقلتك.</p>:<>
      <div className="coach-bubbles" role="log" aria-label="آخر تعليقات المدرب" aria-live="polite" aria-relevant="additions text">{visible.slice(-shown).map(comment=><p className={`coach-bubble ${comment.kind==='threat'||comment.kind==='check'?'coach-warning':''}`} data-kind={comment.kind} key={comment.key}>{comment.text}</p>)}</div>
      {visible.length>shown&&<details className="comment-transcript"><summary><ChatCircleText size={18}/>سجل التعليقات ({visible.length})</summary><ol aria-label="تعليقات المدرب السابقة">{visible.slice(0,-shown).map(comment=><li key={comment.key}>{comment.text}</li>)}</ol><p className="caption-2 muted">آخر ٤٠ تعليقًا في المباراة الحالية. التراجع يحذف تعليقات النقلات اللي رجّعتها.</p></details>}
    </>}
    <p className="caption-2 muted">{automatic?'هنقف عند القرارات المهمة. اسألني في أي دور ليك.':'التلميحات عند طلبك؛ التعليقات بتراجع اللي حصل على الرقعة.'}</p>
    {frequency!=='off'&&<p className="caption-2 muted">تنبيه القطع المهددة وعرض ردود المحرك بيتسجّلوا كمساعدة. التعليقات بتشتغل على جهازك.</p>}
    <button type="button" className="button secondary" disabled={busy||!canAsk} onClick={onAsk}>{helpLevel?'التلميح التالي':'اسأل مدربي'}</button>
    {helpText&&<p className="inline-note body-6" aria-live="polite">{helpText} · المساعدة مسجلة.</p>}
  </section>;
}
