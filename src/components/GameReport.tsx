import { gameSignature, openingEvidence } from '../lib/coach-insights';
import { useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from './Board';
import {type BoardDiagram} from '../lib/board-tools';
import {TaskWorkspace} from './TaskWorkspace';
import { Coach } from './Coach';
import { MoveGrade } from './MoveGrade';
import {PhaseAccuracy} from './PhaseAccuracy';
import { engine } from '../lib/engine';
import { engineHistory } from '../lib/engine-position';
import { playUci, reviewMove, sanFor } from '../lib/analysis';
import { recognizeOpening } from '../lib/openings';
import { gameLesson } from '../lib/coach';
import { parsePgn, summarizeGame } from '../lib/report';
import { skillNames, type Review } from '../lib/types';
import { useEffect } from 'react';

export function GameReport({ reviews, sans, pgn, color, onPosition, onPractice, onOpening, onLesson, onCoach }: { pgn:string; color:'w'|'b'; onCoach?: (id: string) => void; reviews: Review[]; sans: string[]; onPosition: (r: Review) => void; onPractice: (id: string) => void; onOpening: (id: string) => void; onLesson: (id: string) => void }) {
  const summary = summarizeGame(reviews);
  const lesson = gameLesson(reviews);
  const opening = recognizeOpening(sans,reviews[0]?.color);
  return <section className="game-report" aria-label="تقرير المباراة"><header className="learning-section-heading"><div><span className="eyebrow">اتعلّم من المباراة</span><h2 className="heading-5">{summary.total ? 'أهم مواقف تراجعها' : 'التقرير منتظر نقلاتك'}</h2></div><span className="skill-chip">{summary.total} نقلة محللة</span></header><PhaseAccuracy reviews={reviews} pgn={pgn} color={color}/><div className="report-counts"><div><strong>{summary.good}</strong><span>نقلات قريبة من الأفضل</span></div><div><strong>{summary.serious}</strong><span>أخطاء تحتاج مراجعة</span></div></div>{lesson && <article className="coach-lesson" aria-label="درس المدرب من المباراة"><span className="eyebrow">درس واحد تاخده معاك</span><h3 className="heading-5">{lesson.title}</h3><p className="body-3 muted">ظهرت الفكرة في {lesson.count} من {lesson.total} نقلة محللة. {lesson.advice}</p><div className="game-actions">{lesson.evidence.map(r => <button type="button" className="button secondary" key={r.id} onClick={() => onPosition(r)}>شوف الدليل في النقلة {Math.ceil(r.ply / 2)}</button>)}{onCoach && <button type="button" className="button primary" onClick={() => onCoach(lesson.puzzleId)}>تدرّب مع المدرب على درس المباراة</button>}</div></article>}{opening && <div className="report-opening"><span>خط قريب من: {opening.name}</span><button type="button" className="text-button accent-text" onClick={() => onOpening(opening.id)}>راجع درس الافتتاح</button></div>}{summary.moments.length ? <div className="report-moments">{summary.moments.map(r => <article className="report-moment" key={r.id}><div><span className="caption-2 muted">النقلة {Math.ceil(r.ply/2)} · {r.color === 'w' ? 'الأبيض' : 'الأسود'} · <MoveGrade review={r}/></span><h3 className="title-2">{r.motif.title}</h3><p className="body-6 muted">لعبت <bdi>{r.san}</bdi>؛ بديل المحرك <bdi>{sanFor(r.fen,r.best.move)}</bdi>. {r.stable ? 'التصنيف استقر بعد إعادة البحث.' : 'التصنيف اتغير مع زيادة البحث؛ راجع الموقف بحذر.'}</p></div><div className="game-actions"><button type="button" className="button secondary" onClick={() => onPosition(r)}>راجع الموقف</button>{r.stable && <button type="button" className="text-button accent-text" onClick={() => onPractice(`game-${r.id}`)}>اتدرّب على الفكرة</button>}</div></article>)}</div> : <p className="body-3 muted">{summary.total ? 'لم يظهر فرق كبير في النقلات المحللة ضمن ميزانية البحث الحالية. جرّب مراجعة خططك واستمرار اللعب.' : 'العب نقلات أو حلّل مباراة مستوردة عشان يظهر التقرير.'}</p>}{summary.skill && <button type="button" className="button secondary" onClick={() => onLesson(summary.skill === 'endgame' ? 'opposition' : summary.skill === 'tactics' ? 'fork' : summary.skill === 'safety' ? 'thinking' : 'pin')}>درس مقترح: {skillNames[summary.skill]}</button>}<p className="caption-2 muted">التقرير يخص النقلات المحللة فقط. التقييم تقديري ومحدود بالبحث، والنسب تقديرية وليست تصنيف Elo أو نسبة رسمية لمنصة أخرى.</p></section>;
}

export function PgnReview({ initialPgn = '', ready, onBack, onSave, onPractice, onOpening, onLesson, onCoach }: { onCoach: (id: string) => void; initialPgn?: string; ready: boolean; onBack: () => void; onSave: (reviews: Review[], evidence?: import('../lib/types').GameEvidence) => void; onPractice: (id: string) => void; onOpening: (id: string) => void; onLesson: (id: string) => void }) {
  const [raw, setRaw] = useState(initialPgn);
  const [diagram,setDiagram]=useState<BoardDiagram|null>(null);
  const [boardRequest,setBoardRequest]=useState(0);
  const [game, setGame] = useState<Chess | null>(()=>{try{return initialPgn?parsePgn(initialPgn):null;}catch{return null;}});
  const [reviews, setReviews] = useState<Review[]>([]);
  const [color, setColor] = useState<'w'|'b'>('w');
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [selected, setSelected] = useState<Review | null>(null);
  const [explored, setExplored] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const fileRun = useRef(0);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; fileRun.current++; controller.current?.abort(); }, []);
  function load() { try { const next = parsePgn(raw); controller.current?.abort(); setGame(next); setReviews([]); setSelected(null); setExplored(null);setDiagram(null); setSaved(false); setStopped(false); setError(''); } catch(e) { setError((e as Error).message); } }
  async function analyse() {
    if (!game || !ready || busy) return;
    const ctrl = new AbortController(); controller.current = ctrl;
    setBusy(true); setStopped(false); setReviews([]); setSelected(null); setExplored(null);setDiagram(null); setSaved(false); setError('');
    try {
      const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(gameSignature(game)));
      const fingerprint = Array.from(new Uint8Array(digest)).map(n=>n.toString(16).padStart(2,'0')).join('');
      for (const [index, move] of game.history({verbose:true}).entries()) {
        if (move.color !== color) continue;
        const review = await reviewMove(engine,move.before,move.from+move.to+(move.promotion??''),index+1,ctrl.signal,engineHistory(game,index));
        if(ctrl.signal.aborted) return;
        review.source = 'import'; review.gameId = `import-${fingerprint}`; review.id = `import-${fingerprint}-${index}`;
        setReviews(old => [...old,review]); setSelected(review);
      }
    } catch(e) { if(!ctrl.signal.aborted) setError((e as Error).message); }
    finally { if (mounted.current) setBusy(false); }
  }
  function save() { if(!saved && reviews.length) { onSave(reviews, game && reviews[0].gameId ? openingEvidence(game, reviews[0].gameId, color, 'import', reviews[0].createdAt) : undefined); setSaved(true); } }
  const selectedFen=useMemo(()=>{if(!selected)return null;const position=new Chess(selected.fen);playUci(position,selected.played);return position.fen();},[selected]);
  const total = game?.history({verbose:true}).filter(m=>m.color===color).length ?? 0;
  return <div className="pgn-review"><button type="button" className="text-button" onClick={onBack}>ارجع لمباراتي</button><details className="pgn-source" open={!game}><summary>استيراد مباراة PGN</summary><section className="course-card"><span className="eyebrow">مباراة من برّه نقلة</span><h2 className="heading-5">حلّل مباراة PGN</h2><p className="body-3 muted">الصق مباراة واحدة أو ارفع ملفها، واختار الطرف اللي تحب تراجعه. المباراة الحالية هتفضل محفوظة.</p><label className="form-label" htmlFor="pgn-file">ارفع ملف PGN</label><input id="pgn-file" type="file" accept=".pgn,text/plain,application/x-chess-pgn" disabled={busy} onChange={async e=>{ const file=e.target.files?.[0]; const run=++fileRun.current; if(!file)return; try {if(file.size>256000)throw new Error('الملف أكبر من ٢٥٦ كيلوبايت.'); const content=await file.text(); if(mounted.current && run===fileRun.current){setRaw(content);setGame(null);setReviews([]);setSelected(null);setExplored(null);setDiagram(null);setSaved(false);setError('');}}catch(err){if(mounted.current)setError((err as Error).message);} }} /><label className="form-label" htmlFor="pgn-input">نص المباراة</label><textarea id="pgn-input" value={raw} maxLength={256000} dir="ltr" rows={6} disabled={busy} onChange={e=>{setRaw(e.target.value);setGame(null);setReviews([]);setSelected(null);setExplored(null);setDiagram(null);setSaved(false);}} placeholder="1. e4 e5 2. Nf3 Nc6 *" /><button type="button" className="button secondary" onClick={load} disabled={busy || !raw.trim()}>افتح المباراة</button></section></details>{error && <p className="error-message" role="alert">{error}</p>}
    {game&&<TaskWorkspace className="workspace-grid" label="التحليل والتقرير" focusKey={boardRequest}><section><Board allowExplore={!busy} exploreReady={ready} materialPgn={game.pgn()} diagram={diagram} gradeReview={explored===null?selected:null} lastMove={selected?.played} fen={explored ?? selectedFen ?? game.fen()} orientation={color} disabled onMove={()=>{}}>مراجعة المباراة المستوردة</Board></section><aside className="pgn-side"><div className="pgn-controls"><label htmlFor="review-color">الطرف اللي هيتحلل</label><select id="review-color" value={color} disabled={busy} onChange={e=>{setColor(e.target.value as 'w'|'b');setReviews([]);setSelected(null);setExplored(null);setDiagram(null);setSaved(false);}}><option value="w">الأبيض</option><option value="b">الأسود</option></select><button type="button" className="button primary" disabled={!ready || busy} onClick={()=>void analyse()}>ابدأ تحليل {total} نقلة</button>{busy && <button type="button" className="button secondary" onClick={()=>{controller.current?.abort();setStopped(true);}}>أوقف التحليل</button>}<span role="status">{busy ? 'بنحلّل' : stopped ? 'اتوقف؛ النتائج المعروضة جزئية' : 'جاهز'} · {reviews.length} / {total}</span></div><button type="button" className="button primary" disabled={busy || saved || !reviews.length} onClick={save}>{saved?'اتحفظ التحليل والتمارين':'أضف التحليل والتمارين لتقدمي'}</button><p className="body-6 muted">رفع الملف وحده مش بيغير تقدمك. الحفظ يضيف النقلات والتمارين المؤهلة، من غير احتسابها ضمن واجب اللعب.</p><Coach onIllustrate={d=>{setDiagram(d);setExplored(d.fen);setBoardRequest(n=>n+1);}} review={selected} busy={busy?'تحليل المباراة جاري…':''} onExplore={fen=>{setDiagram(null);setExplored(fen);setBoardRequest(n=>n+1);}} onTrain={()=>{save(); const r=selected; if(r?.stable && r.loss>=60) onPractice(`game-${r.id}`);}} /><GameReport onCoach={id => { save(); onCoach(id); }} reviews={reviews} sans={game.history()} pgn={game.pgn()} color={color} onPosition={r=>{setSelected(r);setExplored(null);setDiagram(null);setBoardRequest(n=>n+1);window.scrollTo({top:0,behavior:'instant'});}} onPractice={id=>{save();onPractice(id);}} onOpening={onOpening} onLesson={onLesson}/><div className="import-moves" dir="ltr">{game.history({verbose:true}).map((m,i)=><button type="button" key={i} className="quiz-choice" disabled={!reviews.some(r=>r.ply===i+1)} onClick={()=>{setSelected(reviews.find(r=>r.ply===i+1)??null);setExplored(null);setDiagram(null);setBoardRequest(n=>n+1);}}>{Math.ceil((i+1)/2)}{m.color==='w'?'.':'...'} {m.san}{reviews.find(r=>r.ply===i+1)&&<MoveGrade review={reviews.find(r=>r.ply===i+1)!} compact/>}</button>)}</div></aside></TaskWorkspace>}
  </div>;
}
