import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from './Board';
import { Modal } from './Modal';
import { engine } from '../lib/engine';
import { detectMotif, displayScore, lineToSan, playUci, sanFor } from '../lib/analysis';
import type { EngineLine } from '../lib/types';

export function CoachExplorer({ fen, best, actual, onClose }: { fen: string; best: EngineLine; actual: EngineLine; onClose: () => void }) {
  const [position, setPosition] = useState(fen);
  const [line, setLine] = useState(best);
  const [lineRoot, setLineRoot] = useState(fen);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [label, setLabel] = useState('ليه النقلة دي أقوى؟');
  const controller = useRef<AbortController | null>(null);
  const running = useRef(false);
  useEffect(() => () => controller.current?.abort(), []);
  function show(next: EngineLine, title: string) {
    controller.current?.abort(); running.current = false;
    setBusy(false); setChoosing(false); setError(''); setPosition(fen); setLineRoot(fen); setLine(next); setLabel(title);
  }
  async function alternative(move: string) {
    if (running.current) return;
    const root = position;
    const game = new Chess(root); playUci(game, move);
    controller.current?.abort(); const ctrl = new AbortController(); controller.current = ctrl;
    running.current = true; setBusy(true); setError('');
    try {
      const result = await engine.search(root, { nodes: 160000, move, signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      setLineRoot(root); setPosition(root); setLine(result); setChoosing(false);
      setLabel(`لو لعبت ${sanFor(root, move)}`);
    } catch (e) { if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'تعذّر حساب البديل. جرّب تاني.'); }
    finally { if (!ctrl.signal.aborted) { setBusy(false); running.current = false; } }
  }
  return <Modal title="اسأل مدرّبك على الرقعة" onClose={onClose}>
    <div className="coach-explorer">
      <div className="game-actions"><button type="button" className="button secondary" onClick={() => show(actual, 'إيه اللي حصل بعد نقلتي؟')}>ليه نقلتي؟</button><button type="button" className="button secondary" onClick={() => show(best, 'ليه النقلة دي أقوى؟')}>ليه البديل أقوى؟</button><button type="button" className="button secondary" disabled={busy || new Chess(position).isGameOver()} onClick={() => { setChoosing(true); setError(''); }}>ولو لعبنا نقلة تانية؟</button></div>
      <h3 className="title-2">{label}</h3>
      <Board fen={position} orientation={new Chess(fen).turn()} onMove={move => void alternative(move)} disabled={!choosing || busy}>{busy ? 'بنحسب البديل محليًا…' : choosing ? 'العب أي نقلة قانونية من الموقف المعروض.' : 'استعرض الخط، وبعدها جرّب بديلًا من أي موقف فيه.'}</Board>
      {busy && <p role="status" className="body-6 muted">Stockfish بيحسب ردود الطرفين…</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      {!choosing && !busy && <><p className="body-3 muted">{detectMotif(lineRoot, line.pv).explanation}</p><p className="body-6 muted">تقييم هذا الخط من منظور الأبيض: <bdi>{displayScore(line.score, new Chess(lineRoot).turn())}</bdi>. ده استمرار محسوب ضمن حدود البحث، مش إثبات لكل الردود.</p><div className="variation" dir="ltr">{lineToSan(lineRoot, line.pv, 8).map((san, i) => <button type="button" key={i} aria-label={`جرّب استمرار ${san}`} onClick={() => { const game = new Chess(lineRoot); for (const move of line.pv.slice(0, i + 1)) playUci(game, move); setPosition(game.fen()); }}>{san}</button>)}</div></>}
    </div>
  </Modal>;
}
