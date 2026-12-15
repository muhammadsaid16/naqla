import { useEffect, useRef, useState } from 'react';
import { BookOpen, Brain, ChartBar, Check, Checkerboard, Cpu, DownloadSimple, Horse, ShieldCheck, Target, Trash, X } from '@phosphor-icons/react';
import { Play } from './components/Play';
import { Practice } from './components/Practice';
import { ProgressView } from './components/ProgressView';
import { Openings } from './components/Openings';
import { Modal } from './components/Modal';
import { engine } from './lib/engine';
import { addReview, allPuzzles, freshProgress, loadProgress, recordAttempt, recordOpening, STORAGE_KEY } from './lib/progress';
import type { Puzzle, Review } from './lib/types';

type Tab = 'play' | 'openings' | 'practice' | 'progress';
const nav = [
  { id: 'play' as Tab, label: 'العب واتعلّم', icon: Checkerboard },
  { id: 'openings' as Tab, label: 'الافتتاحيات', icon: BookOpen },
  { id: 'practice' as Tab, label: 'تمارينك', icon: Target },
  { id: 'progress' as Tab, label: 'تقدّمك', icon: ChartBar },
];
function getTab(): Tab | 'missing' { const hash = window.location.hash.slice(1); return hash === 'main-content' ? 'play' : !hash || nav.some(n => n.id === hash) ? (hash || 'play') as Tab : 'missing'; }

