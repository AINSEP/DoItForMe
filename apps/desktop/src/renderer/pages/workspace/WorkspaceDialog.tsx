import { useEffect, useId, useRef, type ReactNode } from 'react';
import { DialogX } from '../../components/WorkspaceDialog.tsx';
import './workspace.css';

export function WorkspaceDialog({ title, busy, close, children }: {
  title: string; busy?: boolean; close: () => void; children: ReactNode;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} className="difm-card difm-workspace-dialog" aria-labelledby={id}
    onKeyDown={(event) => { if (event.key === 'Escape') event.stopPropagation(); }}
    onCancel={(event) => {
      event.preventDefault();
      if (!busy) close();
    }}>
    <header className="difm-workspace-dialog-head">
      <h2 id={id}>{title}</h2>
      <DialogX onClose={close} disabled={busy} />
    </header>
    {children}
  </dialog>;
}
