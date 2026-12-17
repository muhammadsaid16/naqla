import { useEffect, useState } from 'react';
import { DownloadSimple, CheckCircle, Cpu } from '@phosphor-icons/react';
import { Modal } from './Modal';
import { isAndroidApp } from '../lib/platform';
import { offlineStatus, prepareOffline, removeOffline, type OfflineStatus } from '../lib/offline';
import { engine } from '../lib/engine';
import { EngineSettings } from './EngineSettings';
type FileInfo={url:string;size:number;sha256:string};
type Release={version:string;apk:FileInfo;studio:FileInfo;stockfish:FileInfo};
const size=(bytes:number)=>(bytes/1048576).toFixed(1)+' ميجابايت';
export function OfflinePanel({onClose}:{onClose:()=>void}) {
  const native=isAndroidApp();
  const [status,setStatus]=useState<OfflineStatus|null>(null);
  const [release,setRelease]=useState<Release|null>(null);
  const [downloadError,setDownloadError]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [removing,setRemoving]=useState(false);
  const [progress,setProgress]=useState({done:0,total:0});
  const [test,setTest]=useState('');
  useEffect(()=>{
    let live=true;
    offlineStatus().then(value=>{if(live)setStatus(value);}).catch(()=>{if(live)setError('المتصفح منع الوصول لتخزين الأوفلاين. جرّب تطبيق أندرويد.');});
    if(!native)fetch('/downloads/release.json',{cache:'no-store'}).then(async response=>{if(!response.ok)throw new Error();const value=await response.json();if(!value||typeof value.version!=='string'||![value.apk,value.studio,value.stockfish].every(f=>f&&/^\/downloads\/[a-zA-Z0-9_.-]+$/.test(f.url)&&Number.isSafeInteger(f.size)&&f.size>0&&/^[a-f0-9]{64}$/.test(f.sha256)))throw new Error();if(live)setRelease(value);}).catch(()=>{if(live)setDownloadError('روابط التنزيل مش متاحة حاليًا. اتصل بالإنترنت وافتح النافذة تاني.');});
    return()=>{live=false;};
  },[native]);
  async function prepare(){setBusy(true);setError('');setProgress({done:0,total:0});try{await prepareOffline((done,total)=>setProgress({done,total}));setStatus(await offlineStatus());}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  async function verify(){setTest('بنفحص المحرك من ملفات الجهاز…');try{const result=await engine.search('6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',{nodes:10000});setTest(result.move?'الفحص نجح: المحرك حلّل موقفًا على جهازك.':'تعذّر الفحص.');}catch(e){setTest('تعذّر الفحص: '+(e as Error).message);}}
  return <Modal title="التطبيق والتعلّم أوفلاين" onClose={onClose}>
    {!native&&<section className="download-card"><span className="eyebrow">نقلة على أندرويد</span><h3 className="heading-5">اتعلّم حتى في وضع الطيران.</h3><p className="body-3 muted">التطبيق فيه الدروس والافتتاحيات والتمارين ومحرك Stockfish وشبكة NNUE مرفقين. يشتغل من أول فتح من غير إنترنت. أندرويد ٨ أو أحدث، مع Android System WebView مُحدّث.</p>{release?<><a className="button primary" href={release.apk.url} download><DownloadSimple size={20}/>حمّل تطبيق أندرويد APK</a><p className="body-6 muted">الإصدار {release.version} · {size(release.apk.size)} · تثبيت مباشر خارج Google Play. قد يطلب أندرويد السماح بالتثبيت من المتصفح؛ اسم التطبيق «نقلة».</p><details><summary>بصمة ملف APK للتحقق</summary><code className="file-checksum" dir="ltr">SHA-256: {release.apk.sha256}</code></details></>:<p className="body-6 muted" role="status">{downloadError||'بنجهّز روابط التنزيل…'}</p>}</section>}
    <EngineSettings/>
    <section className="download-card"><Cpu size={24}/><h3 className="title-2">{native?'مكتبتك ومحركك على الجهاز':'جهّز المتصفح من غير إنترنت'}</h3><p className="body-3 muted">{native?'كل المحتوى الأساسي والمحرك موجودين داخل التطبيق. لا تنزيل إضافي مطلوب، والبحث والتحليل بيشتغلوا على جهازك.':'نزّل كل الدروس والافتتاحيات والتمارين والخطوط والقطع وStockfish مرة واحدة. بنفحص الملفات قبل إعلان اكتمال التنزيل. افتح نفس عنوان الموقع ونفس المتصفح بعد قطع الإنترنت.'}</p>
    <p className={`body-6 ${status?.ready?'accent-text':'muted'}`} role="status">{status?.ready?<><CheckCircle size={18}/> {native?'المحتوى والمحرك مرفقين بالتطبيق':`نسخة أوفلاين كاملة محفوظة · ${size(status.size)}`}</>:status?'لسه مفيش نسخة أوفلاين كاملة.':'بنفحص الملفات المحفوظة…'}</p>
    {!native&&<button type="button" className="button primary" disabled={busy||removing} onClick={()=>void prepare()}>{busy?'جاري تنزيل الدروس والمحرك…':status?.ready?'حدّث نسخة الأوفلاين':'نزّل الدروس وStockfish للأوفلاين'}</button>}
    {busy&&<div className="offline-progress"><progress value={progress.done} max={progress.total||1} aria-label="تنزيل ملفات الأوفلاين"/><span className="body-6">{progress.done} من {progress.total||'…'} ملفات. خليك فاتح الموقع لحد اكتمال التنزيل.</span></div>}
    {error&&<p className="error-message" role="alert">{error}</p>}
    {(native||status?.ready)&&<><button type="button" className="button secondary" onClick={()=>void verify()}>افحص Stockfish على الجهاز</button><p className="body-6 muted" role="status">{test||'للتأكد الكامل: فعّل وضع الطيران، اقفل وافتح التطبيق أو الموقع، وجرّب نقلة ودرسًا.'}</p></>}
    {!native&&<p className="body-6 muted">قد يمسح المتصفح التنزيل لو المساحة ضاقت أو مسحت بيانات الموقع. النسخة المحمّلة على جهاز مش بتتنقل تلقائيًا لجهاز تاني. الروابط الخارجية وتحديثات التطبيق تحتاج إنترنت.</p>}
    {!native&&status?.ready&&<><button type="button" className="text-button danger-text" disabled={busy} onClick={()=>setRemoving(true)}>امسح تنزيل الأوفلاين</button>{removing&&<div className="learning-feedback"><p className="body-6">هنمسح ملفات المحتوى والمحرك المحمّلة للمتصفح. سجل تقدمك ومباراتك يفضلوا موجودين. هتحتاج إنترنت لفتح الموقع تاني.</p><div className="game-actions"><button type="button" className="button secondary" onClick={async()=>{try{await removeOffline();setStatus(await offlineStatus());setRemoving(false);}catch(e){setError((e as Error).message);}}}>أكد مسح التنزيل</button><button type="button" className="text-button" onClick={()=>setRemoving(false)}>احتفظ بالتنزيل</button></div></div>}</>}
    </section>
    {!native&&release&&<details className="download-card"><summary>المحرك ومشروع Android Studio</summary><p className="body-6 muted">Stockfish 19 lite مع شبكة NNUE المضمّنة في WASM. ملف ZIP للاحتفاظ بالمحرك وترخيصه؛ تجهيز المتصفح للاستخدام أوفلاين يتم بالزر أعلاه.</p><a className="button secondary" href={release.stockfish.url} download>نزّل حزمة Stockfish ZIP · {size(release.stockfish.size)}</a><p className="body-6 muted">مشروع Android Studio كامل، مع المحتوى المرفق وتعليمات البناء. مفاتيح توقيع الإصدار غير موجودة في المشروع.</p><a className="button secondary" href={release.studio.url} download>نزّل مشروع Android Studio · {size(release.studio.size)}</a></details>}
    <p className="body-6 muted">تقدم التطبيق منفصل عن المتصفح. انقل تقدمك بتصدير JSON واسترجاعه من «بياناتك وخصوصيتك». مسح بيانات التطبيق أو حذفه يمسح السجل المحلي؛ احتفظ بنسخة.</p>
  </Modal>;
}
