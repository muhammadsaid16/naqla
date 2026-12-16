import { saveText, isAndroidApp, checkpointProgress } from './platform';
import { freshProgress, STORAGE_KEY } from './progress';
import { readBackup } from './backup';
import type { Progress } from './types';

export type StorageIssue = 'corrupt' | 'unavailable' | 'conflict' | null;
export type StorageSnapshot = { progress: Progress; raw: string | null; issue: StorageIssue };
function nativeRevision(raw: string | null): number {
  try { const value = raw === null ? 0 : JSON.parse(raw)?._nativeRevision; return Number.isSafeInteger(value) && value > 0 ? value : 0; }
  catch { return 0; }
}
export function readProgressStorage(): StorageSnapshot {
  let raw: string | null;
  try { raw = localStorage.getItem(STORAGE_KEY); }
  catch { return { progress: freshProgress(), raw: null, issue: 'unavailable' }; }
  let candidate: StorageSnapshot | null = null;
  if (isAndroidApp() && typeof window.NaqlahProgressCheckpoint === 'string') {
    const checkpoint = window.NaqlahProgressCheckpoint;
    try {
      const restored = readBackup(checkpoint);
      if (nativeRevision(checkpoint) > 0) candidate = { progress: restored, raw: checkpoint, issue: null };
    } catch { /* An invalid native snapshot cannot replace browser storage. */ }
  }
  if (isAndroidApp()) window.NaqlahProgressRevision = Math.max(window.NaqlahProgressRevision ?? 0, nativeRevision(raw), nativeRevision(candidate?.raw ?? null));
  // An explicit reset/import can finish after a crash only if the old raw text still matches.
  const authorizedReplacement = candidate !== null && Object.hasOwn(window, 'NaqlahProgressReplacement') && window.NaqlahProgressReplacement === raw;
  let progress: Progress;
  try { progress = raw === null ? freshProgress() : readBackup(raw); }
  catch { if (!authorizedReplacement) return { progress: freshProgress(), raw, issue: 'corrupt' }; progress = candidate!.progress; }
  if (candidate && (authorizedReplacement || raw === null || nativeRevision(candidate.raw) > nativeRevision(raw))) {
    try { localStorage.setItem(STORAGE_KEY, candidate.raw!); }
    catch { return { progress: candidate.progress, raw, issue: 'unavailable' }; }
    return candidate;
  }
  return { progress, raw, issue: null };
}
// Compare before writing so another tab's newer progress is never silently replaced.
export function persistProgress(progress: Progress, expected: string | null, replace = false): { raw: string | null; issue: StorageIssue } {
  try {
    if (localStorage.getItem(STORAGE_KEY) !== expected) return { raw: expected, issue: 'conflict' };
    const previousRevision = isAndroidApp() ? Math.max(nativeRevision(expected), window.NaqlahProgressRevision ?? 0) : 0;
    const revision = Number.isSafeInteger(previousRevision) && previousRevision > 0 && previousRevision < Number.MAX_SAFE_INTEGER ? previousRevision + 1 : 1;
    const raw = JSON.stringify(isAndroidApp() ? { ...progress, _nativeRevision: revision } : progress);
    localStorage.setItem(STORAGE_KEY, raw);
    if (isAndroidApp()) window.NaqlahProgressRevision = revision;
    checkpointProgress(raw, replace ? expected : undefined);
    return { raw, issue: null };
  } catch { return { raw: expected, issue: 'unavailable' }; }
}
export function downloadJson(value: unknown, filename: string) {
  downloadText(JSON.stringify(value, null, 2), filename);
}
export function downloadText(raw: string, filename: string) {
  saveText(raw, filename);
}
