import {TaskWorkspace} from './TaskWorkspace';
import { saveText } from '../lib/platform';
import { useEffect, useRef, useState } from 'react';
import type { Color } from 'chess.js';
import { Board } from './Board';
import { engine } from '../lib/engine';
import { engineHistory } from '../lib/engine-position';
import { playUci, reviewMove } from '../lib/analysis';
import { endgameAdvice, endgameDrills, endgamePosition, newEndgameRun, type EndgameDrill } from '../lib/endgames';
import type { EndgameRun, Progress } from '../lib/types';

type Props={progress:Progress;ready:boolean;initialId?:string;onSave:(run:EndgameRun)=>void;onBack:()=>void};
export function Endgames({progress,ready,initialId,onSave,onBack}:Props) {
  const [session,setSession]=useState<EndgameRun|null>(()=>{
    const drill=endgameDrills.find(d=>d.id===initialId);
    if(!drill)return null;
    return progress.endgameRun?.drillId===drill.id&&!progress.endgameRun.finished?progress.endgameRun:newEndgameRun(drill);
  });
  if(session)return <EndgameSession key={session.id} initial={session} ready={ready} onSave={onSave} onBack={()=>setSession(null)} onRestart={()=>setSession(newEndgameRun(endgameDrills.find(d=>d.id===session.drillId)!))}/>;
  const saved=progress.endgameRun;
  return <div className="endgame-library"><button type="button" className="text-button" onClick={onBack}>ارجع لخطتك</button><section className="learning-hero"><div><span className="eyebrow">نهاية كاملة</span><h2 className="heading-4">كمّل لحد المات.</h2><p className="body-3 muted">اختار موقف، والعب ضد دفاع Stockfish لحد المات أو التعادل. خُد وقتك في الحصار، وراقب أمان القطعة والخنق.</p>{saved&&<button type="button" className="button primary" onClick={()=>setSession(saved)}>{saved.finished?'راجع آخر محاولة':'كمّل النهاية المحفوظة'}</button>}</div><div className="assessment-summary"><strong className="heading-3">{Object.values(progress.endgames).reduce((n,r)=>n+r.cleanWins,0)}</strong><span className="body-6 muted">مات من غير تلميح أو تراجع</span></div></section><div className="course-grid">{endgameDrills.map(drill=><EndgameCard key={drill.id} drill={drill} record={progress.endgames[drill.id]} onStart={()=>setSession(newEndgameRun(drill))}/>)}</div><p className="body-6 muted">الحفظ تلقائي على الجهاز. التلميح والتراجع يسمحوا بالتعلّم، لكن المحاولة وقتها تتحسب بمساعدة. التوجيه العام متاح طول الوقت.</p></div>;
}
function EndgameCard({drill,record,onStart}:{drill:EndgameDrill;record:Progress['endgames'][string]|undefined;onStart:()=>void}) {
  return <article className="course-card"><span className="eyebrow">{drill.color==='w'?'بالأبيض':'بالأسود'} · ملك و{drill.piece==='q'?'وزير':'رخ'}</span><h3 className="heading-5">{drill.name}</h3><p className="body-3 muted">{drill.description}</p><p className="body-6 muted">{record?`${record.wins} مات من ${record.attempts} محاولات مكتملة؛ منها ${record.cleanWins} من غير مساعدة.`:'لسه مفيش محاولة مكتملة.'}</p><button type="button" className="button secondary" onClick={onStart}>ابدأ النهاية</button></article>;
}
function EndgameSession({initial,ready,onSave,onBack,onRestart}:{initial:EndgameRun;ready:boolean;onSave:Props['onSave'];onBack:()=>void;onRestart:()=>void}) {
  const drill=endgameDrills.find(d=>d.id===initial.drillId)!;
  const [game]=useState(()=>endgamePosition(initial));
  const [fen,setFen]=useState(game.fen());
  const [assisted,setAssisted]=useState(initial.assisted);
  const [orientation,setOrientation]=useState<Color>(drill.color);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [feedback,setFeedback]=useState('');
  const [hint,setHint]=useState<string>();
  const busyRef=useRef(false);
  const controller=useRef<AbortController|null>(null);
  const save=useRef(onSave);save.current=onSave;
  const ended=game.isGameOver();
  const history=game.history({verbose:true});
  useEffect(()=>()=>controller.current?.abort(),[]);
  useEffect(()=>{game.setHeader('Result',game.isCheckmate()?(game.turn()==='w'?'0-1':'1-0'):game.isDraw()?'1/2-1/2':'*');save.current({...initial,pgn:game.pgn(),assisted,finished:game.isGameOver()});},[fen,assisted]);
  useEffect(()=>{if(ready&&!ended&&game.turn()!==drill.color&&!busyRef.current)void botMove();},[ready,fen]);
  async function botMove(existing?:AbortSignal) {
    if(game.isGameOver()||game.turn()===drill.color)return;
    if(!existing){controller.current?.abort();controller.current=new AbortController();}
    const signal=existing??controller.current!.signal;
    busyRef.current=true;setBusy('الخصم بيحسب دفاعه…');setError('');
    try{const result=await engine.search(game.fen(),{nodes:160000,signal,history:engineHistory(game)});if(signal.aborted)return;playUci(game,result.move);setFen(game.fen());setHint(undefined);}
    catch(e){if(!signal.aborted)setError((e as Error).message);}
    finally{if(!signal.aborted){busyRef.current=false;setBusy('');}}
  }
  async function movePlayer(move:string) {
    if(!ready||busyRef.current||ended||game.turn()!==drill.color)return;
    const before=game.fen();
    try{playUci(game,move);}catch{return;}
    controller.current?.abort();const ctrl=new AbortController();controller.current=ctrl;
    busyRef.current=true;setBusy('بنراجع الحصار…');setError('');setHint(undefined);setFen(game.fen());
    try{
      if(!game.isGameOver()) {
        const review=await reviewMove(engine,before,move,history.length+1,ctrl.signal,engineHistory(game,history.length));
        if(ctrl.signal.aborted)return;
        setFeedback(review.actual.score.kind==='mate'&&review.actual.score.value>0?'المحرك لسه شايف مات في الاستمرار المحسوب. حافظ على الحصار واحسب دفاع الخصم.':review.loss>=130?'المحرك لقى مسارًا أقوى. راجع أمان القطعة ومربعات هروب الملك، أو استخدم التراجع للتعلّم.':'كمّل بناء الحصار وخلّي ملكك يشارك.');
        await botMove(ctrl.signal);
      }
    }catch(e){if(!ctrl.signal.aborted)setError((e as Error).message);}
    finally{if(!ctrl.signal.aborted){busyRef.current=false;setBusy('');}}
  }
  async function getHint(){
    if(!ready||busyRef.current||ended||game.turn()!==drill.color)return;
    controller.current?.abort();const ctrl=new AbortController();controller.current=ctrl;
    busyRef.current=true;setBusy('بندور على تلميح…');setError('');
    try{const result=await engine.search(game.fen(),{nodes:160000,signal:ctrl.signal,history:engineHistory(game)});if(ctrl.signal.aborted)return;setHint(result.move);setAssisted(true);setFeedback('ركّز على القطعة المظللة، واحسب مربع الوصول. المحاولة الحالية بمساعدة.');}
    catch(e){if(!ctrl.signal.aborted)setError((e as Error).message);}
    finally{if(!ctrl.signal.aborted){busyRef.current=false;setBusy('');}}
  }
  function undo(){if(busyRef.current||!history.length||ended)return;controller.current?.abort();game.undo();if(game.turn()!==drill.color&&game.history().length)game.undo();setAssisted(true);setFen(game.fen());setHint(undefined);setError('');setFeedback('رجعنا دورًا. المحاولة الحالية بمساعدة.');}
  function download(){saveText(game.pgn(),`naqlah-endgame-${drill.id}.pgn`,'application/x-chess-pgn');}
  return <div className="endgame-session"><div className="play-tools"><button type="button" className="text-button" onClick={onBack}>مكتبة النهايات</button><button type="button" className="text-button" onClick={download}>نزّل النهاية PGN</button></div><header className="learning-section-heading"><div><span className="eyebrow">{drill.color==='w'?'أنت بالأبيض':'أنت بالأسود'} · تدريب حتى النهاية</span><h2 className="heading-4">{drill.name}</h2></div><span className="skill-chip">{assisted?'محاولة بمساعدة':'من غير تلميح أو تراجع'}</span></header><TaskWorkspace className="lesson-layout" label="الخطة والنتيجة" attention={ended} focusKey={drill.id}><section><Board fen={fen} orientation={orientation} onMove={m=>void movePlayer(m)} disabled={!ready||!!busy||ended||game.turn()!==drill.color} hint={hint} lastMove={history.length?history.at(-1)!.from+history.at(-1)!.to:undefined} onFlip={()=>setOrientation(c=>c==='w'?'b':'w')}>{!ready?'تجهيز المحرك…':busy|| (ended?'انتهت المحاولة. راجع الفكرة.':game.turn()===drill.color?'دورك. ابنِ الحصار بأمان.':'دور الخصم.')}</Board><div className="game-actions"><button type="button" className="button secondary" disabled={!ready||!!busy||ended||game.turn()!==drill.color} onClick={()=>void getHint()}>تلميح من المحرك</button><button type="button" className="button secondary" disabled={!!busy||ended||!history.length} onClick={undo}>ارجع دورًا للتعلّم</button><button type="button" className="text-button" onClick={onRestart}>ابدأ المحاولة من جديد</button></div>{error&&<div className="error-message" role="alert"><span>{error}</span>{game.turn()!==drill.color&&!ended&&<button type="button" className="button secondary" onClick={()=>void botMove()}>أعد رد الخصم</button>}</div>}<div className="endgame-history" dir="ltr">{history.map((m,i)=><span key={i}>{i%2===0?`${Math.floor(i/2)+1}. `:''}{m.san}</span>)}</div></section><aside className="lesson-copy"><section className="course-card"><span className="eyebrow">{ended?'نتيجة المحاولة':'خطة الموقف'}</span><h3 className="heading-5">{ended?(game.isCheckmate()&&game.turn()!==drill.color?'حققت المات.':'راجع النهاية وجرّب تاني.'):'خلي ملكك يشارك.'}</h3><p className="body-3" role="status">{endgameAdvice(game,drill.color)}</p><p className="body-6 muted">{ended?assisted?'المحاولة محفوظة بمساعدة؛ جرّب موقفًا آخر بنفسك.':'المحاولة محفوظة في سجل النهايات. النجاح بيتحسب لما تعمل مات فعليًا.':`لعبت ${history.filter(m=>m.color===drill.color).length} نقلات. الحفظ تلقائي؛ تقدر ترجع وتكمل بعدين.`}</p>{feedback&&!ended&&<p className="learning-feedback">{feedback}</p>}{ended&&<button type="button" className="button primary" onClick={onRestart}>جرّب من جديد</button>}</section><section className="course-card"><h3 className="title-2">راجع قبل النقلة</h3><ul className="body-3 muted"><li>هل ملك الخصم يقدر ياخد قطعتك؟</li><li>هل قلّلت المساحة أو حسّنت مكان ملكك؟</li><li>لو مفيش كش، هل سيبت له نقلة قانونية؟</li></ul><p className="body-6 muted">Stockfish يدافع من الموقف الحالي. البحث محدود، والتوجيه العام قواعد تدريبية؛ مفيش جدول نهايات خارجي.</p></section></aside></TaskWorkspace></div>;
}
