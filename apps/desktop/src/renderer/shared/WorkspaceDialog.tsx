import { useT } from '@jini-ai/ui';
import { useConfirmController, type ConfirmDialogProps } from '@jini-ai/ui-kit/react';
import { useNativeDialog } from '@jini-ai/ui-kit/react/native';
import { useId, type FormEventHandler, type ReactNode } from 'react';
import { IconButton } from './IconButton.tsx';
import '../components/workspace-dialog.css';

type TranslationHook = { useTranslate?: typeof useT };

type WorkspaceDialogProps = {
  title: string; size?: 'small' | 'medium' | 'large' | 'wide'; pending?: boolean;
  onClose: () => void; children: ReactNode; iconClose?: boolean; closeLabel?: string; alert?: boolean; descriptionId?: string;
};

function IconCloseDialog({ title, className, closeLabel, pending, onClose, children, alert, descriptionId, useDialog = useNativeDialog }: WorkspaceDialogProps & {
  className: string; closeLabel: string; useDialog?: typeof useNativeDialog;
}) {
  const dialog = useDialog({ open: true, title, className, pending, closeLabel, onClose, agentHandle: false });
  return <dialog {...dialog.props} role={alert ? 'alertdialog' : undefined} aria-describedby={descriptionId}>
    <h2 className="jini-dialog-title" id={dialog.titleId}>{title}</h2>
    {children}
    <IconButton className="difm-icon-button difm-dialog-icon-close" data-jini-part="kit.dialog-close"
      label={closeLabel} icon="close-line" disabled={pending} onClick={onClose} />
  </dialog>;
}

/** Every workspace dialog has a titled header with an X, a scrolling body and a footer for the primary action. */
export function WorkspaceDialog({ size = 'medium', iconClose: _iconClose, closeLabel, onClose, useTranslate = useT, ...props }: WorkspaceDialogProps & TranslationHook) {
  const t = useTranslate();
  const label = closeLabel ?? t('Close');
  return <IconCloseDialog {...props} onClose={onClose} closeLabel={label} className={`difm-dialog difm-dialog--${size} difm-dialog--icon-close`} />;
}

export function DialogForm({ children, actions, onSubmit }: {
  children: ReactNode; actions: ReactNode; onSubmit: FormEventHandler<HTMLFormElement>;
}) {
  return <form className="difm-dialog-layout" onSubmit={onSubmit}>
    <div className="difm-dialog-body">{children}</div>
    <footer className="difm-dialog-footer">{actions}</footer>
  </form>;
}

export function WorkspaceConfirmation({ title, body, cancelLabel, confirmLabel, tone, pending, onCancel, onConfirm, useTranslate = useT, useController = useConfirmController }: Pick<ConfirmDialogProps,
  'title' | 'body' | 'cancelLabel' | 'confirmLabel' | 'tone' | 'pending' | 'onCancel' | 'onConfirm'> & TranslationHook & { useController?: typeof useConfirmController }) {
  const t = useTranslate();
  const description = useId();
  const controller = useController({ open: true, title, confirmLabel, tone, pending, onCancel, onConfirm, agentHandle: false });
  const busy = controller.pending;
  const cancel = () => controller.requestDismiss({ reason: 'cancel-button' });
  const close = () => controller.requestDismiss({ reason: 'close' });
  const confirm = () => controller.confirm.onPress?.({});
  const consequence = tone === 'danger' ? t('Cannot be undone.')
    : tone === 'warning' ? t('This changes access and can be undone.') : undefined;
  return <WorkspaceDialog title={title} descriptionId={description} pending={busy} size="small" alert onClose={close}>
    <DialogForm onSubmit={(event) => { event.preventDefault(); confirm(); }} actions={<>
      <button type="button" className="difm-button" data-jini-autofocus="" disabled={busy} onClick={cancel}>{cancelLabel ?? t('Cancel')}</button>
      <button type="button" className={tone === 'danger' ? 'difm-button is-danger' : 'difm-button is-primary'} disabled={busy}
        onClick={confirm}>{confirmLabel}</button>
    </>}>
      <div id={description} className="difm-confirm-description">{body}{consequence && <p>{consequence}</p>}</div>
      {controller.error && <p role="alert">{t('The action could not be completed.')}</p>}
    </DialogForm>
  </WorkspaceDialog>;
}

/** The X every one-off modal shows at the top right; the dialog must be positioned (native dialogs are). */
export function DialogX({ onClose, disabled, label, useTranslate = useT }: { onClose: () => void; disabled?: boolean; label?: string } & TranslationHook) {
  const t = useTranslate();
  return <IconButton className="difm-icon-button difm-dialog-x" icon="close-line" label={label ?? t('Close')} disabled={disabled} onClick={onClose} />;
}
