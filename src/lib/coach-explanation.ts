import {detectMotif} from './analysis';
import {verifiedReview} from './coach-verification';
import {reviewStrategy} from './strategic-coach';
import {compareReview} from './move-comparison';
import type {Review} from './types';

export const unverifiedExplanation='بيانات التحليل الحالية مش كافية لشرح موثوق. نحتاج خطوطًا قانونية كافية وتقييمًا متسقًا؛ فرق الرقم وحده مش دليل على كسب مادة أو أمان خطة.';
/** Never render a saved motif's prose as a verified engine explanation. */
export function coachExplanation(review:Review){
  if(!verifiedReview(review))return {verified:false,title:'التفسير محتاج تحقق',text:unverifiedExplanation};
  const strategy=reviewStrategy(review),comparison=compareReview(review),motif=detectMotif(review.fen,review.best.pv);
  return {verified:true,title:strategy?.title??motif.title,text:strategy?[strategy.text,comparison?.text].filter(Boolean).join(' '):comparison?.text??motif.explanation};
}
