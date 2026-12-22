import {useEffect,useRef,useState} from 'react';
import {Chess,type Color} from 'chess.js';
import {Board} from './Board';
import {Modal} from './Modal';
import {engine} from '../lib/engine';
import {engineHistory} from '../lib/engine-position';
import {displayScore,playUci,uci} from '../lib/analysis';
export function VariationLab({fen,orientation,ready,onClose}:{fen:string;orientation:Color;ready:boolean;onClose:()=>void}){
  const [game,setGame]=useState(()=>new Chess(fen)),[busy,setBusy]=useState(false),[error,setError]=useState(''),[score,setScore]=useState('');
  const controller=useRef<AbortController|null>(null),running=useRef(false);
  useEffect(()=>()=>controller.current?.abort(),[]);
  function move(move:string){if(running.current)return;try{const next=new Chess(fen);for(const m of game.history({verbose:true}))playUci(next,uci(m));playUci(next,move);setGame(next);setScore('');setError('');}catch{setError('النقلة دي مش قانونية في الموقف الحالي.');}}
  async function reply(){if(running.current||!ready||game.isGameOver())return;running.current=true;setBusy(true);setError('');const ctrl=new AbortController();controller.current=ctrl;
    try{const result=await engine.search(game.fen(),{nodes:60000,signal:ctrl.signal,history:engineHistory(game)});if(ctrl.signal.aborted)return;const next=new Chess(fen);for(const m of game.history({verbose:true}))playUci(next,uci(m));setScore(displayScore(result.score,game.turn()));playUci(next,result.move);setGame(next);}catch(e){if(!ctrl.signal.aborted)setError((e as Error).message);}finally{if(!ctrl.signal.aborted){running.current=false;setBusy(false);}}
  }
  function undo(){if(running.current)return;const next=new Chess(fen);for(const m of game.history({verbose:true}).slice(0,-1))playUci(next,uci(m));setGame(next);setScore('');}
  const history=game.history({verbose:true});
  return <Modal title="جرّب الفكرة وارجع" onClose={onClose}><section className="variation-lab"><p className="body-6 muted">مساحة مستقلة للتجربة. العب للطرفين أو اطلب رد المحرك، ومباراتك الأصلية محفوظة.</p><Board fen={game.fen()} orientation={orientation} onMove={move} disabled={busy} lastMove={history.length?uci(history.at(-1)!):undefined} quiet onPrevious={undo} canPrevious={!!history.length&&!busy}>{busy?'Stockfish بيحسب الرد…':game.isGameOver()?'انتهى الفرع. ارجع نقلة أو ابدأ التجربة تاني.':'جرّب أي نقلة قانونية للطرف صاحب الدور.'}</Board><div className="variation" dir="ltr" aria-label="نقلات الفرع التجريبي">{history.map((m,i)=><span key={i}>{m.color==='w'?`${m.before.split(' ')[5]}. `:''}{m.san} </span>)}</div><div className="game-actions"><button type="button" className="button primary" disabled={!ready||busy||game.isGameOver()} onClick={()=>void reply()}>رد Stockfish</button><button type="button" className="button secondary" disabled={busy||!history.length} onClick={()=>{setGame(new Chess(fen));setScore('');setError('');}}>ابدأ الفرع من جديد</button><button type="button" className="button secondary" onClick={onClose}>ارجع للموقف الأصلي</button></div>{score&&<p className="body-6" role="status">تقييم الموقف قبل رد المحرك من منظور الأبيض: <bdi>{score}</bdi> · بحث محدود.</p>}{error&&<p className="error-message" role="alert">{error}</p>}</section></Modal>;
}
