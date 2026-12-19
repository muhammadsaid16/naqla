import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BookOpen, Brain, ChartBar, Check, Checkerboard, Cpu, DownloadSimple, Horse, ShieldCheck, Target, Trash, DotsThree, X } from '@phosphor-icons/react';
import { Learning } from './components/Learning';
import {UiVersionSwitcher} from './ui/UiVersions';
import { readBackup } from './lib/backup';
import { ensureDailyPlan, recordLesson, recordPractical } from './lib/learning';
import { saveCalculation } from './lib/calculation';
import { recordMatch, toggleFavorite, newCup } from './lib/play-modes';
import { saveGameReviews } from './lib/coach-insights';
import { saveCoachAttempt, saveCoachHelp } from './lib/coach';
import { saveEndgameRun } from './lib/endgames';
import { localDate } from './lib/progress';
const Play=lazy(()=>import('./components/Play').then(m=>({default:m.Play})));
const OnlineHub=lazy(()=>import('./components/OnlineHub').then(m=>({default:m.OnlineHub})));
const OfflinePanel=lazy(()=>import('./components/OfflinePanel').then(m=>({default:m.OfflinePanel})));
const TrialPanel=lazy(()=>import('./components/TrialPanel').then(m=>({default:m.TrialPanel})));
import { readProgressStorage, persistProgress, downloadJson, downloadText, type StorageIssue } from './lib/storage';
import {PracticeHub} from './components/PracticeHub';
import {saveRushRun,saveVisionRun,rushPuzzle} from './lib/training-records';
import { ProgressView } from './components/ProgressView';
const Openings=lazy(()=>import('./components/Openings').then(m=>({default:m.Openings})));
import { Modal } from './components/Modal';
import { engine } from './lib/engine';
import { isAndroidApp } from './lib/platform';
import { allPuzzles, freshProgress, recordAttempt, recordOpening, STORAGE_KEY } from './lib/progress';
import type { Assessment, PlanItem, Progress, Puzzle, Review } from './lib/types';

