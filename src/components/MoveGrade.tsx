import {brilliantEvidence} from '../lib/analysis';
import {gradeNames,type Review} from '../lib/types';

const grades={
 brilliant:{label:'Brilliant',symbol:'!!',arabic:'نقلة عبقرية'},
 best:{label:'Best',symbol:'★',arabic:gradeNames.best},
 good:{label:'Good',symbol:'✓',arabic:gradeNames.good},
 inaccuracy:{label:'Inaccuracy',symbol:'?!',arabic:gradeNames.inaccuracy},
 mistake:{label:'Mistake',symbol:'?',arabic:gradeNames.mistake},
 blunder:{label:'Blunder',symbol:'??',arabic:gradeNames.blunder},
};

/** Move classification for review and Coach mode; Brilliant still requires verified sacrifice evidence. */
export function MoveGrade({review,compact=false,onBoard=false}:{review:Review;compact?:boolean;onBoard?:boolean}){
 const kind=brilliantEvidence(review)?'brilliant':review.grade,grade=grades[kind];
 const label=`${grade.label} · ${grade.arabic}${review.stable?'':' · تقييم أولي'}`;
 return <span className={`${onBoard?'board-move-grade':compact?'move-mark':'grade-badge'} ${kind}`} data-grade={kind} role="img" aria-label={label} title={label}>
  <bdi dir="ltr" aria-hidden="true">{grade.symbol}</bdi>{!compact&&!onBoard&&<bdi dir="ltr" aria-hidden="true">{grade.label}</bdi>}{!compact&&!onBoard&&!review.stable&&<span aria-hidden="true">أولي</span>}
 </span>;
}
