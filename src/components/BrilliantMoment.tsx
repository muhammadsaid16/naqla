import { useEffect, useState } from 'react';
import { brilliantEvidence } from '../lib/analysis';
import type { Review } from '../lib/types';

export function BrilliantMoment({ review, celebrate, caption = false, showMark = true }: { review: Review; celebrate: boolean; caption?: boolean; showMark?: boolean }) {
  const evidence = brilliantEvidence(review);
  const [active, setActive] = useState(celebrate);
  useEffect(() => {
    if (!celebrate) { setActive(false); return; }
    setActive(true);
    const timer = window.setTimeout(() => setActive(false), 1600);
    return () => window.clearTimeout(timer);
  }, [celebrate]);
  if (!evidence || (celebrate && !active)) return null;
  if (caption) return <span className={`brilliant-caption ${active ? 'celebrating' : ''}`} aria-hidden="true"><b dir="ltr">!!</b><span>نقلة عبقرية</span><bdi>{review.san}</bdi></span>;
  return <span className={`brilliant-moment ${active ? 'celebrating' : ''}`} aria-hidden="true">
    <span className="brilliant-halo" />
    {showMark && <span className="brilliant-mark" dir="ltr">!!</span>}
  </span>;
}