type Tab = 'learn' | 'play' | 'openings' | 'practice' | 'progress';
const ANDROID_APK_URL = '/downloads/naqlah-0.12.1.apk';
const nav = [
  { id: 'play' as Tab, label: 'العب واتعلّم', short: 'العب', icon: Checkerboard },
  { id: 'learn' as Tab, label: 'خطتك', short: 'مدرّبي', icon: Brain },
  { id: 'openings' as Tab, label: 'الافتتاحيات', short: 'افتتاحيات', icon: BookOpen },
  { id: 'practice' as Tab, label: 'تمارينك', icon: Target },
  { id: 'progress' as Tab, label: 'تقدّمك', icon: ChartBar },
];
function getTab(): Tab | 'missing' { const hash = window.location.hash.slice(1).split('/')[0]; return hash === 'main-content' ? 'play' : !hash || nav.some(n => n.id === hash) ? (hash || 'play') as Tab : 'missing'; }
function isOnlineRoute() { return /^#play\/(online|tournament)(?:\/|$)/.test(location.hash); }

export default function App() {
  const [tab, setTab] = useState<Tab | 'missing'>(getTab);
  const [initialStorage]=useState(readProgressStorage);
  const [progress, setProgress] = useState(() => ensureDailyPlan(initialStorage.progress));
  const [storageIssue,setStorageIssue]=useState<StorageIssue>(initialStorage.issue);
  const [storageRetry,setStorageRetry]=useState(0);
  const storedRaw=useRef(initialStorage.raw);
  const [routeTarget, setRouteTarget] = useState('');
  const [routeRun, setRouteRun] = useState(0);
  const [openingTraining, setOpeningTraining] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<Progress | null>(null);
  const [backupError, setBackupError] = useState('');
  const backupRead = useRef(0);
  const [ready, setReady] = useState(false);
  const [engineError, setEngineError] = useState('');
  const [toast, setToast] = useState('');
  const [onlineOpen,setOnlineOpen]=useState(isOnlineRoute);
  const [modal, setModal] = useState<'method' | 'privacy' | 'reset' | 'terms' | 'import' | 'trial' | 'offline' | 'more' | null>(null);
  const due = allPuzzles(progress).filter(p => !progress.schedules[p.id] || progress.schedules[p.id].due <= Date.now()).length;

  useEffect(()=>{const open=()=>{setRouteTarget('');setOnlineOpen(true);setTab('play');location.hash='play/online';window.scrollTo({top:0,behavior:'instant'});};window.addEventListener('naqlah:online',open);return()=>window.removeEventListener('naqlah:online',open);},[]);
  useEffect(()=>{const notice=(event:Event)=>setToast((event as CustomEvent<string>).detail);window.addEventListener('naqlah:notice',notice);return()=>window.removeEventListener('naqlah:notice',notice);},[]);
  function bootEngine() { setEngineError(''); engine.init().then(() => setReady(true)).catch(e => setEngineError(e instanceof Error ? e.message : 'تعذّر تحميل المحرك.')); }
  useEffect(() => { bootEngine(); const update = () => {setTab(getTab());setOnlineOpen(isOnlineRoute());}; window.addEventListener('hashchange', update); return () => window.removeEventListener('hashchange', update); }, []);
  useEffect(() => {
    if(storageIssue==='corrupt'||storageIssue==='conflict')return;
    const result=persistProgress(progress,storedRaw.current);
    storedRaw.current=result.raw;setStorageIssue(result.issue);
  }, [progress,storageRetry,storageIssue]);
  useEffect(()=>{
    const changed=(event:StorageEvent)=>{if((event.key===STORAGE_KEY||event.key===null)&&event.newValue!==storedRaw.current)setStorageIssue('conflict');};
    window.addEventListener('storage',changed);return()=>window.removeEventListener('storage',changed);
  },[]);
  useEffect(() => { const refresh=()=>setProgress(old=>ensureDailyPlan(old)); const timer=setInterval(refresh,60000); window.addEventListener('focus',refresh); return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);}; }, []);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 6500); return () => clearTimeout(timer); }, [toast]);
  function navigate(next: Tab, target = '') { setOnlineOpen(false);setRouteTarget(target); setRouteRun(n => n+1); setOpeningTraining(false); window.location.hash = next; setTab(next); window.scrollTo({ top: 0, behavior: 'instant' }); }
  function openOpening(id: string, train = false) { navigate('openings', id); setOpeningTraining(train); }
  function onTask(item: PlanItem) { if(item.kind === 'coach') navigate('learn','coach:'); else if(item.kind === 'endgame') navigate('learn','endgame:'+item.target); else if(item.kind === 'opening') openOpening(item.target,true); else navigate(item.kind === 'puzzle' ? 'practice' : item.kind === 'lesson' ? 'learn' : 'play', item.target); }
  function onAssessment(value: Assessment) {
    setProgress(old => { const next = { ...old, assessment: value, sessions: [...new Set([...old.sessions,localDate(value.at)])].slice(-366), plans: { ...old.plans } }; const today=localDate(Date.now()); if(!next.plans[today]?.done.length) delete next.plans[today]; return ensureDailyPlan(next); });
  }
  async function importBackup(file?: File) {
    const run = ++backupRead.current;
    if(!file) return;
    setBackupError('');
    try { if(file.size>5*1024*1024) throw new Error('اختار ملف تقدم أصغر من ٥ ميجابايت.'); const raw=await file.text(); const imported=readBackup(raw); if(run!==backupRead.current)return; setPendingBackup(imported); setModal('import'); }
    catch(error) { if(run===backupRead.current)setBackupError((error as Error).message); }
  }
  function onReview(review: Review, evidence?: import('./lib/types').GameEvidence) { setProgress(previous => saveGameReviews(previous, [review], evidence)); }
  function onAttempt(puzzle: Puzzle, correct: boolean, assisted: boolean) { setProgress(previous => recordAttempt(puzzle.id.startsWith('level-')&&!previous.puzzles.some(p=>p.id===puzzle.id)?{...previous,puzzles:[puzzle,...previous.puzzles].slice(0,150)}:previous, puzzle, correct, assisted)); }
  function openCoachPuzzle(puzzle:Puzzle){setProgress(old=>old.puzzles.some(p=>p.id===puzzle.id)?old:{...old,puzzles:[puzzle,...old.puzzles].slice(0,150)});navigate('learn','coach:'+puzzle.id);}
  function onOpeningComplete(id: string, mode: 'learn' | 'train', assisted: boolean) { setProgress(previous => recordOpening(previous, id, mode, assisted)); }
  function exportData() { downloadJson(progress,'naqlah-progress.json'); }
  function replaceProgress(next:Progress) {
    const result = persistProgress(next, localStorage.getItem(STORAGE_KEY), true);
    if (result.issue) throw new Error('تعذّر حفظ التقدم.');
    storedRaw.current=result.raw;setStorageIssue(null);setProgress(next);
  }
  const title = tab === 'learn' ? 'مدرّبك. وخطوتك الجاية.' : tab === 'openings' ? 'افهم البداية. وابني عليها.' : tab === 'practice' ? 'خلّي الفكرة تثبت.' : tab === 'progress' ? 'شوف رحلتك على الرقعة.' : 'كل نقلة بتعلّمك.';
  const description = tab === 'learn' ? 'اعرف نقطة بدايتك، افهم الفكرة، وطبّقها على الرقعة.' : tab === 'openings' ? 'اتعلّم خطة الافتتاح، وجرّب نقلاته بنفسك على الرقعة.' : tab === 'practice' ? 'مواقف قصيرة، تفكير أعمق. راجع اللي محتاجه، في وقته.' : tab === 'progress' ? 'تقدّم حقيقي من لعبك وإجاباتك، خطوة بخطوة.' : 'جرّب بنفسك، افهم اختياراتك، وخد معاك فكرة جديدة.';

  return <div data-page={tab} className={`app-layout ${tab==='play'?'play-layout':''} ${tab==='play'&&onlineOpen?'online-layout':''}`}>
    <a className="skip-link" href="#main-content">انتقل للمحتوى</a>
    <aside className="sidebar">
      <a className="brand" href="#play" onClick={e => { e.preventDefault(); navigate('play'); }} aria-label="نقلة، مساحة التدريب"><span className="brand-icon"><Horse size={34} weight="fill" /></span><span><strong>نقلة<span className="brand-period">.</span></strong><span className="caption-2 muted">كل نقلة بتعلّمك</span></span></a>

      <nav aria-label="التنقل الرئيسي">{nav.map(item => <button type="button" key={item.id} className={`nav-item ${tab === item.id ? 'active' : ''}`} aria-label={item.label} aria-current={tab === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}><item.icon size={22} weight={tab === item.id ? 'fill' : 'regular'} /><span className="nav-label">{item.id==='learn'?'مدرّبي':item.id==='play'?'العب':item.label}</span><span className="nav-label-short" aria-hidden="true">{'short' in item ? item.short : item.label}</span>{item.id === 'practice' && due > 0 && <span className="nav-count">{due}</span>}</button>)}</nav>
      <section className="sidebar-prompt compact-prompt"><span className="prompt-icon"><BookOpen size={22} weight="duotone" /></span><h2 className="title-3">خطوتك الجاية</h2><p className="body-6 muted">{progress.reviews.length ? `عندك ${due} مواقف جاهزة للمراجعة. خلّي آخر غلطة بداية لفكرة جديدة.` : 'ابدأ بمباراة هادية، أو جرّب موقف قصير في التمارين.'}</p><button type="button" className="text-button accent-text" onClick={() => navigate('learn')}>افتح خطتك</button></section>
      <div className="sidebar-bottom"><button type="button" className="nav-item" aria-label="إزاي بنتعلّم؟" onClick={() => setModal('method')}><Brain size={20} /><span>إزاي بنتعلّم؟</span></button><button type="button" className="nav-item" aria-label="بياناتك وخصوصيتك" onClick={() => setModal('privacy')}><ShieldCheck size={20} /><span>بياناتك وخصوصيتك</span></button><div className="local-profile"><span className="profile-initial">أ</span><div><span className="title-4">مساحتك الشخصية</span><span className="caption-2 muted">محفوظة على جهازك</span></div><span className="local-badge">محلي</span></div></div>
    </aside>
    <div className="main-shell">
      <header className="topbar"><UiVersionSwitcher/><div className="breadcrumb"><span className="caption-2 muted">مساحة التدريب</span><span className="breadcrumb-slash">/</span><span className="title-4">{nav.find(n => n.id === tab)?.label ?? 'صفحة غير موجودة'}</span></div><div className="topbar-end"><button type="button" className="app-download-trigger text-button" aria-label="التطبيق والتعلم أوفلاين" onClick={()=>setModal('offline')}><DownloadSimple size={20}/><span>التطبيق والأوفلاين</span></button><button type="button" aria-label="إعدادات قوة المحرك" onClick={()=>setModal('offline')} className={`text-button engine-status ${ready ? 'ready' : ''}`}><Cpu size={16} /><span>{engineError ? 'المحرك غير متاح' : ready ? 'المحرك جاهز' : 'تجهيز المحرك'}</span></button><button type="button" className="icon-button" aria-label="المزيد" onClick={()=>setModal('more')}><DotsThree size={24}/></button><span className="version-badge">تجريبية 0.12</span></div></header>
      <main id="main-content" tabIndex={-1}>
        <header className={`page-heading ${tab==='play'?'play-page-heading':''}`}><div><span className="eyebrow">{tab === 'learn' ? 'مسارك اليومي' : tab === 'play' ? 'اللعب بداية الفهم' : tab === 'openings' ? 'الافتتاحيات خطوة بخطوة' : tab === 'practice' ? 'مساحة التركيز' : 'سجلّك الشخصي'}</span><h1 className="heading-3">{title}</h1><p className="body-3 muted">{description}</p></div>{!isAndroidApp()&&<div className="page-heading-download"><a className="button primary android-download-button" href={ANDROID_APK_URL}><DownloadSimple size={20} aria-hidden="true"/><span>حمّل تطبيق أندرويد</span></a><span className="body-6 muted">أندرويد ٨ أو أحدث · يعمل أوفلاين</span></div>}</header>
        {storageIssue&&<section className="storage-notice" role="alert"><strong>{storageIssue==='corrupt'?'سجلّك المحفوظ محتاج استرجاع.':storageIssue==='conflict'?'السجل اتغيّر في نافذة تانية.':'الحفظ على الجهاز مش متاح حاليًا.'}</strong><p className="body-6">{storageIssue==='corrupt'?'احتفظنا بالنسخة الأصلية من غير تعديل. التدريب الحالي مؤقت لحد ما تسترجع نسخة سليمة أو تختار مسح السجل.':storageIssue==='conflict'?'وقفنا الحفظ هنا عشان ما نستبدلش التقدم الأحدث. نزّل شغلك الحالي قبل إعادة التحميل.':'شغلك الحالي موجود في الصفحة فقط. نزّل نسخة قبل ما تقفلها، واسمح بتخزين بيانات الموقع.'}</p><div className="game-actions"><button className="button secondary" type="button" onClick={exportData}>نزّل تقدمي الحالي</button>{storageIssue==='corrupt'&&initialStorage.raw!==null&&<button className="button secondary" type="button" onClick={()=>downloadText(initialStorage.raw!,'naqlah-recovery-original.json')}>نزّل السجل الأصلي للاسترجاع</button>}<button className="button secondary" type="button" onClick={()=>setModal('privacy')}>النسخ والاسترجاع</button>{storageIssue==='conflict'?<button type="button" className="button secondary" onClick={()=>window.location.reload()}>حمّل السجل الأحدث</button>:storageIssue==='unavailable'&&<button type="button" className="button secondary" onClick={()=>setStorageRetry(n=>n+1)}>جرّب الحفظ تاني</button>}</div></section>}

        {engineError && !onlineOpen && <div className="engine-error error-message" role="alert"><span>{engineError}</span><button type="button" className="button secondary" onClick={bootEngine}>حاول تاني</button></div>}
        <Suspense fallback={<p className="body-3 muted" role="status">بنجهّز مساحة التدريب…</p>}>
        {tab === 'learn' && <Learning onOpening={id=>openOpening(id)} onDefense={id=>navigate('play','scenario:'+id)} onCoachHelp={(id,level)=>setProgress(old=>saveCoachHelp(old,id,level))} onCoach={value=>setProgress(old=>saveCoachAttempt(old,value))} onCalculation={value=>setProgress(old=>saveCalculation(old,value))} onScenarios={()=>navigate('play','scenarios')} ready={ready} onPractical={value=>setProgress(old=>recordPractical(old,value))} onEndgame={run=>setProgress(old=>saveEndgameRun(old,run))} key={routeRun} progress={progress} initialLesson={routeTarget} onAssessment={onAssessment} onLesson={(id,passed) => setProgress(old => recordLesson(old,id,passed))} onTask={onTask} onPractice={id => navigate('practice',id)} />}
        {tab === 'play' && (onlineOpen?<OnlineHub savedToken={progress.onlineToken} onToken={token=>setProgress(old=>old.onlineToken===token?old:{...old,onlineToken:token})} onMatch={m=>setProgress(old=>recordMatch(old,m))} notify={setToast} onClose={()=>navigate('play')}/>:<Play progress={progress} onMatch={m=>setProgress(old=>recordMatch(old,m))} onFavorite={id=>setProgress(old=>toggleFavorite(old,id))} onCup={()=>setProgress(old=>({...old,botCup:newCup()}))} key={routeRun} initialScenario={routeTarget?.startsWith('scenario:') ? routeTarget.slice(9) : undefined} onCoach={id=>navigate('learn','coach:'+id)} externalPaused={modal!==null} showScenarios={routeTarget==='scenarios'} ready={ready} onReview={onReview} onTrain={id => navigate('practice',id)} notify={setToast} onOpening={id => openOpening(id)} onLesson={id => navigate('learn',id)} onImported={(reviews,evidence) => setProgress(old => saveGameReviews(old,reviews,evidence))} />)}
        {tab === 'openings' && <Openings key={routeRun} initialId={routeTarget} initialTraining={openingTraining} progress={progress} onComplete={onOpeningComplete} ready={ready} />}
        {tab === 'practice' && <PracticeHub key={routeRun} initialId={routeTarget} ready={ready} progress={progress} onAttempt={onAttempt} onRush={run=>setProgress(old=>saveRushRun(old,run))} onVision={run=>setProgress(old=>saveVisionRun(old,run))} onToken={token=>setProgress(old=>old.onlineToken===token?old:{...old,onlineToken:token})} onLevelCoach={openCoachPuzzle} onCoach={attempt=>openCoachPuzzle(rushPuzzle(attempt))} />}
        {tab === 'progress' && <ProgressView progress={progress} onPractice={() => navigate('practice')} onOpenings={() => navigate('openings')} onLearn={() => navigate('learn')} />}
        {tab === 'missing' && <section className="not-found"><Horse size={64} /><h2 className="heading-4">النقلة دي خارج الرقعة.</h2><p className="body-3 muted">العنوان مش موجود. ارجع لمساحة التدريب وكمّل رحلتك.</p><button type="button" className="button primary" onClick={() => navigate('play')}>ارجع للرقعة</button></section>}
        </Suspense>
        {!progress.onboarded&&!onlineOpen&&tab==='play'&&<section className="welcome-card"><div><span className="eyebrow">أهلًا بيك في نقلة</span><h2 className="heading-5">ابدأ من مستواك، وامشِ خطوة خطوة.</h2><p className="body-3 muted">١. جرّب الاختبار العملي. ٢. اتعلّم وطبّق من خطتك. ٣. ارجع لاختبار مختلف وراجع قراراتك. النسخة تجريبية، وتقدمك محفوظ على المتصفح ده؛ نزّل نسخة عشان تحتفظ بيه.</p></div><div className="game-actions"><button type="button" className="button primary" onClick={()=>{setProgress(old=>({...old,onboarded:true}));navigate('learn');}}>ابدأ مسار التعلّم</button><button type="button" className="text-button" onClick={()=>{setProgress(old=>({...old,onboarded:true}));location.hash='play/game';}}>خلّيني أستكشف الرقعة</button></div></section>}
      </main>
      <footer className="app-footer"><span className="caption-2 muted">نقلة · مساحة صغيرة لتفكير أعمق</span><div><button type="button" className="text-button caption-2" onClick={()=>setModal('offline')}>حمّل التطبيق · الأوفلاين</button><button type="button" className="text-button caption-2" onClick={()=>setModal('trial')}>ملاحظات التجربة</button><a className="caption-2" href="/pilot.html" target="_blank" rel="noreferrer">دليل التجربة</a><button type="button" className="text-button caption-2" onClick={() => setModal('privacy')}>الخصوصية</button><button type="button" className="text-button caption-2" onClick={() => setModal('terms')}>عن النسخة</button><a className="caption-2" href="/licenses.html" target="_blank" rel="noreferrer">المصادر والتراخيص</a></div></footer>
    </div>
    {toast && <div className="toast" role="status"><Check size={20} /><span className="body-6">{toast}</span><button type="button" className="icon-button" onClick={() => setToast('')} aria-label="إخفاء الرسالة"><X size={18} /></button></div>}
    {modal==='more'&&<Modal title="المزيد" onClose={()=>setModal(null)}><div className="more-actions"><button type="button" className="button secondary" onClick={()=>setModal('offline')}>التطبيق والأوفلاين</button><button type="button" className="button secondary" onClick={()=>{setModal(null);navigate('openings');}}>الافتتاحيات</button><button type="button" className="button secondary" onClick={()=>{setModal(null);navigate('progress');}}>التقدم والنتائج</button><button type="button" className="button secondary" onClick={()=>setModal('privacy')}>النسخ والخصوصية</button><button type="button" className="button secondary" onClick={()=>setModal('method')}>إزاي المدرب بيفكر؟</button><button type="button" className="button secondary" onClick={()=>setModal('trial')}>ملاحظات التجربة</button></div></Modal>}
    {modal==='offline'&&<Suspense fallback={<p className="toast" role="status">بنجهّز التنزيلات…</p>}><OfflinePanel onClose={()=>setModal(null)}/></Suspense>}
    {modal==='trial'&&<Suspense fallback={<p className="toast" role="status">بنجهّز الملاحظات…</p>}><TrialPanel progress={progress} page={tab} onClose={()=>setModal(null)} onSave={(feedback,id)=>setProgress(old=>({...old,pilotId:id,feedback:[...old.feedback,feedback].slice(-20)}))} onExport={id=>setProgress(old=>({...old,pilotId:id}))}/></Suspense>}
    {modal === 'method' && <Modal title="مدرّب مبني على الخوارزميات" onClose={() => setModal(null)}><div className="method-steps"><article><span className="step-number">١</span><div><h3 className="title-3">نحلّل النقلات</h3><p className="body-6 muted">Stockfish يبحث في البدائل. نقارن نقلتك بأفضل نتيجة من نفس الموقف وبنفس ميزانية البحث، ونعيد البحث للأخطاء المهمة.</p></div></article><article><span className="step-number">٢</span><div><h3 className="title-3">نتحقق من الفكرة</h3><p className="body-6 muted">قواعد واضحة تكشف الشوكة مع الكش، والقطع المكشوفة، والمات والترقية. لما السبب مش واضح، بنعرض الخط المحسوب من غير تخمين.</p></div></article><article><span className="step-number">٣</span><div><h3 className="title-3">نختار تدريبك</h3><p className="body-6 muted">المراجعة المستحقة ونقطة ضعفك والمواقف من لعبك يحددوا ترتيب التمارين. نجاح مستقل يحدد مراجعة بعد يوم، ثم ٣ أيام، ثم فترات أطول. المساعدة ترجع الموقف بعد ١٠ دقايق.</p></div></article></div><p className="inline-note body-6">التقييم محدود بميزانية البحث، ودرجات المهارات تقديرات تدريبية. Stockfish يستخدم شبكة NNUE لتقييم المواقف؛ التطبيق لا يستخدم نموذج محادثة.</p><button type="button" className="button primary full" onClick={() => { setModal(null); navigate('play'); }}>ارجع للرقعة</button></Modal>}
    {modal === 'privacy' && <Modal title="بياناتك على جهازك" onClose={() => setModal(null)}><p className="body-3 muted">المباراة، الأخطاء، التمارين والتقدم محفوظين في تخزين المتصفح المحلي. التحليل بيشتغل داخل جهازك، والتقدم مفيهوش مزامنة تلقائية بين الأجهزة. خدمة الأونلاين تحفظ اسم اللعب ونقلات مباريات البشر وقرارات منافسة الألغاز ونتائجها وترتيبها. نسخة التقدم تضم مفتاح استرجاع هوية اللعب؛ احتفظ بيها لنفسك.</p><p className="body-3 muted">مسح بيانات المتصفح يمسح سجلّك. في المتصفح ملفات الموقع والمحرك بتتحمّل من الاستضافة، وفي تطبيق أندرويد مرفقين محليًا، لكن نقلاتك مش بتتبعت لخدمة تحليل أو لنموذج محادثة.</p><button type="button" className="button secondary full" onClick={exportData}><DownloadSimple size={18} />نزّل نسخة من تقدمك JSON</button><label className="form-label" htmlFor="progress-file">استرجع تقدمك من ملف JSON</label><input id="progress-file" type="file" accept=".json,application/json" onChange={e => { void importBackup(e.target.files?.[0]); e.target.value=''; }} /><p className="body-6 muted">الاسترجاع يستبدل سجل التدريب بعد عرض ملخص وتأكيدك. المباراة الحالية لا تدخل ضمن ملف التقدم؛ نزّلها بصيغة PGN بشكل منفصل.</p>{backupError && <p className="error-message" role="alert">{backupError}</p>}<button type="button" className="text-button danger-text" onClick={() => setModal('reset')}><Trash size={18} />امسح سجل التدريب</button></Modal>}
    {modal === 'import' && pendingBackup && <Modal title="استرجاع نسخة التقدم" onClose={() => {setPendingBackup(null);setModal('privacy');}}><p className="body-3 muted">الملف فيه {pendingBackup.reviews.length} نقلة محللة، و{pendingBackup.puzzles.length} تمرين من اللعب، و{Object.keys(pendingBackup.lessons).length} دروس. الاسترجاع يستبدل سجل التدريب الحالي على الجهاز ده؛ المباراة الحالية تفضل موجودة.</p><button type="button" className="button secondary full" onClick={exportData}>نزّل سجلي الحالي قبل الاستبدال</button>{backupError && <p role="alert" className="error-message">{backupError}</p>}<div className="modal-actions"><button type="button" className="button primary" onClick={() => {try { const next=ensureDailyPlan(pendingBackup); replaceProgress(next); setPendingBackup(null); setModal(null); setToast('اتسترجع تقدمك بنجاح.'); } catch {setBackupError('تعذّر حفظ النسخة. سجلك الحالي لم يتغير.');}}}>استبدل سجلي بالنسخة</button><button type="button" className="button secondary" onClick={() => {setPendingBackup(null);setModal('privacy');}}>إلغاء الاسترجاع</button></div></Modal>}
    {modal === 'reset' && <Modal title="مسح سجل التدريب؟" onClose={() => setModal('privacy')}><p className="body-3 muted">ده هيمسح التقدم والتمارين الناتجة من لعبك نهائيًا من المتصفح ده. المباراة الحالية هتفضل محفوظة.</p>{backupError&&<p className="error-message" role="alert">{backupError}</p>}<div className="modal-actions"><button type="button" className="button danger" onClick={() => { try{replaceProgress(ensureDailyPlan(freshProgress()));setModal(null);setToast('اتمسح سجل التدريب. تقدر تبدأ من جديد.');}catch{setBackupError('تعذّر مسح السجل. اسمح بالتخزين وحاول تاني.');} }}>امسح السجل</button><button type="button" className="button secondary" onClick={() => setModal('privacy')}>احتفظ بسجلي</button></div></Modal>}
    {modal === 'terms' && <Modal title="عن النسخة التجريبية 0.12" onClose={() => setModal(null)}><p className="body-3 muted">نقلة أداة تدريب تجريبية بالعربي. تحليل Stockfish 19 محدود بموارد الجهاز وميزانية البحث، ومش ضمان لأفضل لعب مطلق أو لأي تصنيف شطرنج.</p><p className="body-3 muted">استخدم التحليل للتعلّم ومراجعة مبارياتك، والتزم بقواعد المنصة أو البطولة اللي بتلعب عليها. تقديرات المهارات داخلية ومش تصنيفًا رسميًا.</p><a className="button secondary" href="/licenses.html" target="_blank" rel="noreferrer">المصادر والتراخيص</a></Modal>}
  </div>;
}
