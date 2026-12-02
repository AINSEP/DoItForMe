import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useT } from '@jini-ai/ui';
import './workspace.css';

export function WorkspaceDialog({ title, busy, close, children }: {
  title: string; busy?: boolean; close: () => void; children: ReactNode;
}) {
  const t = useT();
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
      <button type="button" className="difm-button" disabled={busy} onClick={close}>{t('Close')}</button>
    </header>
    {children}
  </dialog>;
}
