import { useEffect, useId, useRef, type ReactNode } from 'react';
import './workspace-dialog.css';

export function WorkspaceDialog({ title, children, close, busy = false }: {
  title: string; children: ReactNode; close: () => void; busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog className="difm-workspace-dialog" ref={ref} aria-labelledby={titleId} onCancel={(event) => {
    event.preventDefault();
    if (!busy) close();
  }}>
    <header>
      <h2 id={titleId}>{title}</h2>
      <button type="button" className="difm-button" disabled={busy} onClick={close}>Close</button>
    </header>
    {children}
  </dialog>;
}
