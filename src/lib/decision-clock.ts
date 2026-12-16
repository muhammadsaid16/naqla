export type DecisionClock = { limitMs: number; remainingMs: number };
export const clockOptions = [0, 180000, 300000, 600000] as const;
export function validClock(value: unknown): value is DecisionClock {
  if (!value || typeof value !== 'object') return false;
  const clock = value as DecisionClock;
  return clockOptions.includes(clock.limitMs as typeof clockOptions[number]) && Number.isFinite(clock.remainingMs) && clock.remainingMs >= 0 && clock.remainingMs <= clock.limitMs;
}
export function spendTime(clock: DecisionClock, elapsed: number): DecisionClock {
  return { ...clock, remainingMs: Math.max(0, clock.remainingMs - Math.max(0, elapsed)) };
}
export function clockLabel(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
