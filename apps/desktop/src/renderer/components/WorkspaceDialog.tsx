import { useT } from '@jini-ai/ui';
import { ConfirmDialog, Dialog, type ConfirmDialogProps } from '@jini-ai/ui-kit/react';
import { useId, type FormEventHandler, type ReactNode } from 'react';
import { IconButton } from './IconButton.tsx';
import './workspace-dialog.css';

export function WorkspaceDialog({ title, size = 'medium', pending, onClose, children, iconClose }: {
  title: string; size?: 'small' | 'medium' | 'large' | 'wide'; pending?: boolean;
  onClose: () => void; children: ReactNode; iconClose?: boolean;
}) {
  const t = useT();
  return <Dialog open title={title} closeLabel={t('Close')} pending={pending} onClose={() => onClose()}
    className={`difm-dialog difm-dialog--${size}${iconClose ? ' difm-dialog--icon-close' : ''}`} agentHandle={false}>
    {children}
    {iconClose && <IconButton className="difm-icon-button difm-dialog-icon-close" icon="close-line" label={t('Close')} disabled={pending} onClick={onClose} />}
  </Dialog>;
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
