import type { AdminUi } from './ports.ts';
import { type ReactNode } from 'react';
import './workspace.css';

export function WorkspaceDialog({ ui, title, busy, onClose, children }: {
  title: string; busy?: boolean; onClose: () => void; children: ReactNode;
} & { ui: AdminUi }) {
  const { DialogX, useNativeDialog } = ui;
  const dialog = useNativeDialog({ open: true, title, pending: busy, onClose, agentHandle: false }, {
    // showModal focuses the first control, the close button, unless another one claims the focus.
    initialFocus: () => {
      const ref = dialog.props.ref;
      if (ref && typeof ref !== 'function') ref.current?.querySelector<HTMLElement>('[data-jini-autofocus]')?.focus();
    },
  });
  return <dialog ref={dialog.props.ref} className="difm-card difm-workspace-dialog" aria-labelledby={dialog.titleId}
    onKeyDown={(event) => { if (event.key === 'Escape') event.stopPropagation(); }}
    onCancel={dialog.props.onCancel}>
    <header className="difm-workspace-dialog-head">
      <h2 id={dialog.titleId}>{title}</h2>
      <DialogX onClose={onClose} disabled={busy} />
    </header>
    {children}
  </dialog>;
}
