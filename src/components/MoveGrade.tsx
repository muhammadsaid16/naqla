import {BookOpen} from '@phosphor-icons/react';
import {reviewBookMove} from '../lib/opening-book';
import {brilliantEvidence} from '../lib/analysis';
import {trickyEvidence} from '../lib/tricky-move';
import {gradeNames,type Review} from '../lib/types';

const grades={
 book:{label:'Book',symbol:'',arabic:'نقلة افتتاحية معروفة'},
 brilliant:{label:'Brilliant',symbol:'!!',arabic:'نقلة عبقرية'},
 tricky:{label:'Tricky',symbol:'!?',arabic:'نقلة ماكرة'},
 best:{label:'Best',symbol:'★',arabic:gradeNames.best},
 good:{label:'Good',symbol:'✓',arabic:gradeNames.good},
 inaccuracy:{label:'Inaccuracy',symbol:'?!',arabic:gradeNames.inaccuracy},
 mistake:{label:'Mistake',symbol:'?',arabic:gradeNames.mistake},
 blunder:{label:'Blunder',symbol:'??',arabic:gradeNames.blunder},
};

/** Move classification for review and Coach mode; Brilliant still requires verified sacrifice evidence. */
export function MoveGrade({review,compact=false,onBoard=false}:{review:Review;compact?:boolean;onBoard?:boolean}){
 const kind=brilliantEvidence(review)?'brilliant':reviewBookMove(review)?'book':trickyEvidence(review)?'tricky':review.grade,grade=grades[kind],provisional=kind!=='book'&&!review.stable;
 const label=`${grade.label} · ${grade.arabic}${kind==='tricky'?` · تقييم المحرك: ${gradeNames[review.grade]}`:''}${provisional?' · تقييم أولي':''}`;
 return <span className={`${onBoard?'board-move-grade':compact?'move-mark':'grade-badge'} ${kind}`} data-grade={kind} role="img" aria-label={label} title={label}>
  <bdi dir="ltr" aria-hidden="true">{kind==='book'?<BookOpen size="1em" weight="fill" aria-hidden="true"/>:grade.symbol}</bdi>{!compact&&!onBoard&&<bdi dir="ltr" aria-hidden="true">{grade.label}</bdi>}{!compact&&!onBoard&&provisional&&<span aria-hidden="true">أولي</span>}
 </span>;
}
