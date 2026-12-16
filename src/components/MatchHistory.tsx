import {useState} from 'react';
import {Chess} from 'chess.js';
import {Board} from './Board';
import {TaskWorkspace} from './TaskWorkspace';
import {Modal} from './Modal';
import {botById} from '../lib/bots';
import {variantNames} from '../lib/play-modes';
import {saveText} from '../lib/platform';
import type {MatchRecord} from '../lib/types';
export function MatchHistory({matches,onClose}:{matches:MatchRecord[];onClose:()=>void}){
 const [selected,setSelected]=useState<MatchRecord|null>(null),[ply,setPly]=useState(0),[filter,setFilter]=useState('all');
 const game=new Chess();if(selected)game.loadPgn(selected.pgn);const history=game.history({verbose:true}),fen=ply===0?history[0]?.before??game.fen():history[Math.min(ply,history.length)-1]?.after??game.fen();
 return <Modal title="سجل المباريات" onClose={onClose}><div className="match-history">{!selected&&<><label htmlFor="history-filter">اعرض</label><select id="history-filter" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">كل المباريات</option><option value="finished">المكتملة</option><option value="independent">انتصارات مستقلة</option></select></>}{selected?<><button type="button" className="text-button" onClick={()=>setSelected(null)}>ارجع للسجل</button><TaskWorkspace className="workspace-grid archive-workspace" label="النقلات والتصدير"><section><Board fen={fen} orientation={selected.color} disabled onMove={()=>{}} onPrevious={()=>setPly(p=>Math.max(0,p-1))} onNext={()=>setPly(p=>Math.min(history.length,p+1))} canPrevious={ply>0} canNext={ply<history.length}>مراجعة محفوظة · {ply} / {history.length}</Board></section><aside><div className="variation" dir="ltr">{history.map((m,i)=><button type="button" aria-pressed={ply===i+1} key={i} onClick={()=>setPly(i+1)}>{m.san}</button>)}</div><button type="button" className="button secondary" onClick={()=>saveText(selected.pgn,'naqlah-match.pgn','application/x-chess-pgn')}>نزّل المباراة PGN</button></aside></TaskWorkspace></>:<><p className="body-6 muted">آخر ١٠٠ مباراة على جهازك. الشارات مبنية على النتائج المحفوظة؛ اللعب بمساعدة له سجل منفصل.</p>{matches.filter(m=>filter==='all'||filter==='finished'&&m.result!=='*'||filter==='independent'&&!m.assisted&&m.result===(m.color==='w'?'1-0':'0-1')).slice().reverse().map(m=><button type="button" className="history-match" key={m.id} onClick={()=>{setSelected(m);setPly(0);}}><span><strong>{m.botId?botById(m.botId)?.name:m.mode==='online'?'منافس أونلاين':'صديق على نفس الجهاز'}</strong><small>{new Date(m.at).toLocaleDateString('ar-EG')} · {variantNames[m.variant]} · {m.assisted?'بمساعدة':'مستقل'}</small></span><bdi>{m.result==='*'?'جارية':m.result}</bdi></button>)}{!matches.length&&<p className="inline-note">ابدأ مباراة والعب نقلتك الأولى، وهتظهر هنا تلقائيًا.</p>}</>}</div></Modal>;
}
