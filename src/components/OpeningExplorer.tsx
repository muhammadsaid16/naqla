import {useEffect,useRef,useState} from 'react';
import {Chess,type Color} from 'chess.js';
import {Board} from './Board';
import {TaskWorkspace} from './TaskWorkspace';
import {positionKey,explorerGames,explorerPosition,localExplorer,cachedMasters,fetchMasters,masterGame,gamePgn,type ExplorerGame,type ExplorerStats} from '../lib/explorer';
import {lineToSan,displayScore} from '../lib/analysis';
import {engine} from '../lib/engine';
import {engineHistory} from '../lib/engine-position';
import {saveText} from '../lib/platform';
export function OpeningExplorer({ready}:{ready:boolean}){
 const [line,setLine]=useState<string[]>([]),[cursor,setCursor]=useState(0),[orientation,setOrientation]=useState<Color>('w'),[source,setSource]=useState<'local'|'masters'>('local');
 const [stats,setStats]=useState<ExplorerStats|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState<ExplorerGame|null>(null),[evaluation,setEvaluation]=useState(''),[analyzing,setAnalyzing]=useState(false),[reviewLine,setReviewLine]=useState<string[]>([]);
 const controller=useRef<AbortController|null>(null),gameController=useRef<AbortController|null>(null);
 const current=line.slice(0,cursor),game=explorerPosition(current),fen=game.fen(),active=useRef(true);
 useEffect(()=>()=>{active.current=false;controller.current?.abort();gameController.current?.abort();},[]);
 useEffect(()=>{setEvaluation('');setReviewLine([]);setError('');if(source==='local'){setStats(localExplorer(fen));setBusy(false);return;}
  const saved=cachedMasters(fen);setStats(saved);setBusy(true);const ctrl=new AbortController();const timer=setTimeout(()=>{void fetchMasters(current,ctrl.signal).then(data=>{if(!ctrl.signal.aborted){setStats(data);setError('');}}).catch(e=>{if(!ctrl.signal.aborted)setError((saved?'اتعرضت نسخة محفوظة. ':'')+(e instanceof Error?e.message:'تعذّر الاتصال.'));}).finally(()=>{if(!ctrl.signal.aborted)setBusy(false);});},350);
  return()=>{clearTimeout(timer);ctrl.abort();};
 },[fen,source]);
 function jump(next:number){gameController.current?.abort();controller.current?.abort();setAnalyzing(false);setCursor(next);}
 function move(uci:string){gameController.current?.abort();controller.current?.abort();setAnalyzing(false);setSelected(null);setLine([...current,uci]);setCursor(current.length+1);}
 async function openGame(id:string){gameController.current?.abort();const ctrl=new AbortController();gameController.current=ctrl;setError('');setBusy(true);
  try{const next=source==='local'?explorerGames.find(g=>g.id===id)!:await masterGame(id,ctrl.signal);if(ctrl.signal.aborted||!active.current)return;setSelected(next);setLine(next.moves);const position=new Chess();let found=positionKey(position.fen())===positionKey(fen)?0:-1;for(let i=0;found<0&&i<next.moves.length;i++){const m=next.moves[i];position.move({from:m.slice(0,2),to:m.slice(2,4),promotion:m[4]});if(positionKey(position.fen())===positionKey(fen))found=i+1;}setCursor(Math.max(0,found));}catch(e){if(!ctrl.signal.aborted)setError(e instanceof Error?e.message:'تعذّر فتح المباراة.');}finally{if(!ctrl.signal.aborted)setBusy(false);}
 }
 async function analyze(){controller.current?.abort();const ctrl=new AbortController();controller.current=ctrl;setAnalyzing(true);setEvaluation('');try{const result=await engine.search(fen,{nodes:160000,signal:ctrl.signal,history:engineHistory(game)});if(!ctrl.signal.aborted){setEvaluation(`تقييم Stockfish من منظور الأبيض: ${displayScore(result.score,game.turn())}. بحث بميزانية ١٦٠ ألف عقدة.`);setReviewLine(result.pv.slice(0,8));}}catch(e){if(!ctrl.signal.aborted)setEvaluation(e instanceof Error?e.message:'تعذّر التحليل.');}finally{if(!ctrl.signal.aborted)setAnalyzing(false);}}
 const total=stats?stats.white+stats.draws+stats.black:0;
 return <section className="opening-explorer" aria-label="مستكشف الافتتاحيات">
  <header className="training-heading"><h2 className="heading-5">استكشف النقلة اللي بعدها.</h2><button type="button" className="text-button" onClick={()=>{setSelected(null);setLine([]);jump(0);}}>الموقف الأول</button></header>
  <TaskWorkspace className="training-workspace" label="الإحصائيات والمباريات" focusKey="explorer"><section>
   <Board fen={fen} orientation={orientation} onMove={move} onFlip={()=>setOrientation(c=>c==='w'?'b':'w')} onPrevious={()=>jump(Math.max(0,cursor-1))} onNext={()=>jump(Math.min(line.length,cursor+1))} canPrevious={cursor>0} canNext={cursor<line.length} lastMove={current.at(-1)}>{selected?`${selected.headers.White} — ${selected.headers.Black}`:'العب نقلة أو اختار من الشجرة. تقدر ترجع وتجرب فرعًا مختلفًا.'}</Board>
   <div className="game-actions"><button type="button" className="button secondary" disabled={!ready||analyzing||game.isGameOver()} onClick={()=>void analyze()}>{analyzing?'بنحلّل الموقف…':'قيّم الموقف بـ Stockfish'}</button>{selected&&<button type="button" className="button secondary" onClick={()=>saveText(gamePgn(selected),'naqlah-master-'+selected.id+'.pgn','application/x-chess-pgn')}>نزّل المباراة PGN</button>}</div>
   {evaluation&&<p className="inline-note body-6" role="status">{evaluation}</p>}{!!reviewLine.length&&<div className="variation" dir="ltr" aria-label="خط المحرك">{lineToSan(fen,reviewLine).map((san,i)=><button type="button" key={i} onClick={()=>{setSelected(null);setLine([...current,...reviewLine.slice(0,i+1)]);jump(current.length+i+1);}}>{san}</button>)}</div>}
  </section><aside className="training-side">
   <label className="form-label" htmlFor="explorer-source">مصدر المباريات</label><select id="explorer-source" value={source} onChange={e=>{gameController.current?.abort();setSource(e.target.value as 'local'|'masters');}}><option value="local">مكتبة نقلة المرفقة · {explorerGames.length} مباراة</option><option value="masters">قاعدة أساتذة Lichess · عبر الإنترنت</option></select>
   <p className="body-6 muted">{source==='local'?'إحصائيات العينة المرفقة فقط: مباريات منشورة في مارس وأبريل ٢٠٢٠، وتشمل السريع والأونلاين. شغالة أوفلاين.':'الموقف الحالي يُرسل لخدمة Lichess. آخر ٤٠ موقفًا معروضًا تُحفظ على جهازك للأوفلاين.'}</p>
   {busy&&<p role="status" className="body-6 muted">بنجهّز بيانات الموقف…</p>}{error&&<p role="alert" className="error-message">{error}</p>}
   <h3 className="title-2">{total.toLocaleString('ar-EG')} مباراة وصلت للموقف</h3>
   {stats&&total>0&&<><div className="result-bar" role="img" aria-label={`الأبيض ${stats.white}، تعادل ${stats.draws}، الأسود ${stats.black}`}><span className="result-white" style={{width:100*stats.white/total+'%'}}/><span className="result-draw" style={{width:100*stats.draws/total+'%'}}/><span className="result-black" style={{width:100*stats.black/total+'%'}}/></div><p className="caption-2 muted">أبيض {Math.round(100*stats.white/total)}٪ · تعادل {Math.round(100*stats.draws/total)}٪ · أسود {Math.round(100*stats.black/total)}٪</p></>}
   <div className="explorer-tree" aria-label="النقلات الشائعة">{stats?.moves.map(m=>{const n=m.white+m.draws+m.black;return <button type="button" className="explorer-row" key={m.uci} onClick={()=>move(m.uci)}><bdi className="notation">{m.san}</bdi><span>{n.toLocaleString('ar-EG')} مباراة</span><span className="result-bar" aria-hidden="true"><span className="result-white" style={{width:100*m.white/Math.max(1,n)+'%'}}/><span className="result-draw" style={{width:100*m.draws/Math.max(1,n)+'%'}}/><span className="result-black" style={{width:100*m.black/Math.max(1,n)+'%'}}/></span><span className="sr-only">فوز الأبيض {m.white}، تعادل {m.draws}، فوز الأسود {m.black}</span></button>;})}</div>
   {!busy&&!total&&<p className="inline-note body-6">مفيش مباريات من المصدر الحالي وصلت للموقف ده. ارجع نقلة أو غيّر المصدر؛ تقدر تكمل تجربة النقلات والتحليل.</p>}
   <h3 className="title-2">مباريات من نفس الموقف</h3><div className="explorer-games">{stats?.games.slice(0,12).map(g=><button type="button" className="explorer-game" key={g.id} disabled={busy} onClick={()=>void openGame(g.id)}><span>{g.white} · {g.black}</span><bdi>{g.result} · {g.year}</bdi></button>)}</div>
   {selected&&<p className="body-6 muted">{selected.headers.Event} · {selected.headers.Date}</p>}
   <div className="variation" dir="ltr" aria-label="سجل المستكشف">{lineToSan(new Chess().fen(),line,line.length).map((san,i)=><button type="button" aria-current={cursor===i+1?'step':undefined} key={i} onClick={()=>jump(i+1)}>{san}</button>)}</div>
   <p className="caption-2 muted">المكتبة المرفقة مقتبسة بعد التصفية وإزالة التعليقات من <a href="https://database.lichess.org/#broadcasts" target="_blank" rel="noreferrer">بثوث Lichess</a>، بترخيص <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>. نسب النتائج إحصائيات عينة، وتقييم المحرك تحليل منفصل.</p>
  </aside></TaskWorkspace>
 </section>;
}
