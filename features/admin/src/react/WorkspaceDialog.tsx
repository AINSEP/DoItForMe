import type { AdminUi } from './ports.ts';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import './workspace.css';

export function WorkspaceDialog({ ui, title, busy, onClose, children }: {
  title: string; busy?: boolean; onClose: () => void; children: ReactNode;
} & { ui: AdminUi }) {
  const { DialogX } = ui;
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // showModal focuses the first control, the close button, unless another one claims the focus.
    dialog?.querySelector<HTMLElement>('[data-jini-autofocus]')?.focus();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} className="difm-card difm-workspace-dialog" aria-labelledby={id}
    onKeyDown={(event) => { if (event.key === 'Escape') event.stopPropagation(); }}
    onCancel={(event) => {
      event.preventDefault();
      if (!busy) onClose();
    }}>
    <header className="difm-workspace-dialog-head">
      <h2 id={id}>{title}</h2>
      <DialogX onClose={onClose} disabled={busy} />
    </header>
    {children}
  </dialog>;
}
