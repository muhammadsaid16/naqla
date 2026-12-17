import {lazy,Suspense,useEffect,useState} from 'react';
import {Practice} from './Practice';
import {SectionNav} from './SectionNav';
import type {Progress,Puzzle} from '../lib/types';
import type {RushRun,VisionRun,RushAttempt} from '../lib/training-types';
const PuzzleLevels=lazy(()=>import('./PuzzleLevels').then(m=>({default:m.PuzzleLevels})));
const Rush=lazy(()=>import('./Rush').then(m=>({default:m.Rush})));
const Vision=lazy(()=>import('./Vision').then(m=>({default:m.Vision})));
const PuzzleBattle=lazy(()=>import('./PuzzleBattle').then(m=>({default:m.PuzzleBattle})));
type View='levels'|'review'|'rush'|'vision'|'battle';
function getView():View{const part=location.hash.split('/')[1];return part==='levels'||part==='rush'||part==='vision'||part==='battle'?part:'review';}
export function PracticeHub({progress,onAttempt,ready,initialId,onRush,onVision,onToken,onCoach,onLevelCoach}:{progress:Progress;onAttempt:(p:Puzzle,correct:boolean,assisted:boolean)=>void;ready:boolean;initialId?:string;onRush:(run:RushRun)=>void;onVision:(run:VisionRun)=>void;onToken:(token:string)=>void;onCoach:(attempt:RushAttempt)=>void;onLevelCoach:(p:Puzzle)=>void}){
 const [view,setView]=useState<View>(getView),[showModes,setShowModes]=useState(false);
 useEffect(()=>{const changed=()=>{setView(getView());setShowModes(false);};window.addEventListener('hashchange',changed);return()=>window.removeEventListener('hashchange',changed);},[]);
 function choose(next:View){setShowModes(false);setView(next);location.hash=next==='review'?'practice':'practice/'+next;window.scrollTo({top:0,behavior:'instant'});}
 return <div className="practice-hub"><div className="training-navigation" data-expanded={showModes}><button type="button" className="text-button training-modes-toggle" aria-expanded={showModes} onClick={()=>setShowModes(value=>!value)}>أوضاع التمارين</button><SectionNav label="أوضاع التمارين" value={view} onChange={choose} items={[{id:'levels',label:'مستويات الألغاز'},{id:'review',label:'مراجعاتك'},{id:'rush',label:'سباق الألغاز'},{id:'vision',label:'رؤية الرقعة'},{id:'battle',label:'نافس صديقك'}]}/></div><Suspense fallback={<p role="status" className="body-3 muted">بنجهّز التدريب…</p>}>
 {view==='levels'&&<PuzzleLevels progress={progress} onAttempt={onAttempt} onCoach={onLevelCoach}/>}
 {view==='review'&&<Practice progress={progress} onAttempt={onAttempt} ready={ready} initialId={initialId}/>}
 {view==='rush'&&<Rush runs={progress.rushRuns} onSave={onRush} onCoach={onCoach}/>}
 {view==='vision'&&<Vision runs={progress.visionRuns} onSave={onVision}/>}
 {view==='battle'&&<PuzzleBattle token={progress.onlineToken} onToken={onToken} onSave={onRush} onCoach={onCoach}/>}
 </Suspense></div>;
}
