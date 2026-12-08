import { useEffect, useRef, type ReactNode } from 'react';
import { DialogX } from './WorkspaceDialog.tsx';

export function DesignModal({ title, onClose, children, className = '' }: {
  title: string; onClose: () => void; children: ReactNode; className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.showModal();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={dialog} aria-label={title} className={`difm-design-modal ${className}`} onClose={onClose}
    onKeyDown={(event) => { if (event.key === 'Escape') event.stopPropagation(); }}>
    <DialogX onClose={onClose} />
    {children}
  </dialog>;
}
