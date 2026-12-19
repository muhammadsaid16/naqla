import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {Chess} from 'chess.js';
import {Globe,Users,User,Trophy,Copy,WifiHigh,ArrowCounterClockwise,ArrowRight} from '@phosphor-icons/react';
import {Board} from './Board';
import {useBoardSettings} from './useBoardSettings';
import {materialFromPgn,pieceName,pieceSource} from '../lib/board-tools';
import {saveText} from '../lib/platform';
import {clockLabel} from '../lib/decision-clock';
import {inviteUrl,newOnlineToken,onlineRequest,type OnlineRoom,type OnlineTournament} from '../lib/online';
import type {MatchRecord} from '../lib/types';
import './online.css';

type Synced=OnlineRoom&{receivedAt:number};
type OnlineTab='home'|'room'|'tournament'|'leaderboard';
function onlineRoute(kind:'online'|'tournament',id='',push=false){
 const hash=`#play/${kind}${id?'/'+id:''}`;
 if(location.hash!==hash)history[push?'pushState':'replaceState'](null,'',hash);
}
function OnlinePlayer({name,description,time,active,material,onInvite}:{name:string;description:string;time:string;active:boolean;material:ReactNode;onInvite?:()=>void}){
 return <div className="online-player">{onInvite?<button type="button" className="icon-button online-invite" aria-label="انسخ دعوة المباراة" title="انسخ دعوة المباراة" onClick={onInvite}><Copy size={22}/></button>:<span className="player-avatar" aria-hidden="true"><User size={22}/></span>}<div className="online-player-info"><strong title={name}>{name}</strong><span className="online-player-detail"><span>{description}</span>{material}</span></div><span role="timer" aria-label={`الوقت المتبقي لـ ${name}`} aria-live="off" data-active={active} dir="ltr">{time}</span></div>;
}
export function OnlineHub({savedToken,onToken,onMatch,onClose,notify}:{savedToken:string;onToken:(token:string)=>void;onMatch:(match:MatchRecord)=>void;onClose:()=>void;notify:(message:string)=>void}){
 const [token]=useState(()=>savedToken||newOnlineToken()),[name,setName]=useState(()=>localStorage.getItem('naqlah:online:name')||''),[time,setTime]=useState(300000),[tab,setTab]=useState<OnlineTab>('home');
 const [room,setRoom]=useState<Synced|null>(null),[tournament,setTournament]=useState<OnlineTournament|null>(null),[leaderboard,setLeaderboard]=useState<{name:string;rating:number;games:number;wins:number}[]>([]),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[now,setNow]=useState(Date.now()),[confirmResign,setConfirmResign]=useState(false);
 const {settings}=useBoardSettings(),material=useMemo(()=>materialFromPgn(room?.pgn??''),[room?.pgn]);
 const active=useRef(true),running=useRef(false),routeChanged=useRef(()=>{});
 const [last]=useState(()=>{try{return JSON.parse(localStorage.getItem('naqlah:online:last')??'null')as{id:string;tournament:boolean}|null;}catch{return null;}});
 useEffect(()=>{active.current=true;onToken(token);return()=>{active.current=false;};},[]);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),250);return()=>clearInterval(timer);},[]);
 useEffect(()=>{window.scrollTo({top:0,behavior:'instant'});setConfirmResign(false);},[tab,room?.id]);
 function receive(next:OnlineRoom){
  if(!active.current)return;
  setRoom(old=>old&&old.id===next.id&&old.revision>next.revision?old:{...next,receivedAt:Date.now()});setTab('room');
  onlineRoute('online',next.id);
  localStorage.setItem('naqlah:online:last',JSON.stringify({id:next.id,tournament:false}));
  const game=new Chess();game.loadPgn(next.pgn);
  if(game.history().length){game.setHeader('Result',next.result);onMatch({id:'online-'+next.id,at:Date.now(),updatedAt:Date.now(),pgn:game.pgn(),color:next.you,mode:'online',botId:null,botRank:0,result:next.result,assisted:false,variant:'standard'});}
 }
 async function run(action:string,extra:Record<string,unknown>={}){
  if(running.current)return;running.current=true;setBusy(true);setError('');
  try{
   localStorage.setItem('naqlah:online:name',name.trim());
   const result=await onlineRequest<OnlineRoom|OnlineTournament|{players:typeof leaderboard}>(token,{action,name:name.trim()||'لاعب نقلة',time,...extra});
   if(!active.current)return;
   if(action==='leaderboard'){setLeaderboard((result as {players:typeof leaderboard}).players);setTab('leaderboard');onlineRoute('online','leaderboard');}
   else if(action.startsWith('tournament')){const next=result as OnlineTournament;setTournament(next);setTab('tournament');onlineRoute('tournament',next.id);localStorage.setItem('naqlah:online:last',JSON.stringify({id:next.id,tournament:true}));}
   else receive(result as OnlineRoom);
  }catch(e){if(active.current)setError(e instanceof Error?e.message:'تعذّر الاتصال. اختياراتك محفوظة؛ جرّب تاني.');}
  finally{if(active.current)setBusy(false);running.current=false;}
 }
 routeChanged.current=()=>{
  const parts=location.hash.slice(1).split('/'),id=parts[2];
  if(parts[1]==='online'&&id==='leaderboard'){void run('leaderboard');return;}
  if(id&&/^[a-f0-9]{16}$/.test(id)){
   if(parts[1]==='online'){if(room?.id===id)setTab('room');else void run('join',{id});}
   else if(parts[1]==='tournament'){if(tournament?.id===id)setTab('tournament');else void run('tournament-join',{id});}
  }else if(parts[1]==='online'){setTab('home');if(id)setError('رابط الدعوة مش صحيح. الصق الرابط أو الكود في خانة الدعوة.');}
 };
 useEffect(()=>{const changed=()=>routeChanged.current();changed();window.addEventListener('hashchange',changed);return()=>window.removeEventListener('hashchange',changed);},[]);
 useEffect(()=>{
  if(tab!=='room'||!room||room.result!=='*')return;let stopped=false,polling=false;
  const timer=setInterval(async()=>{if(stopped||polling||running.current)return;polling=true;try{const next=await onlineRequest(token,{action:'state',id:room.id});if(!stopped){receive(next);setError('');}}catch(e){if(!stopped)setError('الاتصال اتقطع. بنحاول نرجع لنفس المباراة؛ الساعة مستمرة على السيرفر. '+(e instanceof Error?e.message:''));}finally{polling=false;}},1800);
  return()=>{stopped=true;clearInterval(timer);};
 },[room?.id,room?.result,tab]);
 useEffect(()=>{
  if(tab!=='tournament'||!tournament||tournament.status==='finished')return;let stopped=false;
  const timer=setInterval(async()=>{try{const next=await onlineRequest<OnlineTournament>(token,{action:'tournament-state',id:tournament.id});if(!stopped)setTournament(next);}catch{}},2500);
  return()=>{stopped=true;clearInterval(timer);};
 },[tab,tournament?.id,tournament?.status]);
 const game=new Chess();if(room){game.loadPgn(room.pgn);game.setHeader('Result',room.result);}
 const turn=game.turn(),waiting=room?.state==='waiting'||room?.state==='scheduled',opponent=room?.you==='w'?'b':'w';
 function clock(side:'w'|'b'){if(!room)return'';const elapsed=room.state==='active'&&turn===side&&room.activeAt!==null?Math.max(0,room.serverNow-room.activeAt+now-room.receivedAt):0;return clockLabel(Math.max(0,room.remaining[side]-elapsed));}
 async function copy(value:string){try{await navigator.clipboard.writeText(value);notify('اتنسخ رابط الدعوة.');}catch{notify('انسخ الرابط الظاهر في تفاصيل المباراة وابعته لصاحبك.');}}
 function joinCode(){const value=code.trim(),match=value.match(/(?:online|tournament)\/([a-f0-9]{16})/),id=match?.[1]??value;if(!/^[a-f0-9]{16}$/.test(id)){setError('اكتب كود من ١٦ حرف أو الصق رابط الدعوة.');return;}void run(value.includes('tournament/')?'tournament-join':'join',{id});}
 function home(){setTab('home');setError('');onlineRoute('online','',true);}
 function capturedFor(side:'w'|'b'){const balance=material.balance*(side==='w'?1:-1);return <span className="online-captured" aria-label={`مكاسب ${side==='w'?'الأبيض':'الأسود'}`}><span className="captured-pieces">{material[side].map((type,i)=><img key={i} src={pieceSource(side==='w'?'b':'w',type,settings.pieces)} alt={pieceName[type]}/>)}</span>{balance>0&&<bdi aria-label={`تفوق العتاد ${balance}`}>+{balance}</bdi>}</span>;}
 const navigation=<nav className="online-tabs" aria-label="أقسام الأونلاين"><button type="button" onClick={home} aria-pressed={tab==='home'}><Globe size={18}/>اللعب</button><button type="button" onClick={()=>void run('leaderboard')} aria-pressed={tab==='leaderboard'}><Trophy size={18}/>الترتيب</button>{tournament&&<button type="button" onClick={()=>void run('tournament-state',{id:tournament.id})} aria-pressed={tab==='tournament'}>البطولة</button>}{room&&<button type="button" onClick={()=>{setTab('room');onlineRoute('online',room.id,true);}} aria-pressed={tab==='room'}>مباراتي</button>}</nav>;
 const heading=<header className="online-heading"><div><h1 id="online-title" className="title-2">العب أونلاين</h1><span className="online-connection" role="status">{busy?'بنحدّث المباراة…':tab==='room'?(waiting?'في انتظار المنافس':room?.result==='*'?'مباراة ودية':'المباراة انتهت'):'ضد لاعبين حقيقيين'}</span></div><div className="online-page-actions"><button type="button" className="button secondary" aria-label="أوضاع اللعب" onClick={onClose}><ArrowRight size={20}/><span className="online-back-label">أوضاع اللعب</span></button></div></header>;
 return <section className="online-hub online-page" data-view={tab} aria-labelledby="online-title">
  {tab!=='room'&&heading}
  {error&&<p role="alert" className="error-message">{error}</p>}
  {tab!=='room'&&navigation}
  {tab==='home'&&<div className="online-lobby-panel online-home">
   <h2 className="title-2">العب مع صاحبك أو لاقي منافس</h2><p className="body-6 muted">مباراة حقيقية على نفس مساحة اللعب، والساعة والنتيجة محفوظين في خدمة الأونلاين.</p>
   <label className="form-label" htmlFor="online-name">اسمك في المباراة</label><input id="online-name" maxLength={30} value={name} onChange={e=>setName(e.target.value)} placeholder="لاعب نقلة"/>
   <label className="form-label" htmlFor="online-time">وقت كل لاعب</label><select id="online-time" value={time} onChange={e=>setTime(Number(e.target.value))}><option value={180000}>٣ دقائق</option><option value={300000}>٥ دقائق</option><option value={600000}>١٠ دقائق</option></select>
   <div className="online-actions"><button type="button" className="button primary" disabled={busy||!navigator.onLine} onClick={()=>void run('queue')}><Globe size={20}/>ابحث عن منافس</button><button type="button" className="button secondary" disabled={busy||!navigator.onLine} onClick={()=>void run('create')}><Users size={20}/>اعمل دعوة لصديق</button><button type="button" className="button secondary" disabled={busy||!navigator.onLine} onClick={()=>void run('tournament-create',{title:'بطولة '+(name||'الأصدقاء')})}><Trophy size={20}/>اعمل بطولة أصدقاء</button></div>
   <label className="form-label" htmlFor="online-code">عندك دعوة؟</label><input id="online-code" dir="ltr" value={code} onChange={e=>setCode(e.target.value)} placeholder="رابط الدعوة أو الكود"/><button type="button" className="button secondary" disabled={busy||!code.trim()||!navigator.onLine} onClick={joinCode}>انضم بالدعوة</button>
   {last&&<button type="button" className="text-button" disabled={busy} onClick={()=>void run(last.tournament?'tournament-state':'state',{id:last.id})}><ArrowCounterClockwise size={18}/>ارجع لآخر {last.tournament?'بطولة':'مباراة'}</button>}
   <p className="caption-2 muted">الساعة تستمر لو خرجت من الصفحة. مفيش تلميحات أو تحليل أثناء مباريات البشر. تقدم مدربك محفوظ على جهازك.</p>
   {!navigator.onLine&&<p className="inline-note" role="status">أنت أوفلاين. البوتات والمدرب واللعب على نفس الجهاز متاحين من قائمة اللعب.</p>}
  </div>}
  {tab==='room'&&room&&<div className={`online-room-layout ${waiting?'waiting-room':''}`}>
   <section className="online-board" aria-label="رقعة المباراة الأونلاين">
    <OnlinePlayer name={room.players[opponent]?.name??'في انتظار المنافس'} description={`منافسك · ${opponent==='w'?'الأبيض':'الأسود'}`} material={capturedFor(opponent)} time={clock(opponent)} active={room.state==='active'&&turn===opponent} onInvite={waiting&&!room.tournamentId?()=>void copy(inviteUrl(room.id)):undefined}/>
    <Board key={room.id} premoveColor={room.you} premoveScope={room.id} premoveWaiting={!waiting&&room.result==='*'&&turn!==room.you&&!error} reserve={164} fen={game.fen()} orientation={room.you} disabled={busy||waiting||room.result!=='*'||turn!==room.you||!!error} onMove={move=>void run('move',{id:room.id,move,revision:room.revision})} lastMove={(()=>{const m=game.history({verbose:true}).at(-1);return m?m.from+m.to:undefined;})()}>{busy?'بنثبت النقلة…':room.result!=='*'?`انتهت المباراة · ${room.result}`:waiting?'المباراة هتبدأ لما يجهز الطرفين.':turn===room.you?'دورك.':'دور منافسك.'}</Board>
    <OnlinePlayer name={room.players[room.you]?.name??'لاعب نقلة'} description={`أنت · ${room.you==='w'?'بالأبيض':'بالأسود'}`} material={capturedFor(room.you)} time={clock(room.you)} active={room.state==='active'&&turn===room.you}/>
    {room.result==='*'&&!waiting&&<div className="game-actions online-controls">{confirmResign?<><span className="online-resign-question">تنهي المباراة بالاستسلام؟</span><button type="button" className="button secondary danger-text" onClick={()=>{setConfirmResign(false);void run('resign',{id:room.id});}}>أكد الاستسلام</button><button type="button" className="button secondary" onClick={()=>setConfirmResign(false)}>كمّل اللعب</button></>:<><button type="button" className="button secondary" disabled={busy} onClick={()=>void run('draw',{id:room.id})}>{room.drawOffer&&room.drawOffer!==room.you?'اقبل عرض التعادل':'اعرض تعادل'}</button><button type="button" className="text-button danger-text" disabled={busy} onClick={()=>setConfirmResign(true)}>استسلام</button>{room.drawOffer&&room.drawOffer!==room.you&&<button type="button" className="text-button" onClick={()=>void run('decline-draw',{id:room.id})}>ارفض التعادل</button>}</>}</div>}
   </section>
   <aside className="online-room-side" aria-label="تفاصيل المباراة الأونلاين">
    {heading}
    {navigation}
    {waiting&&<section className="inline-note" role="status"><p>{room.state==='scheduled'?'الجولة لسه ما بدأتش أو بنستنى اللاعب التاني يفتح المباراة.':'في انتظار لاعب ينضم. شارك الدعوة مع صاحبك أو سيب البحث شغال.'}</p>{!room.tournamentId&&<><input aria-label="رابط دعوة المباراة" readOnly dir="ltr" value={inviteUrl(room.id)}/><button type="button" className="button secondary" onClick={()=>void copy(inviteUrl(room.id))}><Copy size={18}/>انسخ دعوة المباراة</button><button type="button" className="text-button" disabled={busy} onClick={()=>void run('cancel',{id:room.id})}>إلغاء الانتظار</button></>}</section>}
    {room.result!=='*'&&<p className="online-result" role="status">{room.result==='1/2-1/2'?'تعادل.':room.result===(room.you==='w'?'1-0':'0-1')?'مبروك، كسبت المباراة.':'المباراة انتهت بخسارتك. راجع قراراتك وجرّب تاني.'} النتيجة اتحفظت في سجل مبارياتك.</p>}
    <h2 className="title-3">النقلات</h2><div className="variation" dir="ltr">{game.history().length?game.history().map((san,i)=><span key={i}>{i%2===0?`${i/2+1}. `:''}{san} </span>):<span className="muted" dir="rtl">أول نقلة هتظهر هنا.</span>}</div>
    <button type="button" className="button secondary" onClick={()=>saveText(game.pgn(),'naqlah-online.pgn','application/x-chess-pgn')}>نزّل المباراة PGN</button>
    {room.tournamentId&&<button type="button" className="button primary" onClick={()=>void run('tournament-state',{id:room.tournamentId})}>ارجع للبطولة</button>}
    <p className="caption-2 muted"><WifiHigh size={15}/> الوقت والنتيجة معتمدين على خدمة اللعب. الترتيب ودي وداخلي لنقلة.</p>
   </aside>
  </div>}
  {tab==='tournament'&&tournament&&<section className="online-lobby-panel">
   <h2 className="title-2">{tournament.name}</h2><p className="body-6 muted">٤ لاعبين · دوري من ٣ جولات · الفوز نقطة والتعادل نصف نقطة. كل جولة تبدأ بعد اكتمال نتائج السابقة، والساعة تبدأ لما يفتح الطرفان مباراتهما.</p>
   <input aria-label="رابط دعوة البطولة" readOnly dir="ltr" value={inviteUrl(tournament.id,true)}/><button type="button" className="button secondary" onClick={()=>void copy(inviteUrl(tournament.id,true))}>انسخ دعوة البطولة</button>
   <div className="standings">{tournament.players.slice().sort((a,b)=>b.points-a.points).map((p,i)=><div key={i}><strong>{p.name}{p.you?' · أنت':''}</strong><bdi>{p.points} نقطة</bdi></div>)}</div>
   {tournament.status==='waiting'&&<p role="status">انضم {tournament.players.length} من ٤ لاعبين.</p>}
   {tournament.status==='waiting'&&tournament.host&&<button type="button" className="button primary" disabled={busy||tournament.players.length!==4} onClick={()=>void run('tournament-start',{id:tournament.id})}>ابدأ البطولة</button>}
   {!tournament.joined&&<button type="button" className="button primary" disabled={busy||tournament.status!=='waiting'} onClick={()=>void run('tournament-join',{id:tournament.id})}>انضم للبطولة</button>}
   {tournament.status!=='waiting'&&<><h3 className="title-2">{tournament.status==='finished'?'النتيجة النهائية':`الجولة ${tournament.round+1}`}</h3>{tournament.matches.filter(m=>m.round===Math.min(2,tournament.round)).map(m=><div className="tournament-match" key={m.id}><span>{m.white} × {m.black}</span><bdi>{m.result}</bdi>{m.mine&&<button type="button" className="button secondary" disabled={busy} onClick={()=>void run('state',{id:m.id})}>افتح المباراة</button>}</div>)}</>}
  </section>}
  {tab==='leaderboard'&&<section className="online-lobby-panel"><h2 className="title-2">الترتيب الودي</h2><p className="body-6 muted">نتائج مباريات البشر المكتملة فقط. البداية ١٢٠٠ نقطة داخلية؛ دي مش تصنيفات رسمية. الاسم مرتبط بهوية جهازك.</p><div className="standings">{leaderboard.map((p,i)=><div key={i}><span>{i+1}. {p.name}<small>{p.games} مباراة · {p.wins} فوز</small></span><strong>{p.rating}</strong></div>)}</div>{!leaderboard.length&&<p className="inline-note">أول مباراة مكتملة هتبدأ سجل الترتيب.</p>}</section>}
 </section>;
}
