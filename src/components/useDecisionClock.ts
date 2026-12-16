import { useEffect, useRef, useState } from 'react';
import { spendTime, type DecisionClock } from '../lib/decision-clock';

export function useDecisionClock(initial: DecisionClock, active: boolean) {
  const current = useRef(initial), started = useRef<number | null>(null);
  const [clock, setClock] = useState(initial);
  const [visible, setVisible] = useState(!document.hidden);
  function snapshot() { return started.current === null ? current.current : spendTime(current.current, performance.now() - started.current); }
  function settle() { current.current = snapshot(); started.current = null; setClock(current.current); return current.current; }
  function reset(limitMs: number) { started.current = null; current.current = { limitMs, remainingMs: limitMs }; setClock(current.current); }
  useEffect(() => { const change = () => { if (document.hidden) settle(); setVisible(!document.hidden); }; document.addEventListener('visibilitychange', change); return () => document.removeEventListener('visibilitychange', change); }, []);
  useEffect(() => {
    if (!active || !visible || !current.current.limitMs || !current.current.remainingMs) { settle(); return; }
    started.current = performance.now();
    const timer = window.setInterval(() => {
      const next = snapshot();
      setClock(old => Math.ceil(old.remainingMs / 1000) === Math.ceil(next.remainingMs / 1000) ? old : next);
      if (next.remainingMs === 0) { current.current = next; started.current = null; window.clearInterval(timer); }
    }, 100);
    return () => { window.clearInterval(timer); settle(); };
  }, [active, visible, clock.limitMs]);
  return { clock, snapshot, reset, paused: !active || !visible };
}
