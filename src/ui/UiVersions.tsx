import {createContext,useContext,useLayoutEffect,useState,type MouseEvent,type ReactNode} from 'react';
import {ArrowUUpRight,Palette} from '@phosphor-icons/react';

export type UiVersion='v1'|'v2'|'v3';
export const uiVersions=[
 {id:'v1' as const,name:'Focus',arabic:'تركيز',description:'واجهة داكنة، تنقّل صغير، ومساحة أكبر للعب.'},
 {id:'v2' as const,name:'Studio',arabic:'ستوديو',description:'واجهة فاتحة، تنقّل علوي، وتفاصيل هادية.'},
 {id:'v3' as const,name:'Club',arabic:'النادي',description:'طابع دافئ، قوائم واضحة، وكل أدواتك قريبة.'},
];
export function versionFromPath(path:string):UiVersion|null{const match=/^\/(v[123])\/?$/.exec(path);return match?match[1] as UiVersion:null;}
const UiContext=createContext<{version:UiVersion;isPreview:boolean;switchTo:(version:UiVersion|null,event:MouseEvent<HTMLAnchorElement>)=>void}>({version:'v2',isPreview:false,switchTo:()=>{}});
export const useUiVersion=()=>useContext(UiContext);

export function UiVersionProvider({children}:{children:ReactNode}){
 const [path,setPath]=useState(()=>location.pathname);
 const previewVersion=versionFromPath(path),version=previewVersion??'v2',isPreview=previewVersion!==null;
 useLayoutEffect(()=>{
  const update=()=>setPath(location.pathname);
  window.addEventListener('popstate',update);return()=>window.removeEventListener('popstate',update);
 },[]);
 useLayoutEffect(()=>{
  document.documentElement.dataset.ui=version;
  const theme=document.querySelector('meta[name="theme-color"]'),previousColor=theme?.getAttribute('content')??'#181818';
  theme?.setAttribute('content',version==='v2'?'#f4f5f7':'#181818');
  const previousTitle=document.title;
  if(isPreview)document.title=`نقلة | ${uiVersions.find(item=>item.id===version)!.name} · ${version.toUpperCase()}`;
  const robots=isPreview?document.createElement('meta'):null;
  if(robots){robots.name='robots';robots.content='noindex,follow';document.head.append(robots);}
  const frame=requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));
  return()=>{cancelAnimationFrame(frame);robots?.remove();theme?.setAttribute('content',previousColor);document.title=previousTitle;};
 },[version,isPreview]);
 function switchTo(next:UiVersion|null,event:MouseEvent<HTMLAnchorElement>){
  if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault();const nextPath=next?'/'+next:'/';if(nextPath===path)return;
  history.pushState(null,'',`${nextPath}${location.search}${location.hash}`);setPath(nextPath);
 }
 return <UiContext.Provider value={{version,isPreview,switchTo}}>{children}</UiContext.Provider>;
}

export function UiVersionSwitcher(){
 const {version,isPreview,switchTo}=useUiVersion();
 const [suffix,setSuffix]=useState(()=>location.search+location.hash);
 useLayoutEffect(()=>{const update=()=>setSuffix(location.search+location.hash);window.addEventListener('hashchange',update);window.addEventListener('popstate',update);return()=>{window.removeEventListener('hashchange',update);window.removeEventListener('popstate',update);};},[]);
 if(!isPreview)return null;
 return <nav className="ui-version-switcher" aria-label="اختيار تصميم الواجهة">
  <Palette size={18} aria-hidden="true"/>
  <div className="ui-version-options" dir="ltr">{uiVersions.map(item=><a key={item.id} href={`/${item.id}${suffix}`} onClick={event=>switchTo(item.id,event)} aria-current={version===item.id?'page':undefined} title={`${item.name} · ${item.description}`}><b>{item.id.toUpperCase()}</b><span>{item.name}</span></a>)}</div>
  <a className="ui-original-link" href={`/${suffix}`} onClick={event=>switchTo(null,event)} aria-label="الموقع الرئيسي" title="الموقع الرئيسي"><ArrowUUpRight size={18} aria-hidden="true"/></a>
 </nav>;
}
