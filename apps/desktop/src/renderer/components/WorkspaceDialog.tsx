import { useT } from '@jini-ai/ui';
import { ConfirmDialog, Dialog, type ConfirmDialogProps } from '@jini-ai/ui-kit/react';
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

export function WorkspaceDialog({ size = 'medium', iconClose, closeLabel, ...props }: WorkspaceDialogProps) {
  const t = useT();
  const label = closeLabel ?? t('Close');
  const className = `difm-dialog difm-dialog--${size}`;
  if (iconClose) return <IconCloseDialog {...props} closeLabel={label} className={`${className} difm-dialog--icon-close`} />;
  return <Dialog open title={props.title} closeLabel={label} pending={props.pending} onClose={() => props.onClose()}
    className={className} agentHandle={false}>{props.children}</Dialog>;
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
