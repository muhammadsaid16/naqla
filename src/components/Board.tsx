import {useEffect,useLayoutEffect,useMemo,useRef,useState,type KeyboardEvent,type PointerEvent} from 'react';
import {Chess,type Color,type PieceSymbol,type Square} from 'chess.js';
import {ArrowsClockwise,CaretLeft,CaretRight,GearSix,Trash,Flask,X} from '@phosphor-icons/react';
import {BrilliantMoment} from './BrilliantMoment';
import {MoveGrade} from './MoveGrade';
import {brilliantEvidence,playUci} from '../lib/analysis';
import {legalTransition,materialFromPgn,pieceName,pieceSource,premoveTargets,resolveBoardMove,reviewSquare,type BoardArrow,type BoardDiagram} from '../lib/board-tools';
import {boardSound,unlockBoardSound} from '../lib/board-sound';
import type {Review} from '../lib/types';
import {useBoardFit} from './useBoardFit';
import {useBoardSettings} from './useBoardSettings';
import {Modal} from './Modal';
import {VariationLab} from './VariationLab';
import './board.css';

type Props={onSquare?:(square:Square)=>void;showCoordinates?:boolean;hidePieces?:boolean;reserve?:number;fen:string;disabled?:boolean;orientation:Color;onMove:(move:string)=>void;lastMove?:string;hint?:string;gradeReview?:Review|null;brilliantReview?:Review|null;celebrateBrilliant?:boolean;onFlip?:()=>void;onPrevious?:()=>void;onNext?:()=>void;canPrevious?:boolean;canNext?:boolean;children?:React.ReactNode;
  materialPgn?:string;diagram?:BoardDiagram|null;allowExplore?:boolean;exploreReady?:boolean;onExploringChange?:(open:boolean)=>void;
  premoveColor?:Color;premoveWaiting?:boolean;premoveScope?:string;quiet?:boolean;
};
type Gesture={id:number;from:Square;x:number;y:number;active:boolean;draw:boolean;color:BoardArrow['color'];piece?:{color:Color;type:PieceSymbol}};
export function Board({onSquare,showCoordinates=true,hidePieces=false,reserve=112,fen,disabled,orientation,onMove,lastMove,hint,gradeReview,brilliantReview,celebrateBrilliant=false,onFlip,onPrevious,onNext,canPrevious,canNext,children,materialPgn,diagram,allowExplore=false,exploreReady=false,onExploringChange,premoveColor,premoveWaiting=false,premoveScope='',quiet=false}:Props){
  const shell=useBoardFit(reserve),board=useRef<HTMLDivElement>(null),{settings,update,error}=useBoardSettings();
  const game=useMemo(()=>new Chess(fen),[fen]),[selected,setSelected]=useState<Square|null>(null),[promotion,setPromotion]=useState<{from:Square;to:Square;queued:boolean}|null>(null),[focusIndex,setFocusIndex]=useState(56);
  const labRoot=useRef({fen,orientation});
  const buttons=useRef<(HTMLButtonElement|null)[]>([]),[settingsOpen,setSettingsOpen]=useState(false),[labOpen,setLabOpen]=useState(false),[arrows,setArrows]=useState<BoardArrow[]>([]),[marks,setMarks]=useState<Square[]>([]),[draft,setDraft]=useState<BoardArrow|null>(null),[dismissedDiagram,setDismissedDiagram]=useState('');
  const [queued,setQueued]=useState<{move:string;fen:string}|null>(null),queuedRef=useRef(queued),[queueNotice,setQueueNotice]=useState('');queuedRef.current=queued;
  const gesture=useRef<Gesture|null>(null),[dragging,setDragging]=useState<Gesture|null>(null),ghost=useRef<HTMLImageElement>(null),suppressClick=useRef(false),previous=useRef({fen,orientation}),oldScope=useRef(premoveScope),oldOrientation=useRef(orientation);
  const latest=useRef({onMove,disabled,premoveWaiting});latest.current={onMove,disabled,premoveWaiting};
  const files=orientation==='w'?'abcdefgh':'hgfedcba',ranks=orientation==='w'?'87654321':'12345678',squares=[...ranks].flatMap(r=>[...files].map(f=>(f+r)as Square));
  const canQueue=!!premoveColor&&settings.premoves&&premoveWaiting&&game.turn()!==premoveColor&&!onSquare;
  const selectable=canQueue?premoveColor:game.turn(),moves=selected&&!canQueue?game.moves({square:selected,verbose:true}):[],destinations=new Set<Square>(selected&&canQueue?premoveTargets(fen,selected,premoveColor!):moves.map(m=>m.to));
  const checkedKing=game.isCheck()?game.board().flat().find(p=>p?.color===game.turn()&&p.type==='k')?.square:null,brilliant=brilliantReview?brilliantEvidence(brilliantReview):null;
  const material=useMemo(()=>materialPgn===undefined?null:materialFromPgn(materialPgn,fen),[materialPgn,fen]);
  const gradeSquare=useMemo(()=>gradeReview&&!hidePieces?reviewSquare(gradeReview,fen):null,[gradeReview,fen,hidePieces]);
  // Compare content: automatic coach diagrams may be recreated on every parent render.
  const diagramKey=diagram?.fen===fen?JSON.stringify(diagram):'',activeDiagram=diagramKey&&diagramKey!==dismissedDiagram?diagram:null;
  const point=(square:Square)=>({x:files.indexOf(square[0])*100+50,y:ranks.indexOf(square[1])*100+50});
  function clearDrawings(){if(arrows.length)setArrows([]);if(marks.length)setMarks([]);if(draft)setDraft(null);if(activeDiagram)setDismissedDiagram(diagramKey);}
  useEffect(()=>setDismissedDiagram(''),[fen,orientation,diagramKey]);
  function clearQueue(){queuedRef.current=null;setQueued(null);setQueueNotice('');}
  useEffect(()=>{setSelected(null);setPromotion(null);setArrows([]);setMarks([]);setDraft(null);gesture.current=null;setDragging(null);},[fen,orientation]);
  useEffect(()=>{if(promotion)buttons.current.find(b=>b?.dataset.square===promotion.to)?.blur();},[promotion]);
  useEffect(()=>{
    if(oldScope.current!==premoveScope||oldOrientation.current!==orientation||!settings.premoves){oldScope.current=premoveScope;oldOrientation.current=orientation;clearQueue();return;}
    const q=queuedRef.current;if(!q)return;
    if(q.fen!==fen&&!legalTransition(q.fen,fen)){clearQueue();setQueueNotice('اتلغت النقلة المسبقة لأن الموقف اتغير.');return;}
    if(game.turn()===premoveColor&&!disabled){clearQueue();try{playUci(new Chess(fen),q.move);latest.current.onMove(q.move);}catch{setQueueNotice('اتلغت النقلة المسبقة لأنها بقت غير قانونية.');}}
    else if(!premoveWaiting&&game.turn()!==premoveColor)clearQueue();
  },[fen,disabled,premoveWaiting,premoveColor,premoveScope,orientation,settings.premoves]);
  useLayoutEffect(()=>{
    const last=previous.current;previous.current={fen,orientation};if(last.orientation!==orientation||hidePieces)return;
    const move=legalTransition(last.fen,fen);if(!move)return;
    if(settings.sound&&!quiet)boardSound(game.isCheck()?'check':move.captured?'capture':'move');
    const duration=settings.motion==='off'||matchMedia('(prefers-reduced-motion: reduce)').matches?0:settings.motion==='fast'?100:200;if(!duration)return;
    const paths=[{from:move.from,to:move.to}];if(move.isKingsideCastle()||move.isQueensideCastle())paths.push({from:((move.isKingsideCastle()?'h':'a')+move.from[1])as Square,to:((move.isKingsideCastle()?'f':'d')+move.from[1])as Square});
    for(const path of paths){const image=board.current?.querySelector<HTMLImageElement>(`[data-square=${path.to}] .piece`),a=point(path.from),b=point(path.to);image?.animate([{transform:`translate(${a.x-b.x}%,${a.y-b.y}%)`},{transform:'translate(0,0)'}],{duration,easing:'cubic-bezier(.22,1,.36,1)'});}
  },[fen,orientation,hidePieces]);
  useEffect(()=>{onExploringChange?.(labOpen);return()=>{onExploringChange?.(false);};},[labOpen,onExploringChange]);
  useEffect(()=>{if(!allowExplore)setLabOpen(false);},[allowExplore]);
  useEffect(()=>{if(!settings.sound)return;const unlock=()=>unlockBoardSound();document.addEventListener('pointerdown',unlock);document.addEventListener('keydown',unlock);return()=>{document.removeEventListener('pointerdown',unlock);document.removeEventListener('keydown',unlock);};},[settings.sound]);
  function commit(from:Square,to:Square){
    if(canQueue){if(!premoveTargets(fen,from,premoveColor!).includes(to))return;const piece=game.get(from);if(piece?.type==='p'&&['1','8'].includes(to[1]))setPromotion({from,to,queued:true});else saveQueue(from+to);return;}
    if(disabled||onSquare)return;const move=resolveBoardMove(game,from,to);if(!move)return;
    if(move.promotion)setPromotion({from,to:move.to,queued:false});else{onMove(from+move.to);setSelected(null);}
  }
  function saveQueue(move:string){const next={move,fen};queuedRef.current=next;setQueued(next);setSelected(null);setQueueNotice('');}
  function choose(square:Square){if(promotion||disabled&&!canQueue)return;if(onSquare){onSquare(square);return;}if(selected&&(destinations.has(square)||!canQueue&&resolveBoardMove(game,selected,square)))commit(selected,square);else if(game.get(square)?.color===selectable){clearQueue();setSelected(selected===square?null:square);}else setSelected(null);}
  function handleKey(event:KeyboardEvent,index:number){const offset={ArrowLeft:-1,ArrowRight:1,ArrowUp:-8,ArrowDown:8}[event.key];if(offset!==undefined){event.preventDefault();const next=Math.max(0,Math.min(63,index+offset));setFocusIndex(next);buttons.current[next]?.focus();}if(event.key==='Escape'){setSelected(null);clearDrawings();clearQueue();}}
  function squareAt(x:number,y:number):Square|null{const rect=board.current?.getBoundingClientRect();if(!rect||x<rect.left||x>=rect.right||y<rect.top||y>=rect.bottom)return null;return squares[Math.floor((y-rect.top)/rect.height*8)*8+Math.floor((x-rect.left)/rect.width*8)]??null;}
  function pointerDown(event:PointerEvent,square:Square){
    if(promotion)return;suppressClick.current=false;
    const draw=event.button===2&&event.pointerType==='mouse'&&matchMedia('(min-width:761px) and (pointer:fine)').matches&&!onSquare;
    const piece=game.get(square);if(!draw&&(event.button!==0||disabled&&!canQueue||onSquare||piece?.color!==selectable))return;
    if(draw)event.preventDefault();else clearQueue();
    gesture.current={id:event.pointerId,from:square,x:event.clientX,y:event.clientY,active:draw,draw,color:event.ctrlKey?'red':event.shiftKey?'blue':'orange',piece:piece??undefined};
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function pointerMove(event:PointerEvent){const g=gesture.current;if(!g||g.id!==event.pointerId)return;
    if(g.draw){const to=squareAt(event.clientX,event.clientY);setDraft(to?{from:g.from,to,color:g.color}:null);return;}
    if(!g.active&&Math.hypot(event.clientX-g.x,event.clientY-g.y)>6){g.active=true;setSelected(g.from);setDragging({...g,x:event.clientX,y:event.clientY});}
    if(g.active&&ghost.current){const rect=board.current!.getBoundingClientRect(),size=rect.width/8;ghost.current.style.transform=`translate(${event.clientX-rect.left-size/2}px,${event.clientY-rect.top-size/2}px)`;}
  }
  function pointerEnd(event:PointerEvent,cancel=false){const g=gesture.current;if(!g||g.id!==event.pointerId)return;gesture.current=null;setDragging(null);setDraft(null);if(!g.active)return;suppressClick.current=true;const to=squareAt(event.clientX,event.clientY);if(cancel||!to)return;
    if(g.draw){if(g.from===to)setMarks(old=>old.includes(to)?old.filter(s=>s!==to):[...old,to]);else setArrows(old=>old.some(a=>a.from===g.from&&a.to===to)?old.filter(a=>a.from!==g.from||a.to!==to):[...old.slice(-19),{from:g.from,to,color:g.color}]);}else commit(g.from,to);
  }
  function materialRow(side:Color){if(!material)return null;const balance=material.balance*(side==='w'?1:-1);return <div className="board-material" aria-label={`مكاسب ${side==='w'?'الأبيض':'الأسود'}`}><span className="captured-pieces">{material[side].map((type,i)=><img key={i} src={pieceSource(side==='w'?'b':'w',type,settings.pieces)} alt={pieceName[type]}/>)}</span>{balance>0&&<bdi className="material-balance" aria-label={`تفوق العتاد ${balance}`}>+{balance}</bdi>}</div>;}
  const allArrows=[...(activeDiagram?.arrows??[]),...arrows,...(draft?[draft]:[])];
  return <div className="board-shell" ref={shell} data-board-theme={settings.theme} data-piece-set={settings.pieces}>
    {materialRow(orientation==='w'?'b':'w')}
    <div className="board" ref={board} data-fen={fen} dir="ltr" role="group" aria-label="رقعة الشطرنج. استخدم الأسهم للتنقل واضغط مسافة أو إدخال لاختيار القطعة والمربع." onContextMenu={e=>{if(matchMedia('(min-width:761px) and (pointer:fine)').matches&&!onSquare)e.preventDefault();}} onPointerDownCapture={e=>{if(e.button===0)clearDrawings();}} onClickCapture={e=>{if(e.button===0)clearDrawings();}} onPointerMove={pointerMove} onPointerUp={e=>pointerEnd(e)} onPointerCancel={e=>pointerEnd(e,true)}>
      {squares.map((square,index)=>{const piece=game.get(square),dark=((square.charCodeAt(0)-97)+Number(square[1]))%2===1,recent=lastMove?.slice(0,2)===square||lastMove?.slice(2,4)===square;
        return <button key={square} ref={node=>{buttons.current[index]=node;}} type="button" data-square={square} tabIndex={index===focusIndex?0:-1} className={`square ${dark?'dark':'light'} ${recent?'recent':''} ${selected===square?'selected':''} ${hint?.slice(0,2)===square?'hinted':''} ${checkedKing===square?'checked':''} ${queued?.move.slice(0,2)===square||queued?.move.slice(2,4)===square?'premoved':''} ${activeDiagram?.squares.includes(square)?'coach-marked':''} ${marks.includes(square)?'user-marked':''}`} style={{touchAction:!onSquare&&piece?.color===selectable&&(!disabled||canQueue)?'none':'auto'}} aria-label={`${square}${piece&&!hidePieces?` ${piece.color==='w'?'أبيض':'أسود'} ${pieceName[piece.type]}`:' فارغ'}${destinations.has(square)?' نقلة متاحة':''}`} aria-pressed={selected===square} aria-disabled={disabled&&!canQueue||undefined} onClick={()=>{if(suppressClick.current){suppressClick.current=false;return;}setFocusIndex(index);choose(square);}} onKeyDown={e=>handleKey(e,index)} onPointerDown={e=>pointerDown(e,square)}>
          {piece&&!hidePieces&&<img draggable={false} src={pieceSource(piece.color,piece.type,settings.pieces)} alt="" className={`piece ${dragging?.from===square?'piece-drag-source':''}`}/>}
          {brilliant&&brilliantReview&&brilliant.square===square&&<BrilliantMoment key={brilliantReview.id} review={brilliantReview} celebrate={celebrateBrilliant} showMark={gradeSquare!==square&&piece?.color===brilliantReview.color}/>}
          {gradeReview&&gradeSquare===square&&<MoveGrade review={gradeReview} onBoard/>}
          {settings.legalMoves&&destinations.has(square)&&<span className={piece?'capture-ring':'move-dot'}/>}
          {showCoordinates&&settings.coordinates&&index%8===0&&<span className="coordinate rank">{square[1]}</span>}{showCoordinates&&settings.coordinates&&index>=56&&<span className="coordinate file">{square[0]}</span>}
        </button>;
      })}
      {!!allArrows.length&&<svg className="board-arrows" viewBox="0 0 800 800" aria-label={activeDiagram?.label??'أسهم توضيحية'} role="img">{allArrows.map((a,i)=>{
        const from=point(a.from),to=point(a.to),color=a.color??'orange';
        if(a.from===a.to)return <circle key={i} className={`board-drawing-ring arrow-${color}`} cx={from.x} cy={from.y} r="36"/>;
        const length=Math.hypot(to.x-from.x,to.y-from.y),neck=length-40,angle=Math.atan2(to.y-from.y,to.x-from.x)*180/Math.PI;
        // One filled silhouette avoids dark seams; the tip lands exactly at the square center.
        return <path key={i} className={`board-arrow arrow-${color}`} data-from={a.from} data-to={a.to} transform={`translate(${from.x} ${from.y}) rotate(${angle})`} d={`M0,-10 H${neck} V-25 L${length},0 L${neck},25 V10 H0 Z`}/>;
      })}</svg>}
      {dragging?.piece&&<img className="dragged-piece" ref={ghost} draggable={false} alt="" src={pieceSource(dragging.piece.color,dragging.piece.type,settings.pieces)} style={{transform:`translate(${dragging.x-(board.current?.getBoundingClientRect().left??0)-(board.current?.clientWidth??0)/16}px,${dragging.y-(board.current?.getBoundingClientRect().top??0)-(board.current?.clientWidth??0)/16}px)`}}/>}
      {promotion&&<div className="promotion-picker" role="dialog" aria-modal="true" aria-label="اختار قطعة الترقية" onKeyDown={e=>{if(e.key==='Escape')setPromotion(null);if(e.key==='Tab'){const controls=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button')),i=controls.indexOf(document.activeElement as HTMLButtonElement);e.preventDefault();controls[(i+(e.shiftKey?-1:1)+controls.length)%controls.length]?.focus();}}}><span>ترقّي البيدق لإيه؟</span><div>{(['q','r','b','n']as PieceSymbol[]).map((type,index)=><button type="button" autoFocus={index===0} key={type} aria-label={`ترقية إلى ${pieceName[type]}`} onClick={()=>{const move=promotion.from+promotion.to+type;if(promotion.queued)saveQueue(move);else onMove(move);setPromotion(null);}}><img src={pieceSource(promotion.queued?premoveColor!:game.turn(),type,settings.pieces)} alt={pieceName[type]}/></button>)}</div><button className="text-button" type="button" onClick={()=>setPromotion(null)}>إلغاء</button></div>}
    </div>
    {materialRow(orientation)}
    <div className="board-toolbar" dir="rtl"><span className="caption-2"><span className="board-instruction">{children??'اختار القطعة وبعدين مربع الوصول'}</span>{brilliant&&brilliantReview&&<BrilliantMoment key={brilliantReview.id} review={brilliantReview} celebrate={celebrateBrilliant} caption/>}</span><div className="toolbar-actions">
      {onPrevious&&<button type="button" className="icon-button" aria-label="النقلة السابقة" onClick={onPrevious} disabled={!canPrevious}><CaretRight size={20}/></button>}{onNext&&<button type="button" className="icon-button" aria-label="النقلة التالية" onClick={onNext} disabled={!canNext}><CaretLeft size={20}/></button>}{onFlip&&<button type="button" className="icon-button" aria-label="اقلب الرقعة" title="اقلب الرقعة" onClick={onFlip}><ArrowsClockwise size={20}/></button>}
      {(arrows.length>0||marks.length>0)&&<button type="button" className="icon-button clear-board-drawing" aria-label="امسح الرسومات" onClick={clearDrawings}><Trash size={18}/></button>}
      {allowExplore&&<button type="button" className="icon-button" aria-label="جرّب نقلات من الموقف" title="جرّب نقلات من الموقف" onClick={()=>{clearQueue();labRoot.current={fen,orientation};setLabOpen(true);}}><Flask size={20}/></button>}
      <button type="button" className="icon-button" aria-label="إعدادات الرقعة" title="إعدادات الرقعة" onClick={()=>setSettingsOpen(true)}><GearSix size={20}/></button>
    </div></div>
    {(queued||queueNotice)&&<div className="premove-notice" role="status">{queued?<><span>نقلة مسبقة: <bdi>{queued.move}</bdi></span><button type="button" className="icon-button" aria-label="إلغاء النقلة المسبقة" onClick={clearQueue}><X size={16}/></button></>:queueNotice}</div>}
    {activeDiagram&&<p className="diagram-caption caption-2" role="status">{activeDiagram.label}</p>}
    {settingsOpen&&<Modal title="إعدادات الرقعة" onClose={()=>setSettingsOpen(false)}><div className="board-settings"><p className="body-6 muted">اختياراتك محفوظة على الجهاز وبتشتغل أوفلاين.</p><label>ألوان الرقعة<select aria-label="ألوان الرقعة" value={settings.theme} onChange={e=>update({...settings,theme:e.target.value as typeof settings.theme})}><option value="blue">أزرق كلاسيكي</option><option value="green">أخضر كلاسيكي</option><option value="wood">خشبي هادي</option><option value="slate">أزرق رمادي</option></select></label><label>شكل القطع<select aria-label="شكل القطع" value={settings.pieces} onChange={e=>update({...settings,pieces:e.target.value as typeof settings.pieces})}><option value="classic">كلاسيكي مجسّم</option><option value="minimal">بسيط وواضح</option></select></label><label>حركة القطع<select aria-label="حركة القطع" value={settings.motion} onChange={e=>update({...settings,motion:e.target.value as typeof settings.motion})}><option value="normal">سلسة</option><option value="fast">سريعة</option><option value="off">بدون حركة</option></select></label>{([{key:'sound',text:'أصوات النقل والأخذ والكش'},{key:'coordinates',text:'حروف وأرقام الرقعة'},{key:'legalMoves',text:'علامات النقلات المتاحة'},{key:'premoves',text:'تفعيل النقلة المسبقة'}]as const).map(option=><label className="board-setting-toggle" key={option.key}><input type="checkbox" checked={settings[option.key]} onChange={e=>{if(option.key==='sound'&&e.target.checked)unlockBoardSound();update({...settings,[option.key]:e.target.checked});}}/>{option.text}</label>)}<p className="caption-2 muted">النقلة المسبقة متاحة ضد البوتات والأونلاين. بتتنفذ لو فضلت قانونية؛ ألغِها من علامة الإغلاق أو Escape.</p><p className="desktop-drawing-help caption-2 muted">ارسم بسحب زر الماوس اليمين، أو اضغطه لتحديد مربع. Ctrl للأحمر وShift للأزرق. كليك شمال على الرقعة أو Escape يمسح الرسومات.</p>{error&&<p className="error-message" role="alert">{error}</p>}<button type="button" className="button primary" onClick={()=>setSettingsOpen(false)}>تم</button></div></Modal>}
    {labOpen&&allowExplore&&<VariationLab fen={labRoot.current.fen} orientation={labRoot.current.orientation} ready={exploreReady} onClose={()=>setLabOpen(false)}/>}
  </div>;
}
