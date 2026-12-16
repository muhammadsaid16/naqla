declare global { interface Window { NaqlahProgressCheckpoint?: string; NaqlahProgressReplacement?: string | null; NaqlahProgressRevision?: number; NaqlahNative?: { postMessage(message: string): void }; } }
export function isAndroidApp(): boolean { return typeof location !== 'undefined' && location.origin === 'https://appassets.androidplatform.net'; }
export function checkpointProgress(text: string, previous?: string | null) {
  if (isAndroidApp() && window.NaqlahNative) window.NaqlahNative.postMessage(JSON.stringify({ action: 'checkpointProgress', text, ...(previous !== undefined ? { previous } : {}) }));
}
export function checkpointGame(text: string) {
  if (isAndroidApp() && window.NaqlahNative) window.NaqlahNative.postMessage(JSON.stringify({ action: 'checkpointGame', text }));
}
export function saveText(text: string, filename: string, mime = 'application/json') {
  if (isAndroidApp()) {
    if (!window.NaqlahNative) { window.dispatchEvent(new CustomEvent('naqlah:notice',{detail:'حدّث Android System WebView لتصدير الملفات.'})); return; }
    window.NaqlahNative.postMessage(JSON.stringify({action:'saveText',filename,text}));
    return;
  }
  const url = URL.createObjectURL(new Blob([text], {type:mime}));
  const link = document.createElement('a'); link.href=url; link.download=filename; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export async function saveBlob(blob: Blob, filename: string) {
  if (blob.size > 8 * 1024 * 1024) throw new Error('الملف أكبر من حد المشاركة الحالي: ٨ ميجابايت.');
  if (isAndroidApp()) {
    if (!window.NaqlahNative) throw new Error('حدّث Android System WebView لحفظ الصور والفيديو.');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    window.NaqlahNative.postMessage(JSON.stringify({action:'saveBinary',filename,mime:blob.type.split(';')[0],base64:btoa(binary)}));
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
