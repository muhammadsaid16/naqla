import { useEffect, useRef, useState } from 'react';
import { Board } from './Board';
import { Modal } from './Modal';
import { Coach } from './Coach';
import { brilliantEvidence, sanFor } from '../lib/analysis';
import { highlightFrames } from '../lib/highlights';
import { moveImage, moveVideo, moveVideoType } from '../lib/share-move';
import { saveBlob } from '../lib/platform';
import type { Review } from '../lib/types';

export function Highlights({ reviews }: { reviews: Review[] }) {
  const [filter, setFilter] = useState<'all' | 'brilliant'>('all');
  const [selected, setSelected] = useState<Review | null>(null);
  const shown = reviews.filter(r => filter === 'all' || brilliantEvidence(r));
  return <section className="progress-panel highlights" aria-label="أفضل نقلاتك">
    <span className="eyebrow">لحظات تستاهل ترجع لها</span><h2 className="heading-5">أفضل نقلاتك</h2>
    <p className="body-3 muted">النقلات الممتازة المستقرة بتتحفظ تلقائيًا، والـBrilliant بتظهر الأول. حتى ١٠٠ موقف مختلف، محفوظين في نسخة التقدم وعلى الجهاز.</p>
    <label className="form-label" htmlFor="highlight-filter">اعرض النقلات</label><select id="highlight-filter" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}><option value="all">كل النقلات الممتازة</option><option value="brilliant">Brilliant فقط</option></select>
    {shown.length ? <div className="highlight-grid">{shown.map(review => <button className="highlight-item" type="button" key={review.id} onClick={() => setSelected(review)}><span className={brilliantEvidence(review) ? 'brilliant-text' : 'accent-text'}>{brilliantEvidence(review) ? '!! نقلة عبقرية' : 'نقلة ممتازة'}</span><strong className="notation">{sanFor(review.fen, review.played)}</strong><span className="caption-2 muted">{new Date(review.createdAt).toLocaleDateString('ar-EG')} · {review.color === 'w' ? 'الأبيض' : 'الأسود'}{review.source === 'import' ? ' · مباراة مستوردة' : ''}</span><span className="body-6">راجع وشارك</span></button>)}</div> : <p className="body-3 muted">{filter === 'brilliant' ? 'لسه مفيش Brilliant محفوظة. كل نقلة ممتازة مش بالضرورة تضحية عبقرية.' : 'العب مباراة، وأول نقلة ممتازة مستقرة هتظهر هنا. تقدر كمان تحفظ تحليل مباراة PGN.'}</p>}
    {selected && <HighlightDetail review={selected} onClose={() => setSelected(null)} />}
  </section>;
}

function HighlightDetail({ review, onClose }: { review: Review; onClose: () => void }) {
  const frames = highlightFrames(review);
  const [step, setStep] = useState(1);
  const [explored, setExplored] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState('');
  const [media, setMedia] = useState<{ blob: Blob; filename: string; url: string } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const mediaRef = useRef<typeof media>(null);
  const busyRef = useRef(false);
  useEffect(() => () => { controller.current?.abort(); if (mediaRef.current) URL.revokeObjectURL(mediaRef.current.url); }, []);
  async function generate(video: boolean) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(video ? 'بنجهّز الفيديو…' : 'بنجهّز الصورة…'); setError(''); setPercent(0);
    const ctrl = new AbortController(); controller.current = ctrl;
    try {
      const blob = video ? await moveVideo(review, ctrl.signal, setPercent) : await moveImage(review, ctrl.signal);
      if (ctrl.signal.aborted) return;
      if (mediaRef.current) URL.revokeObjectURL(mediaRef.current.url);
      const next = { blob, filename: `naqlah-move.${video ? blob.type === 'video/mp4' ? 'mp4' : 'webm' : 'png'}`, url: URL.createObjectURL(blob) };
      mediaRef.current = next; setMedia(next);
    } catch (e) { if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'تعذّر تجهيز الملف.'); }
    finally { if (!ctrl.signal.aborted) { busyRef.current = false; setBusy(''); } }
  }
  async function download() { if (!media) return; try { await saveBlob(media.blob, media.filename); setError(''); } catch (e) { setError((e as Error).message); } }
  async function share() {
    if (!media) return;
    try { await navigator.share({ files: [new File([media.blob], media.filename, { type: media.blob.type })], title: 'نقلة من لعبي' }); }
    catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) setError('تعذّرت المشاركة المباشرة. نزّل الملف وشاركه من جهازك.'); }
  }
  const canShare = media && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([media.blob], media.filename, { type: media.blob.type })] });
  return <Modal title="راجع أفضل نقلاتك وشاركها" onClose={onClose}>
    <Board fen={explored ?? frames[step]} orientation={review.color} onMove={() => {}} disabled onPrevious={() => { setExplored(null); setStep(n => Math.max(0, n - 1)); }} onNext={() => { setExplored(null); setStep(n => Math.min(frames.length - 1, n + 1)); }} canPrevious={step > 0} canNext={step < frames.length - 1} brilliantReview={step === 1 && !explored ? review : null}>{step === 0 ? 'قبل النقلة' : step === 1 ? 'نقلتك' : 'من الخط المحسوب'}</Board>
    <div className="game-actions"><button type="button" className="button secondary" onClick={() => void generate(false)} disabled={!!busy}>جهّز صورة للمشاركة</button><button type="button" className="button secondary" onClick={() => void generate(true)} disabled={!!busy || !moveVideoType()}>جهّز فيديو للمشاركة</button></div>
    {!moveVideoType() && <p className="body-6 muted">الفيديو مش متاح في المتصفح ده. الصورة متاحة أوفلاين.</p>}
    {busy && <p className="body-6" role="status">{busy}{busy.includes('الفيديو') ? ` ${percent}٪ · خلّي الصفحة مفتوحة` : ''}</p>}
    {error && <p className="error-message" role="alert">{error}</p>}
    {media && <div className="share-preview">{media.blob.type.startsWith('video/') ? <video src={media.url} controls playsInline aria-label="فيديو النقلة" /> : <img src={media.url} alt="صورة النقلة جاهزة للمشاركة" />}<div className="game-actions"><button type="button" className="button primary" onClick={() => void download()}>نزّل {media.blob.type.startsWith('video/') ? 'الفيديو' : 'الصورة'}</button>{canShare && <button type="button" className="button secondary" onClick={() => void share()}>شارك الملف</button>}</div><p className="body-6 muted">الملف بيتجهّز على جهازك، من غير رفع بياناتك. الفيديو {media.blob.type === 'video/mp4' ? 'MP4' : media.blob.type.startsWith('video/') ? 'WebM' : 'والصورة PNG'}.</p></div>}
    <Coach review={review} busy="" onExplore={setExplored} onTrain={() => {}} />
  </Modal>;
}
