import { useT } from '@jini-ai/ui';
import { ConfirmDialog, type ConfirmDialogProps } from '@jini-ai/ui-kit/react';
import { useNativeDialog } from '@jini-ai/ui-kit/react/native';
import { useId, type FormEventHandler, type ReactNode } from 'react';
import { IconButton } from './IconButton.tsx';
import './workspace-dialog.css';

type WorkspaceDialogProps = {
  title: string; size?: 'small' | 'medium' | 'large' | 'wide'; pending?: boolean;
  onClose: () => void; children: ReactNode; iconClose?: boolean; closeLabel?: string; alert?: boolean;
};

function IconCloseDialog({ title, className, closeLabel, pending, onClose, children, alert }: WorkspaceDialogProps & {
  className: string; closeLabel: string;
}) {
  const dialog = useNativeDialog({ open: true, title, className, pending, closeLabel, onClose, agentHandle: false });
  return <dialog {...dialog.props} role={alert ? 'alertdialog' : undefined}>
    <h2 className="jini-dialog-title" id={dialog.titleId}>{title}</h2>
    {children}
    <IconButton className="difm-icon-button difm-dialog-icon-close" data-jini-part="kit.dialog-close"
      label={closeLabel} icon="close-line" disabled={pending} onClick={onClose} />
  </dialog>;
}

/** Every workspace dialog has a titled header with an X, a scrolling body and a footer for the primary action. */
export function WorkspaceDialog({ size = 'medium', iconClose: _iconClose, closeLabel, ...props }: WorkspaceDialogProps) {
  const t = useT();
  const label = closeLabel ?? t('Close');
  return <IconCloseDialog {...props} closeLabel={label} className={`difm-dialog difm-dialog--${size} difm-dialog--icon-close`} />;
}

export function DialogForm({ children, actions, onSubmit }: {
  children: ReactNode; actions: ReactNode; onSubmit: FormEventHandler<HTMLFormElement>;
}) {
  return <form className="difm-dialog-layout" onSubmit={onSubmit}>
    <div className="difm-dialog-body">{children}</div>
    <footer className="difm-dialog-footer">{actions}</footer>
  </form>;
}

export function WorkspaceConfirmation({ body, cancelLabel, confirmLabel, ...props }: Pick<ConfirmDialogProps,
  'title' | 'body' | 'cancelLabel' | 'confirmLabel' | 'tone' | 'pending' | 'onCancel' | 'onConfirm'>) {
  const t = useT();
  const description = useId();
  const cancel = cancelLabel ?? t('Cancel');
  return <ConfirmDialog open className="difm-dialog difm-dialog--small" agentHandle={false}
    {...props} attrs={{ 'aria-describedby': description }} body={<div id={description}>{body}</div>}
    consequence={props.tone === 'danger' ? t('Cannot be undone.') : undefined}
    cancelLabel={cancel} confirmLabel={confirmLabel} actionAccessibleNames={{ cancel, confirm: confirmLabel }}
    errorLabel={t('The action could not be completed.')} />;
}

/** The X every one-off modal shows at the top right; the dialog must be positioned (native dialogs are). */
export function DialogX({ onClose, disabled, label }: { onClose: () => void; disabled?: boolean; label?: string }) {
  const t = useT();
  return <IconButton className="difm-icon-button difm-dialog-x" icon="close-line" label={label ?? t('Close')} disabled={disabled} onClick={onClose} />;
}
