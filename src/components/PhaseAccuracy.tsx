import {useMemo} from 'react';
import type {Color} from 'chess.js';
import {phaseAccuracy,phaseNames} from '../lib/phase-accuracy';
import type {Review} from '../lib/types';

const numbers=new Intl.NumberFormat('ar-EG',{maximumFractionDigits:1});
export function PhaseAccuracy({reviews,pgn,color}:{reviews:Review[];pgn:string;color:Color}){
  const summary=useMemo(()=>phaseAccuracy(reviews,pgn,color),[reviews,pgn,color]);
  return <section className="phase-accuracy" aria-label="دقتك حسب مراحل المباراة">
    <h3 className="title-2">دقتك حسب مراحل المباراة</h3>
    <dl className="report-phases">{summary.phases.map(phase=><div key={phase.phase} data-phase={phase.phase}>
      <dt className="body-6">{phaseNames[phase.phase]}</dt>
      <dd><strong><bdi>{phase.accuracy===null?'—':`${numbers.format(phase.accuracy)}٪`}</bdi></strong><span className="caption-2 muted">{!summary.validGame?'البيانات غير متاحة':!phase.total?'لم تلعب هذه المرحلة':!phase.analyzed?'لا يوجد تحليل موثوق':`${numbers.format(phase.analyzed)} من ${numbers.format(phase.total)} نقلة`}</span></dd>
    </div>)}</dl>
    <p className="caption-2 muted">دقة تقديرية لنقلاتك ذات التحليل الموثوق فقط؛ النتيجة جزئية لو التحليل ناقص. الشرطة تعني عدم توفر بيانات للحساب.</p>
  </section>;
}
