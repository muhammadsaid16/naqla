declare global { interface Window { NaqlahNative?: { postMessage(message: string): void }; } }
export function isAndroidApp(): boolean { return location.origin === 'https://appassets.androidplatform.net'; }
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
