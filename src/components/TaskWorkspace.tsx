import {useEffect,useRef,useState,type ReactNode} from 'react';

/** A companion pane beside the board on desktop, directly selectable on a phone. */
export function TaskWorkspace({children,className,label='تفاصيل المهمة',attention=false,focusKey}:{children:ReactNode;className:string;label?:string;attention?:boolean;focusKey?:string|number}) {
  const nav=useRef<HTMLElement>(null);
  function resetScroll(){if(matchMedia('(max-width:760px)').matches)(nav.current?.closest('dialog')??window).scrollTo({top:0,behavior:'instant'});}
  const [pane,setPane]=useState<'board'|'details'>(attention?'details':'board');
  useEffect(()=>{setPane(attention?'details':'board');resetScroll();},[attention,focusKey]);
  function choose(next:'board'|'details'){setPane(next);resetScroll();}
  return <><nav ref={nav} className="mobile-task-nav" aria-label="عرض مساحة التدريب"><button type="button" aria-pressed={pane==='board'} onClick={()=>choose('board')}>الرقعة</button><button type="button" aria-pressed={pane==='details'} onClick={()=>choose('details')}>{label}</button></nav><div className={`${className} task-workspace`} data-task-pane={pane}>{children}</div></>;
}