export default function App() {
  const [tab, setTab] = useState<Tab | 'missing'>(getTab);
  const [progress, setProgress] = useState(loadProgress);
  const [ready, setReady] = useState(false);
  const [engineError, setEngineError] = useState('');
  const [toast, setToast] = useState('');
  const [modal, setModal] = useState<'method' | 'privacy' | 'reset' | 'terms' | null>(null);
  const storageWarning = useRef(false);
  const due = allPuzzles(progress).filter(p => !progress.schedules[p.id] || progress.schedules[p.id].due <= Date.now()).length;

  function bootEngine() { setEngineError(''); engine.init().then(() => setReady(true)).catch(e => setEngineError(e instanceof Error ? e.message : 'تعذّر تحميل المحرك.')); }
  useEffect(() => { bootEngine(); const update = () => setTab(getTab()); window.addEventListener('hashchange', update); return () => window.removeEventListener('hashchange', update); }, []);
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(progress)); }
    catch { if (!storageWarning.current) { setToast('تعذّر حفظ التقدم. اسمح بتخزين بيانات الموقع من إعدادات المتصفح.'); storageWarning.current = true; } }
  }, [progress]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 6500); return () => clearTimeout(timer); }, [toast]);
  function navigate(next: Tab) { window.location.hash = next; setTab(next); window.scrollTo({ top: 0, behavior: 'instant' }); }
  function onReview(review: Review) { setProgress(previous => addReview(previous, review)); }
  function onAttempt(puzzle: Puzzle, correct: boolean, assisted: boolean) { setProgress(previous => recordAttempt(previous, puzzle, correct, assisted)); }
  function onOpeningComplete(id: string, mode: 'learn' | 'train', assisted: boolean) { setProgress(previous => recordOpening(previous, id, mode, assisted)); }
  function exportData() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(progress, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'naqlah-progress.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const title = tab === 'openings' ? 'افهم البداية. وابني عليها.' : tab === 'practice' ? 'خلّي الفكرة تثبت.' : tab === 'progress' ? 'شوف رحلتك على الرقعة.' : 'كل نقلة بتعلّمك.';
  const description = tab === 'openings' ? 'اتعلّم خطة الافتتاح، وجرّب نقلاته بنفسك على الرقعة.' : tab === 'practice' ? 'مواقف قصيرة، تفكير أعمق. راجع اللي محتاجه، في وقته.' : tab === 'progress' ? 'تقدّم حقيقي من لعبك وإجاباتك، خطوة بخطوة.' : 'جرّب بنفسك، افهم اختياراتك، وخد معاك فكرة جديدة.';

  return <div className="app-layout">
    <a className="skip-link" href="#main-content">انتقل للمحتوى</a>
    <aside className="sidebar">
      <a className="brand" href="#play" onClick={e => { e.preventDefault(); navigate('play'); }} aria-label="نقلة، مساحة التدريب"><span className="brand-icon"><Horse size={34} weight="fill" /></span><span><strong>نقلة<span className="brand-period">.</span></strong><span className="caption-2 muted">كل نقلة بتعلّمك</span></span></a>
      <span className="sidebar-label caption-2">مساحتك للتعلّم</span>
      <nav aria-label="التنقل الرئيسي">{nav.map(item => <button type="button" key={item.id} className={`nav-item ${tab === item.id ? 'active' : ''}`} aria-current={tab === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}><item.icon size={22} weight={tab === item.id ? 'fill' : 'regular'} /><span>{item.label}</span>{item.id === 'practice' && due > 0 && <span className="nav-count">{due}</span>}</button>)}</nav>
      <section className="sidebar-prompt"><span className="prompt-icon"><BookOpen size={22} weight="duotone" /></span><h2 className="title-3">خطوتك الجاية</h2><p className="body-6 muted">{progress.reviews.length ? `عندك ${due} مواقف جاهزة للمراجعة. خلّي آخر غلطة بداية لفكرة جديدة.` : 'ابدأ بمباراة هادية، أو جرّب موقف قصير في التمارين.'}</p><button type="button" className="text-button accent-text" onClick={() => navigate('practice')}>افتح التمارين</button></section>
      <div className="sidebar-bottom"><button type="button" className="nav-item" onClick={() => setModal('method')}><Brain size={20} /><span>إزاي بنتعلّم؟</span></button><button type="button" className="nav-item" onClick={() => setModal('privacy')}><ShieldCheck size={20} /><span>بياناتك وخصوصيتك</span></button><div className="local-profile"><span className="profile-initial">أ</span><div><span className="title-4">مساحتك الشخصية</span><span className="caption-2 muted">محفوظة على جهازك</span></div><span className="local-badge">محلي</span></div></div>
    </aside>
    <div className="main-shell">
      <header className="topbar"><div className="breadcrumb"><span className="caption-2 muted">مساحة التدريب</span><span className="breadcrumb-slash">/</span><span className="title-4">{nav.find(n => n.id === tab)?.label ?? 'صفحة غير موجودة'}</span></div><div className="topbar-end"><span className={`engine-status ${ready ? 'ready' : ''}`}><Cpu size={16} /><span>{engineError ? 'المحرك غير متاح' : ready ? 'المحرك جاهز' : 'تجهيز المحرك'}</span></span><span className="version-badge">نسخة أولى</span></div></header>
      <main id="main-content" tabIndex={-1}>
        <header className="page-heading"><div><span className="eyebrow">{tab === 'play' ? 'اللعب بداية الفهم' : tab === 'openings' ? 'الافتتاحيات خطوة بخطوة' : tab === 'practice' ? 'مساحة التركيز' : 'سجلّك الشخصي'}</span><h1 className="heading-3">{title}</h1><p className="body-3 muted">{description}</p></div><div className="heading-note"><ShieldCheck size={18} /><span className="caption-2">من غير حساب<br />ومن غير اشتراك</span></div></header>
        {engineError && <div className="engine-error error-message" role="alert"><span>{engineError}</span><button type="button" className="button secondary" onClick={bootEngine}>حاول تاني</button></div>}
        {tab === 'play' && <Play ready={ready} onReview={onReview} onTrain={() => navigate('practice')} notify={setToast} />}
        {tab === 'openings' && <Openings progress={progress} onComplete={onOpeningComplete} ready={ready} />}
        {tab === 'practice' && <Practice ready={ready} progress={progress} onAttempt={onAttempt} />}
        {tab === 'progress' && <ProgressView progress={progress} onPractice={() => navigate('practice')} onOpenings={() => navigate('openings')} />}
        {tab === 'missing' && <section className="not-found"><Horse size={64} /><h2 className="heading-4">النقلة دي خارج الرقعة.</h2><p className="body-3 muted">العنوان مش موجود. ارجع لمساحة التدريب وكمّل رحلتك.</p><button type="button" className="button primary" onClick={() => navigate('play')}>ارجع للرقعة</button></section>}
      </main>
      <footer className="app-footer"><span className="caption-2 muted">نقلة · مساحة صغيرة لتفكير أعمق</span><div><button type="button" className="text-button caption-2" onClick={() => setModal('privacy')}>الخصوصية</button><button type="button" className="text-button caption-2" onClick={() => setModal('terms')}>عن النسخة</button><a className="caption-2" href="/licenses.html" target="_blank" rel="noreferrer">المصادر والتراخيص</a></div></footer>
    </div>
    {toast && <div className="toast" role="status"><Check size={20} /><span className="body-6">{toast}</span><button type="button" className="icon-button" onClick={() => setToast('')} aria-label="إخفاء الرسالة"><X size={18} /></button></div>}
    {modal === 'method' && <Modal title="مدرّب مبني على الخوارزميات" onClose={() => setModal(null)}><div className="method-steps"><article><span className="step-number">١</span><div><h3 className="title-3">نحلّل النقلات</h3><p className="body-6 muted">Stockfish يبحث في البدائل. نقارن نقلتك بأفضل نتيجة من نفس الموقف وبنفس ميزانية البحث، ونعيد البحث للأخطاء المهمة.</p></div></article><article><span className="step-number">٢</span><div><h3 className="title-3">نتحقق من الفكرة</h3><p className="body-6 muted">قواعد واضحة تكشف الشوكة مع الكش، والقطع المكشوفة، والمات والترقية. لما السبب مش واضح، بنعرض الخط المحسوب من غير تخمين.</p></div></article><article><span className="step-number">٣</span><div><h3 className="title-3">نختار تدريبك</h3><p className="body-6 muted">المراجعة المستحقة ونقطة ضعفك والمواقف من لعبك يحددوا ترتيب التمارين. نجاح مستقل يحدد مراجعة بعد يوم، ثم ٣ أيام، ثم فترات أطول. المساعدة ترجع الموقف بعد ١٠ دقايق.</p></div></article></div><p className="inline-note body-6">التقييم محدود بميزانية البحث، ودرجات المهارات تقديرات تدريبية. Stockfish يستخدم شبكة NNUE لتقييم المواقف؛ التطبيق لا يستخدم نموذج محادثة.</p><button type="button" className="button primary full" onClick={() => { setModal(null); navigate('play'); }}>ارجع للرقعة</button></Modal>}
    {modal === 'privacy' && <Modal title="بياناتك على جهازك" onClose={() => setModal(null)}><p className="body-3 muted">المباراة، الأخطاء، التمارين والتقدم محفوظين في تخزين المتصفح المحلي. التحليل بيشتغل داخل جهازك، ومفيش حساب أو مزامنة بين الأجهزة في النسخة دي.</p><p className="body-3 muted">مسح بيانات المتصفح يمسح سجلّك. ملفات الموقع والمحرك بتتحمّل من الاستضافة، لكن نقلاتك مش بتتبعت لخدمة تحليل أو لنموذج محادثة.</p><button type="button" className="button secondary full" onClick={exportData}><DownloadSimple size={18} />نزّل نسخة من تقدمك JSON</button><p className="caption-2 muted">الملف نسخة للاحتفاظ ببياناتك؛ استيراده مش متاح في النسخة دي.</p><button type="button" className="text-button danger-text" onClick={() => setModal('reset')}><Trash size={18} />امسح سجل التدريب</button></Modal>}
    {modal === 'reset' && <Modal title="مسح سجل التدريب؟" onClose={() => setModal('privacy')}><p className="body-3 muted">ده هيمسح التقدم والتمارين الناتجة من لعبك نهائيًا من المتصفح ده. المباراة الحالية هتفضل محفوظة.</p><div className="modal-actions"><button type="button" className="button danger" onClick={() => { setProgress(freshProgress()); setModal(null); setToast('اتمسح سجل التدريب. تقدر تبدأ من جديد.'); }}>امسح السجل</button><button type="button" className="button secondary" onClick={() => setModal('privacy')}>احتفظ بسجلي</button></div></Modal>}
    {modal === 'terms' && <Modal title="عن النسخة الأولى" onClose={() => setModal(null)}><p className="body-3 muted">نقلة أداة تدريب تجريبية بالعربي. تحليل Stockfish 19 lite محدود بموارد الجهاز وميزانية البحث، ومش ضمان لأفضل لعب مطلق أو لأي تصنيف شطرنج.</p><p className="body-3 muted">استخدم التحليل للتعلّم ومراجعة مبارياتك، والتزم بقواعد المنصة أو البطولة اللي بتلعب عليها. تقديرات المهارات داخلية ومش تصنيفًا رسميًا.</p><a className="button secondary" href="/licenses.html" target="_blank" rel="noreferrer">المصادر والتراخيص</a></Modal>}
  </div>;
}
