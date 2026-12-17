import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { ArrowsClockwise, CaretLeft, CaretRight } from '@phosphor-icons/react';
import { BrilliantMoment } from './BrilliantMoment';
import { brilliantEvidence } from '../lib/analysis';
import type { Review } from '../lib/types';
import {useBoardFit} from './useBoardFit';

const names: Record<PieceSymbol, string> = { p: 'بيدق', n: 'حصان', b: 'فيل', r: 'رخ', q: 'وزير', k: 'ملك' };
type Props = {
  onSquare?: (square: Square) => void;
  showCoordinates?: boolean;
  hidePieces?: boolean;
  reserve?: number;
  fen: string;
  disabled?: boolean;
  orientation: Color;
  onMove: (move: string) => void;
  lastMove?: string;
  hint?: string;
  brilliantReview?: Review | null;
  celebrateBrilliant?: boolean;
  onFlip?: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  canPrevious?: boolean;
  canNext?: boolean;
  children?: React.ReactNode;
};

export function Board({ onSquare, showCoordinates=true, hidePieces=false, reserve=112, fen, disabled, orientation, onMove, lastMove, hint, brilliantReview, celebrateBrilliant = false, onFlip, onPrevious, onNext, canPrevious, canNext, children }: Props) {
  const shell=useBoardFit(reserve);
  const game = new Chess(fen);
  const [selected, setSelected] = useState<Square | null>(null);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [focusIndex, setFocusIndex] = useState(56);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const files = orientation === 'w' ? 'abcdefgh' : 'hgfedcba';
  const ranks = orientation === 'w' ? '87654321' : '12345678';
  const squares = [...ranks].flatMap(rank => [...files].map(file => (file + rank) as Square));
  const moves = selected ? game.moves({ square: selected, verbose: true }) : [];
  const destinations = new Set(moves.map(m => m.to));
  const checkedKing = game.isCheck() ? game.board().flat().find(p => p?.color === game.turn() && p.type === 'k')?.square : null;
  const brilliant = brilliantReview ? brilliantEvidence(brilliantReview) : null;

  useEffect(() => { setSelected(null); setPromotion(null); }, [fen, orientation]);
  useEffect(() => { if (promotion) buttons.current.find(b => b?.dataset.square === promotion.to)?.blur(); }, [promotion]);

  function choose(square: Square) {
    if (disabled || promotion) return;
    if (onSquare) { onSquare(square); return; }
    if (selected && destinations.has(square)) {
      const move = moves.find(m => m.to === square)!;
      if (move.promotion) setPromotion({ from: selected, to: square });
      else { onMove(selected + square); setSelected(null); }
    } else if (game.get(square)?.color === game.turn()) setSelected(selected === square ? null : square);
    else setSelected(null);
  }
  function handleKey(event: KeyboardEvent, index: number) {
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[event.key];
    if (offset !== undefined) {
      event.preventDefault();
      const next = Math.max(0, Math.min(63, index + offset));
      setFocusIndex(next); buttons.current[next]?.focus();
    }
    if (event.key === 'Escape') setSelected(null);
  }

  return <div className="board-shell" ref={shell}>
    <div className="board" data-fen={fen} dir="ltr" role="group" aria-label="رقعة الشطرنج. استخدم الأسهم للتنقل واضغط مسافة أو إدخال لاختيار القطعة والمربع.">
      {squares.map((square, index) => {
        const piece = game.get(square);
        const isDark = ((square.charCodeAt(0) - 97) + Number(square[1])) % 2 === 1;
        const recent = lastMove?.slice(0, 2) === square || lastMove?.slice(2, 4) === square;
        const hinted = hint?.slice(0, 2) === square;
        return <button
          key={square} ref={node => { buttons.current[index] = node; }} type="button"
          data-square={square} tabIndex={index === focusIndex ? 0 : -1}
          className={`square ${isDark ? 'dark' : 'light'} ${recent ? 'recent' : ''} ${selected === square ? 'selected' : ''} ${hinted ? 'hinted' : ''} ${checkedKing === square ? 'checked' : ''}`}
          aria-label={`${square}${piece && !hidePieces ? ` ${piece.color === 'w' ? 'أبيض' : 'أسود'} ${names[piece.type]}` : ' فارغ'}${destinations.has(square) ? ' نقلة متاحة' : ''}`}
          aria-pressed={selected === square} aria-disabled={disabled || undefined}
          onClick={() => { setFocusIndex(index); choose(square); }} onKeyDown={event => handleKey(event, index)}
          onDragStart={event => { if (disabled || onSquare || piece?.color !== game.turn()) { event.preventDefault(); return; } event.dataTransfer.setData('text/plain', square); setSelected(square); }}
          onDragOver={event => { if (!disabled) event.preventDefault(); }}
          onDrop={event => {
            event.preventDefault();
            const from = event.dataTransfer.getData('text/plain') as Square;
            if (disabled || onSquare || !/^[a-h][1-8]$/.test(from)) return;
            const legal = game.moves({ square: from, verbose: true }).find(m => m.to === square);
            if (!legal) return;
            if (legal.promotion) setPromotion({ from, to: square });
            else { onMove(from + square); setSelected(null); }
          }}
        >
          {piece && !hidePieces && <img draggable={!onSquare && !disabled && piece.color === game.turn()} src={`/pieces/${piece.color}${piece.type.toUpperCase()}.svg`} alt="" className="piece" />}
          {brilliant && brilliantReview && brilliant.square === square && <BrilliantMoment key={brilliantReview.id} review={brilliantReview} celebrate={celebrateBrilliant} showMark={piece?.color === brilliantReview.color} />}
          {destinations.has(square) && <span className={piece ? 'capture-ring' : 'move-dot'} />}
          {showCoordinates && index % 8 === 0 && <span className="coordinate rank">{square[1]}</span>}
          {showCoordinates && index >= 56 && <span className="coordinate file">{square[0]}</span>}
        </button>;
      })}
      {promotion && <div className="promotion-picker" role="dialog" aria-modal="true" aria-label="اختار قطعة الترقية" onKeyDown={event => {
        if (event.key === 'Escape') setPromotion(null);
        if (event.key === 'Tab') {
          const controls = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
          const i = controls.indexOf(document.activeElement as HTMLButtonElement);
          event.preventDefault(); controls[(i + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
        }
      }}>
        <span>ترقّي البيدق لإيه؟</span>
        <div>{(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((type, index) => <button type="button" autoFocus={index === 0} key={type} aria-label={`ترقية إلى ${names[type]}`} onClick={() => { onMove(promotion.from + promotion.to + type); setPromotion(null); }}><img src={`/pieces/${game.turn()}${type.toUpperCase()}.svg`} alt={names[type]} /></button>)}</div>
        <button className="text-button" type="button" onClick={() => setPromotion(null)}>إلغاء</button>
      </div>}
    </div>
    <div className="board-toolbar" dir="rtl">
      <span className="caption-2"><span className="board-instruction">{children ?? 'اختار القطعة وبعدين مربع الوصول'}</span>{brilliant && brilliantReview && <BrilliantMoment key={brilliantReview.id} review={brilliantReview} celebrate={celebrateBrilliant} caption />}</span>
      <div className="toolbar-actions">
        {onPrevious && <button type="button" className="icon-button" aria-label="النقلة السابقة" onClick={onPrevious} disabled={!canPrevious}><CaretRight size={20} /></button>}
        {onNext && <button type="button" className="icon-button" aria-label="النقلة التالية" onClick={onNext} disabled={!canNext}><CaretLeft size={20} /></button>}
        {onFlip && <button type="button" className="icon-button" aria-label="اقلب الرقعة" title="اقلب الرقعة" onClick={onFlip}><ArrowsClockwise size={20} /></button>}
      </div>
    </div>
  </div>;
}
