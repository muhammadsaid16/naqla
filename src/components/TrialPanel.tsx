import { useRef, useState } from 'react';
import { Modal } from './Modal';
import { downloadJson } from '../lib/storage';
import { mergeTrialReports, readTrialReport, trialPair, trialReport, type TrialReport } from '../lib/pilot';
import type { Feedback, Progress } from '../lib/types';

type Props={progress:Progress;page:string;onClose:()=>void;onSave:(feedback:Feedback,id:string)=>void;onExport:(id:string)=>void};
export function TrialPanel({progress,page,onClose,onSave,onExport}:Props) {
  const [id]=useState(()=>progress.pilotId||crypto.randomUUID());
  const [category,setCategory]=useState<Feedback['category']>('clarity');
  const [rating,setRating]=useState(3);
  const [note,setNote]=useState('');
  const [saved,setSaved]=useState(false);
  const [includeNotes,setIncludeNotes]=useState(false);
  const [reports,setReports]=useState<TrialReport[]>([]);
  const [error,setError]=useState('');
  const fileRun=useRef(0);
  const report=trialReport(progress,id,includeNotes);
  const pairs=reports.map(trialPair).filter(p=>p!==null);
  async function importReports(files:FileList|null){
    const run=++fileRun.current;setError('');if(!files?.length)return;
    try{
      if(files.length>100)throw new Error('اختار لحد ١٠٠ تقرير.');
      const incoming=await Promise.all(Array.from(files).map(async file=>{if(file.size>100000)throw new Error(`${file.name}: الملف كبير جدًا.`);return readTrialReport(await file.text());}));
      if(run===fileRun.current)setReports(mergeTrialReports(reports,incoming));
    }catch(e){if(run===fileRun.current)setError((e as Error).message);}
  }
  return <Modal title="شارك ملاحظات التجربة" onClose={onClose}>
    <p className="body-3 muted">الملاحظات بتتحفظ على جهازك. مفيش إرسال تلقائي أو فريق بيستقبلها هنا؛ نزّل التقرير وشاركه بنفسك مع صاحب التجربة بالطريقة المتفق عليها.</p>
    <form className="trial-form" onSubmit={e=>{e.preventDefault();onSave({id:crypto.randomUUID(),at:Date.now(),page,category,rating,note:note.trim()},id);setSaved(true);setNote('');}}>
      <label className="form-label" htmlFor="feedback-category">إيه اللي حابب تقوله؟</label><select id="feedback-category" value={category} onChange={e=>{setCategory(e.target.value as typeof category);setSaved(false);}}><option value="clarity">وضوح التعلّم</option><option value="bug">مشكلة في الاستخدام</option><option value="suggestion">اقتراح</option></select>
      <label className="form-label" htmlFor="feedback-rating">سهولة التجربة من ١ إلى ٥</label><select id="feedback-rating" value={rating} onChange={e=>{setRating(Number(e.target.value));setSaved(false);}}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n} · {['صعبة جدًا','صعبة','متوسطة','سهلة','سهلة جدًا'][n-1]}</option>)}</select>
      <label className="form-label" htmlFor="feedback-note">ملاحظتك (اختياري)</label><textarea id="feedback-note" rows={3} maxLength={1000} value={note} onChange={e=>{setNote(e.target.value);setSaved(false);}} placeholder="إيه اللي كان واضح؟ وفين وقفت؟ من غير اسم أو بيانات تواصل."/>
      <button type="submit" className="button secondary">احفظ الملاحظة على جهازي</button>{saved&&<p role="status" className="accent-text body-6">اتحفظت على الجهاز. لم يتم إرسالها.</p>}
    </form>
    <section className="trial-section"><h3 className="title-2">راجع التقرير قبل المشاركة</h3><p className="body-6 muted">يشمل معرّفًا عشوائيًا، عدد أيام النشاط والمحاولات، نتائج النماذج، وتقييمات سهولة الاستخدام. لا يشمل مبارياتك أو نقلاتك أو أسماء لاعبين.</p><label className="trial-checkbox"><input type="checkbox" checked={includeNotes} onChange={e=>setIncludeNotes(e.target.checked)}/>ضمّن نص ملاحظاتي (راجعها واحذف أي بيانات شخصية)</label><details><summary>اعرض محتوى التقرير JSON</summary><pre className="report-json" dir="ltr">{JSON.stringify(report,null,2)}</pre></details><button type="button" className="button primary" onClick={()=>{onExport(id);downloadJson(report,'naqlah-pilot-report.json');}}>نزّل تقرير التجربة</button></section>
    <details className="trial-section"><summary>لمنظّم التجربة: حلّل التقارير محليًا</summary><p className="body-6 muted">استورد ملفات المشاركين بعد موافقتهم. المعالجة على الجهاز فقط، ونحتفظ بالأحدث لنفس المعرّف. الملفات المستوردة لا تُحفظ بعد غلق النافذة.</p><label className="form-label" htmlFor="trial-reports">تقارير التجربة JSON</label><input id="trial-reports" type="file" multiple accept=".json,application/json" onChange={e=>{void importReports(e.target.files);e.target.value='';}}/>{error&&<p className="error-message" role="alert">{error}</p>}
    {reports.length>0&&<><p className="body-6">{reports.length} تقارير مختلفة · {pairs.length} فيها B ثم C · {reports.length-pairs.length} لسه من غير القياسين.</p>{pairs.length>0&&<div className="pilot-comparison" role="img" aria-label={`متوسط B ${Math.round(pairs.reduce((n,p)=>n+p.before,0)/pairs.length)} بالمئة؛ متوسط C ${Math.round(pairs.reduce((n,p)=>n+p.after,0)/pairs.length)} بالمئة`}>{(['before','after'] as const).map((key,i)=>{const value=Math.round(pairs.reduce((n,p)=>n+p[key],0)/pairs.length);return <div key={key}><span>{i===0?'B · البداية':'C · المتابعة'}</span><div className="grade-track"><span className="best" style={{transform:`scaleX(${value/100})`}}/></div><strong>{value}٪</strong></div>;})}</div>}<p className="body-6 muted">المقارنة تخص المشاركين اللي أكملوا النموذجين فقط. اختلاف الصعوبة، التذكّر، والانسحاب ممكن يأثروا؛ ده وصف للنتائج وليس إثباتًا لفاعلية المنصة.</p><button type="button" className="button secondary" onClick={()=>downloadJson({reports,paired: pairs.length,missingFollowUp:reports.length-pairs.length},'naqlah-pilot-summary.json')}>نزّل التقارير المجمّعة</button></>}
    </details><a className="text-button" href="/pilot.html" target="_blank" rel="noreferrer">دليل تشغيل التجربة</a>
  </Modal>;
}
