import { freshProgress, STORAGE_KEY } from './progress';
import { readBackup } from './backup';
import type { Progress } from './types';

export type StorageIssue = 'corrupt' | 'unavailable' | 'conflict' | null;
export type StorageSnapshot = { progress: Progress; raw: string | null; issue: StorageIssue };
export function readProgressStorage(): StorageSnapshot {
  let raw: string | null;
  try { raw = localStorage.getItem(STORAGE_KEY); }
  catch { return { progress: freshProgress(), raw: null, issue: 'unavailable' }; }
  if (raw === null) return { progress: freshProgress(), raw, issue: null };
  try { return { progress: readBackup(raw), raw, issue: null }; }
  catch { return { progress: freshProgress(), raw, issue: 'corrupt' }; }
}
// Compare before writing so another tab's newer progress is never silently replaced.
export function persistProgress(progress: Progress, expected: string | null): { raw: string | null; issue: StorageIssue } {
  try {
    if (localStorage.getItem(STORAGE_KEY) !== expected) return { raw: expected, issue: 'conflict' };
    const raw = JSON.stringify(progress);
    localStorage.setItem(STORAGE_KEY, raw);
    return { raw, issue: null };
  } catch { return { raw: expected, issue: 'unavailable' }; }
}
export function downloadJson(value: unknown, filename: string) {
  downloadText(JSON.stringify(value, null, 2), filename);
}
export function downloadText(raw: string, filename: string) {
  const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
