import { Chess } from 'chess.js';
import { brilliantEvidence, sanFor } from './analysis';
import { highlightFrames } from './highlights';
import type { Review } from './types';

const WIDTH = 960, HEIGHT = 1160, CELL = 104, LEFT = 64, TOP = 160;
function cancelled(signal?: AbortSignal) { if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); }
async function renderer(review: Review, signal?: AbortSignal) {
  const theme = getComputedStyle(document.documentElement);
  const palette = Object.fromEntries(['light', 'dark', 'last-light', 'last-dark'].map(key => [key, theme.getPropertyValue(`--board-${key}`).trim()]));
  const frames = highlightFrames(review);
  const canvas = document.createElement('canvas'); canvas.width = WIDTH; canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('المتصفح مش قادر يجهّز الصورة.');
  const pieces = new Map<string, HTMLImageElement>();
  const codes = new Set(frames.flatMap(fen => new Chess(fen).board().flat().filter(p => p !== null).map(p => p.color + p.type.toUpperCase())));
  await Promise.all([...codes].map(async code => {
    const img = new Image(); img.src = `/pieces/${code}.svg`; await img.decode(); pieces.set(code, img);
  }));
  await document.fonts.load('600 32px "Noto Sans Arabic Variable"'); cancelled(signal);
  const brilliant = !!brilliantEvidence(review);
  const files = review.color === 'w' ? 'abcdefgh' : 'hgfedcba';
  const ranks = review.color === 'w' ? '87654321' : '12345678';
  function draw(ms: number) {
    const frame = ms < 650 ? 0 : ms < 2450 ? 1 : ms < 3300 ? Math.min(2, frames.length - 1) : frames.length - 1;
    const game = new Chess(frames[frame]);
    ctx!.fillStyle = '#181818'; ctx!.fillRect(0, 0, WIDTH, HEIGHT);
    ctx!.direction = 'rtl'; ctx!.textAlign = 'right'; ctx!.fillStyle = '#c2e88b'; ctx!.font = '600 40px "Noto Sans Arabic Variable"'; ctx!.fillText('نقلة', 896, 74);
    ctx!.fillStyle = '#f3f3ed'; ctx!.font = '600 28px "Noto Sans Arabic Variable"'; ctx!.fillText(brilliant ? 'نقلة عبقرية' : 'نقلة ممتازة', 896, 125);
    ctx!.direction = 'ltr'; ctx!.textAlign = 'left'; ctx!.fillStyle = brilliant ? '#62e0d2' : '#c2e88b'; ctx!.font = '600 40px "Noto Sans Arabic Variable"'; ctx!.fillText((brilliant ? '!!  ' : '') + sanFor(review.fen, review.played), 64, 100);
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
      const square = files[col] + ranks[row]; const x = LEFT + col * CELL, y = TOP + row * CELL;
      const shade = (square.charCodeAt(0) - 97 + Number(square[1])) % 2 ? 'dark' : 'light';
      ctx!.fillStyle = palette[shade]; ctx!.fillRect(x, y, CELL, CELL);
      if (frame === 1 && (square === review.played.slice(0, 2) || square === review.played.slice(2, 4))) { ctx!.fillStyle = palette[`last-${shade}`]; ctx!.fillRect(x, y, CELL, CELL); }
      const piece = game.get(square as import('chess.js').Square);
      if (piece) ctx!.drawImage(pieces.get(piece.color + piece.type.toUpperCase())!, x, y, CELL, CELL);
      if (brilliant && frame === 1 && square === review.played.slice(2, 4)) {
        const progress = Math.min(1, Math.max(0, (ms - 650) / 1000));
        ctx!.save(); ctx!.globalAlpha = 1 - progress; ctx!.strokeStyle = '#62e0d2'; ctx!.lineWidth = 4;
        ctx!.beginPath(); ctx!.arc(x + CELL / 2, y + CELL / 2, CELL * (.3 + .24 * progress), 0, Math.PI * 2); ctx!.stroke(); ctx!.restore();
        ctx!.fillStyle = '#62e0d2'; ctx!.beginPath(); ctx!.arc(x + CELL - 20, y + 20, 18, 0, Math.PI * 2); ctx!.fill();
        ctx!.fillStyle = '#102f32'; ctx!.textAlign = 'center'; ctx!.font = '700 24px sans-serif'; ctx!.fillText('!!', x + CELL - 20, y + 28);
      }
    }
    ctx!.font = '400 20px "Noto Sans Arabic Variable"'; ctx!.textAlign = 'center'; ctx!.fillStyle = '#aaa9a3';
    for (let i = 0; i < 8; i++) { ctx!.fillText(files[i], LEFT + (i + .5) * CELL, TOP + 8 * CELL + 30); ctx!.fillText(ranks[i], 38, TOP + (i + .5) * CELL + 8); }
    ctx!.direction = 'rtl'; ctx!.textAlign = 'right'; ctx!.fillStyle = '#f3f3ed'; ctx!.font = '400 26px "Noto Sans Arabic Variable"';
    ctx!.fillText(frame === 0 ? 'الموقف قبل النقلة' : frame === 1 ? 'اختيار اللاعب' : 'استمرار من الخط المحسوب', 896, 1070);
    ctx!.fillStyle = '#aaa9a3'; ctx!.font = '400 20px "Noto Sans Arabic Variable"'; ctx!.fillText('تحليل Stockfish محدود بالبحث · تدريب داخل نقلة', 896, 1120);
  }
  return { canvas, draw };
}
export async function moveImage(review: Review, signal?: AbortSignal): Promise<Blob> {
  const { canvas, draw } = await renderer(review, signal); draw(1000);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('تعذّر إنشاء الصورة.')), 'image/png'));
}
export function moveVideoType(): string | null {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
  return ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type)) ?? null;
}
export async function moveVideo(review: Review, signal?: AbortSignal, onProgress?: (value: number) => void): Promise<Blob> {
  const mimeType = moveVideoType(); if (!mimeType) throw new Error('الفيديو مش مدعوم في المتصفح ده. تقدر تشارك صورة.');
  const { canvas, draw } = await renderer(review, signal); draw(0);
  const stream = canvas.captureStream(30);
  const chunks: Blob[] = [];
  let recorder: MediaRecorder;
  try { recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2500000 }); }
  catch (error) { stream.getTracks().forEach(track => track.stop()); throw error; }
  let frame = 0;
  try {
    return await new Promise<Blob>((resolve, reject) => {
      let failure: unknown;
      const abort = () => { failure = new DOMException('Cancelled', 'AbortError'); if (recorder.state !== 'inactive') recorder.stop(); };
      const hidden = () => { if (document.hidden) { failure = new Error('خلّي الصفحة مفتوحة أثناء تجهيز الفيديو وجرب تاني.'); if (recorder.state !== 'inactive') recorder.stop(); } };
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => { failure = new Error('تعذّر تسجيل الفيديو. جرّب الصورة.'); if (recorder.state !== 'inactive') recorder.stop(); };
      recorder.onstop = () => {
        signal?.removeEventListener('abort', abort); document.removeEventListener('visibilitychange', hidden); cancelAnimationFrame(frame);
        const blob = new Blob(chunks, { type: recorder.mimeType.split(';')[0] });
        failure ? reject(failure) : blob.size ? resolve(blob) : reject(new Error('الفيديو طلع فارغ. جرّب تاني.'));
      };
      cancelled(signal); recorder.start(200); signal?.addEventListener('abort', abort, { once: true }); document.addEventListener('visibilitychange', hidden);
      const start = performance.now();
      const tick = () => {
        const elapsed = performance.now() - start; draw(Math.min(elapsed, 4200)); onProgress?.(Math.min(100, Math.floor(elapsed / 42)));
        if (elapsed >= 4200) recorder.stop(); else frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
  } finally { cancelAnimationFrame(frame); if (recorder.state !== 'inactive') recorder.stop(); stream.getTracks().forEach(track => track.stop()); }
}
