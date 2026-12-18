import {ArrowUpLeft,ClockCounterClockwise,Star,CheckCircle,type Icon} from '@phosphor-icons/react';
import {Chess} from 'chess.js';
import {useUiVersion} from './UiVersions';

export type LobbyMode={id:string;title:string;note:string;icon:Icon;action:()=>void};
type Props={modes:LobbyMode[];hasMatch:boolean;onResume:()=>void;onHistory:()=>void;onFavorites:()=>void;onScenarios:()=>void;onImport:()=>void};
const position=new Chess();for(const move of ['e4','e5','Nf3','Nc6'])position.move(move);
const pieces=position.board();
const copy={
 v1:{eyebrow:'مساحة اللعب',title:<>الرقعة ليك.<br/>والخطوة الجاية عليك.</>,note:'اختار تحدّيك، وخد وقتك. مدربك موجود لما تحتاج تفهم الفكرة.'},
 v2:{eyebrow:'وقت لنقلة أحسن',title:<>كل مرة تلعب،<br/>حاجة جديدة تتعلّمها.</>,note:'مباراة، فكرة، أو تدريب قصير. ابدأ بالطريقة اللي تناسب يومك.'},
 v3:{eyebrow:'أهلًا بيك في النادي',title:<>لعبة قديمة.<br/>وفكرة جديدة كل يوم.</>,note:'خصم مناسب، ومدرب يفكّر معاك. اختار مقعدك وابدأ اللعب.'},
};
function PositionPreview(){return <figure className="lobby-position" aria-label="مثال لتطوير القطع في الافتتاح"><div className="lobby-preview-board" dir="ltr" aria-hidden="true">{pieces.flatMap((rank,r)=>rank.map((piece,c)=><span key={`${r}-${c}`} className={(r+c)%2?'dark':'light'}>{piece&&<img src={`/pieces/${piece.color}${piece.type.toUpperCase()}.svg`} alt="" draggable={false}/>}</span>))}</div><figcaption><span><CheckCircle size={16} aria-hidden="true"/>طوّر قطعك</span><bdi dir="ltr">1. e4 e5 2. Nf3 Nc6</bdi></figcaption></figure>;}

export function VersionLobby({modes,hasMatch,onResume,onHistory,onFavorites,onScenarios,onImport}:Props){
 const {version}=useUiVersion();if(!version)return null;
 const text=copy[version];
 return <div className={`design-lobby design-lobby-${version}`}>
  <section className="lobby-intro"><div className="lobby-intro-copy"><span className="eyebrow">{text.eyebrow}</span><h2>{text.title}</h2><p className="body-3 muted">{text.note}</p><div className="lobby-hero-actions"><button type="button" className="button primary" onClick={modes.find(mode=>mode.id==='coach')!.action}>ابدأ مع المدرب<ArrowUpLeft size={20} aria-hidden="true"/></button><button type="button" className="text-button" onClick={onResume}><ClockCounterClockwise size={18} aria-hidden="true"/>{hasMatch?'كمّل مباراتك':'استكشف الرقعة'}</button></div><span className="lobby-local-note caption-2 muted">مباراتك وتقدّمك محفوظين على جهازك.</span></div><PositionPreview/></section>
  <section className="lobby-modes-section" aria-labelledby="lobby-modes-title"><div className="lobby-section-title"><h2 className="title-3" id="lobby-modes-title">اختار طريقة اللعب</h2><span className="caption-2 muted">على مزاجك، وعلى مستواك</span></div><div className="version-mode-grid">{modes.map((mode,index)=><button type="button" key={mode.id} className={`version-mode-card mode-${mode.id}`} onClick={mode.action}><span className="version-mode-icon"><mode.icon size={26} weight="duotone" aria-hidden="true"/></span><span className="version-mode-copy"><strong>{mode.title}</strong><span>{mode.note}</span></span><span className="version-mode-index" aria-hidden="true">{String(index+1).padStart(2,'0')}</span><ArrowUpLeft className="version-mode-arrow" size={18} aria-hidden="true"/></button>)}</div></section>
  <div className="version-lobby-footer"><div><button type="button" onClick={onHistory}><ClockCounterClockwise size={18} aria-hidden="true"/>سجل المباريات</button><button type="button" onClick={onFavorites}><Star size={18} aria-hidden="true"/>المفضلة</button></div><div><button type="button" onClick={onScenarios}>تدريب من موقف</button><button type="button" onClick={onImport}>استورد مباراة</button></div></div>
 </div>;
}
