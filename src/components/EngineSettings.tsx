import { useEffect, useRef, useState } from 'react';
import { engine } from '../lib/engine';
import { deleteFullEngine, downloadFullEngine, FULL_ENGINE, hasFullEngine } from '../lib/engine-pack';

export function EngineSettings(){
  const [available,setAvailable]=useState(false),[edition,setEdition]=useState(engine.edition);
  const [busy,setBusy]=useState(false),[done,setDone]=useState(0),[message,setMessage]=useState('');
  const controller=useRef<AbortController|null>(null),mounted=useRef(true);
  useEffect(()=>{mounted.current=true;void hasFullEngine().then(setAvailable).catch(()=>{});return()=>{mounted.current=false;controller.current?.abort();};},[]);
  async function select(full:boolean){
    setBusy(true);setMessage('بنجهّز المحرك…');
    try{await engine.select(full?'full':'lite');if(mounted.current){setEdition(engine.edition);setMessage(full?'المحرك الكامل جاهز. التحليل القادم هيستخدمه على جهازك.':'المحرك الخفيف جاهز.');}}
    catch(error){await engine.select('lite').catch(()=>{});if(mounted.current){setEdition(engine.edition);setMessage((error as Error).message+' المحرك الخفيف متاح.');}}
    finally{if(mounted.current)setBusy(false);}
  }
  async function download(){
    const ctrl=new AbortController();controller.current=ctrl;setBusy(true);setDone(0);setMessage('خليك فاتح النافذة لحد اكتمال التنزيل والتحقق.');
    try{await downloadFullEngine(bytes=>{if(mounted.current)setDone(bytes);},ctrl.signal);if(!mounted.current)return;setAvailable(true);await select(true);}
    catch(error){if(mounted.current)setMessage(ctrl.signal.aborted?'التنزيل اتلغى. المحرك الحالي يفضل شغال.':(error as Error).message);}
    finally{if(mounted.current)setBusy(false);controller.current=null;}
  }
  return <section className="download-card" aria-label="قوة محرك التحليل">
    <h3 className="title-2">قوة محرك التحليل</h3>
    <p className="body-3">المستخدم حاليًا: Stockfish 19 {edition==='full'?'Full NNUE':'Lite'}.</p>
    <p className="body-6 muted">النسخة الكاملة بشبكة NNUE أكبر وأقوى من Lite. تنزيل اختياري {Math.ceil(FULL_ENGINE.size/1048576)} ميجابايت، محفوظ للأوفلاين في نفس المتصفح أو التطبيق. تحتاج ذاكرة أكبر؛ تقدر ترجع للنسخة الخفيفة في أي وقت.</p>
    <div className="game-actions">
      <button type="button" className="button secondary" disabled={busy||edition==='lite'} onClick={()=>void select(false)}>استخدم Lite</button>
      {available?<button type="button" className="button primary" disabled={busy||edition==='full'} onClick={()=>void select(true)}>استخدم Full NNUE</button>:<button type="button" className="button primary" disabled={busy} onClick={()=>void download()}>نزّل Stockfish الكامل</button>}
    </div>
    {busy&&controller.current&&<div className="offline-progress"><progress aria-label="تنزيل المحرك الكامل" value={done} max={FULL_ENGINE.size}/><span className="body-6">{(done/1048576).toFixed(1)} من {(FULL_ENGINE.size/1048576).toFixed(1)} ميجابايت{done===FULL_ENGINE.size?' · بنتحقق من الملف ونجهّز المحرك…':''}</span><button type="button" className="text-button" onClick={()=>controller.current?.abort()}>إلغاء تنزيل المحرك</button></div>}
    {message&&<p className="body-6 muted" role="status">{message}</p>}
    {available&&<button type="button" className="text-button" disabled={busy} onClick={async()=>{setBusy(true);try{await engine.select('lite');await deleteFullEngine();setAvailable(false);setEdition('lite');setMessage('تم مسح المحرك الكامل. المحرك الخفيف جاهز.');}catch(error){setMessage((error as Error).message);}finally{setBusy(false);}}}>امسح تنزيل المحرك الكامل</button>}
    <p className="body-6 muted">تحليل المدرب يعمل بالقوة الكاملة للمحرك المختار. مستوى البوت منفصل، عشان تقدر تتعلّم ضد خصم مناسب. القوة الفعلية تتأثر بالجهاز ووقت البحث؛ مفيش مقارنة مقاسة مع Chess.com حاليًا.</p>
  </section>;
}
