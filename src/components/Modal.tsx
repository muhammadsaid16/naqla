import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from '@phosphor-icons/react';

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const titleId=useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => { dialog.current?.close(); previous?.focus({preventScroll:true}); };
  }, []);
  return <dialog ref={dialog} className="modal" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === dialog.current) onClose(); }} aria-labelledby={titleId}>
    <div className="modal-header"><h2 id={titleId} className="heading-5">{title}</h2><button type="button" className="icon-button" onClick={onClose} aria-label="إغلاق"><X size={20} /></button></div>
    {children}
  </dialog>;
}
