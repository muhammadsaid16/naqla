import { useEffect, useMemo, useState } from 'react';
import { positionAdvice, movePurpose } from '../lib/position-coach';
import { Chess } from 'chess.js';
import { Brain, Lightbulb, MagnifyingGlass, Target } from '@phosphor-icons/react';
import {moveDiagram,type BoardDiagram} from '../lib/board-tools';
import { CoachExplorer } from './CoachExplorer';
import { gradeNames, type Review } from '../lib/types';
import { trickyEvidence } from '../lib/tricky-move';
import { MoveGrade } from './MoveGrade';
import {reviewBookMove} from '../lib/opening-book';
import { brilliantEvidence, displayScore, lineToSan, playUci, sanFor } from '../lib/analysis';
import { compareReview } from '../lib/move-comparison';
import { generatedPuzzle } from '../lib/puzzle-quality';

export function Coach({ positionFen, review, busy, onExplore, onTrain, onPauseChange, onIllustrate, compact = false }: { positionFen?:string; onIllustrate?:(diagram:BoardDiagram)=>void; compact?: boolean; onPauseChange?: (paused: boolean) => void; review: Review | null; busy: string; onExplore: (fen: string) => void; onTrain: () => void }) {
  const [exploring, setExploring] = useState(false);
  useEffect(() => { onPauseChange?.(exploring); return () => onPauseChange?.(false); }, [exploring, onPauseChange]);
  useEffect(() => setExploring(false), [review?.id]);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const intro=useMemo(()=>{const advice=positionAdvice(new Chess(positionFen));return advice.kind==='opening'||advice.kind==='check'?advice.text:'خد وقتك في قراءة الموقف. اطلب تلميحًا لو محتاج، أو العب نقلتك عشان نراجعها سوا.';},[positionFen]);
  const brilliant = review ? brilliantEvidence(review) : null;
  const tricky=useMemo(()=>review?trickyEvidence(review):null,[review]);
  const comparison=useMemo(()=>review?compareReview(review):null,[review]);
  const book=review&&!brilliant?reviewBookMove(review):null;
  const visible = review && revealed === review.id;
  const line = review ? lineToSan(review.fen, review.best.pv, 6) : [];
  function explore(index: number) {
    if (!review) return;
    const game = new Chess(review.fen);
    for (const move of review.best.pv.slice(0, index + 1)) { try { playUci(game, move); } catch { break; } }
    setStep(index); onExplore(game.fen());
  }
  return <aside className={`coach-column ${compact?'compact':''}`} aria-label="المدرّب">
    <section className="coach-card">
      <header className="card-heading"><div className="icon-tile accent"><Brain size={24} weight="duotone" /></div><div><h2 className="title-2">مدرّبك الشخصي</h2><span className="caption-2 muted">يفهم الموقف، ويشرح لك الفكرة</span></div></header>
      {busy && <div className="analysis-loading" role="status"><div className="skeleton short" /><div className="skeleton" /><p className="body-6">{busy}</p></div>}
      {!review ? <div className="coach-empty">
        <div className="coach-illustration" aria-hidden="true"><img src="/pieces/wN.svg" alt="" /><span className="mini-target"><Target size={24} /></span></div>
        <h3 className="heading-5">خد وقتك في التفكير.</h3>
        <p className="body-3 muted">العب نقلتك، وهنراجعها سوا. مش هنقولك الصح قبل ما تجرّب بنفسك.</p>
        <div className="thinking-prompt"><Lightbulb size={20} /><p className="body-6">{intro}</p></div>
      </div> : <div className="review-content" key={review.id}>
        <div className="review-grade"><MoveGrade review={review}/><span className="notation">{review.san}</span></div>
        <h3 className="heading-5">{brilliant ? 'تضحية قوية، وحساب أبعد.' : book ? 'نقلة من كتاب الافتتاحيات.' : tricky ? 'فكرة ماكرة، ودفاع محتاج دقة.' : review.grade === 'best' ? 'لقيت نقلة قوية.' : review.grade === 'good' ? 'اختيار كويس. كمّل حسابك.' : 'فيه فرصة تتعلّم منها.'}</h3>
        {(!compact||visible||book||tricky)&&<p className="body-3 muted">{book ? `النقلة دي ضمن خطوط الافتتاحيات الموجودة عندنا. ${book.note}` : brilliant ? `الخط المحسوب يقبل التضحية بـ${brilliant.name} على ${brilliant.square}، ونقلتك فضلت الأفضل بعد بحث أعمق. Brilliant تقدير خاص بنقلة ضمن حدود التحليل.` : tricky ? `البحث لقى دفاعًا أدق من بديلين. تقييم المحرك الأصلي: ${gradeNames[review.grade]}. الفكرة مش أفضل نقلة ولا ضمان لغلط الخصم.` : review.loss < 60 ? 'نقلتك قريبة من أفضل اختيار في البحث الحالي. راجع الفكرة، وبعدين ركّز على رد خصمك.' : 'التحليل لقى بديل أقوى. ارجع للموقف وقارن فكرتك برد الخصم قبل ما تشوف الحل.'}</p>}
        {!review.stable && <p className="inline-note body-6">{book?'النقلة موجودة في المكتبة؛ تقييم المحرك لسه أولي.':'عمق البحث أو ثبات التصنيف مش كفاية لحكم قاطع؛ التقدير هنا أولي.'}</p>}
        {!visible ? <button type="button" className="button secondary full" onClick={() => { setRevealed(review.id); setStep(0); }}><MagnifyingGlass size={18} />افهم النقلة</button> : <>
          <div className="explanation"><span className="eyebrow">الفكرة على الرقعة</span><h4 className="title-3">{tricky?.title??review.motif.title}</h4><p className="body-6 muted">{tricky?`بعد نقلتك، رد الخصم ${tricky.replySan} كان أدق دفاع في جولتي البحث. البديلان الآخران خسرا تقييمًا أكبر؛ ده مش إثبات إننا فحصنا كل دفاع ممكن. `:''}{comparison?.text??(review.motif.kind==='calculation'?(movePurpose(review.fen,review.best.move)??review.motif.explanation):review.motif.explanation)}</p></div>
          {onIllustrate&&<button type="button" className="button secondary full" disabled={!!busy} onClick={()=>{const diagram=moveDiagram(review.fen,review.best.move);if(diagram)onIllustrate(diagram);}}>ورّيني الفكرة على الرقعة</button>}
          <div className="move-comparison"><div><span className="caption-2 muted">نقلتك</span><strong className="notation">{review.san}</strong><span className="caption-2 notation">{displayScore(review.actual.score, review.color)}</span></div><div><span className="caption-2 muted">اختيار المحرك</span><strong className="notation accent-text">{sanFor(review.fen, review.best.move)}</strong><span className="caption-2 notation">{displayScore(review.best.score, review.color)}</span></div></div>
          <button type="button" className="button secondary full" disabled={!!busy} onClick={() => setExploring(true)}>اسأل مدرّبك عن البدائل</button><span className="caption-2 muted">جرّب الخط المحسوب</span>
          <div className="variation" dir="ltr">{line.map((move, i) => <button type="button" className={step === i ? 'active' : ''} key={i} onClick={() => explore(i)} aria-label={`اعرض النقلة ${move}`}>{move}</button>)}</div>
          <p className="caption-2 muted">عمق البحث: {review.best.depth} نصف نقلة. التقييم تقريبي من منظور الأبيض.</p>
          {review.loss >= 60 && review.stable && generatedPuzzle(review) && <button type="button" className="button primary full" onClick={onTrain}><Target size={18} />اتدرّب على الموقف</button>}
        </>}
      </div>}
      <footer className="coach-footer"><span className="engine-dot" />تحليل Stockfish 19 داخل جهازك</footer>
    </section>
    {!compact&&<section className="small-tip"><span className="eyebrow">عادة صغيرة، فرق كبير</span><p className="title-3">افهم غلطة واحدة.<br />أحسن من إنك تعدّي على عشرة.</p><span className="caption-2 muted">تمارينك الجاية هتتبني من المواقف اللي محتاج تراجعها.</span></section>}
    {exploring && review && <CoachExplorer fen={review.fen} best={review.best} actual={review.actual} onClose={() => setExploring(false)} />}
  </aside>;
}
