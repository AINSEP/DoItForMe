import type { AdminUi } from './ports.ts';
import { useId, useState } from 'react';
import type { BackupBridge, BackupRecord } from '@difm/contracts';
import { WorkspaceDialog } from './WorkspaceDialog.tsx';

type ModalProps = { busy: boolean; error: string; close: () => void };
type Create = Parameters<BackupBridge['create']>[0];
type Restore = Parameters<BackupBridge['restore']>[0];

function Passphrase({ ui, label, required, busy, name = 'passphrase' }: { label: string; required?: boolean; busy: boolean; name?: string } & { ui: AdminUi }) {
  const { useT, VaultSecretInput } = ui;
  const t = useT();
  const id = useId();
  return <label className="difm-workspace-field" htmlFor={id}>{label}
    <VaultSecretInput id={id} name={name} label={label} minLength={12} maxLength={1024} autoComplete="off" toggleLabels={{ show: t('Show secret value'), hide: t('Hide secret value') }} required={required} disabled={busy} />
  </label>;
}

function Actions({ ui, busy, close, action }: Pick<ModalProps, 'busy' | 'close'> & { action: string } & { ui: AdminUi }) {
  const { useT } = ui;
  const t = useT();
  return <footer className="difm-workspace-actions">
    <button type="button" className="difm-button" disabled={busy} onClick={close}>{t('Cancel')}</button>
    <button type="submit" className="difm-button is-primary" disabled={busy}>{action}</button>
  </footer>;
}

export function CreateBackupDialog({ ui, busy, error, close, create }: ModalProps & { create: (input: Create) => void } & { ui: AdminUi }) {
  const { useT } = ui;
  const t = useT();
  const [include, setInclude] = useState(false);
  const [mismatch, setMismatch] = useState(false);
  return <WorkspaceDialog ui={ui} title={t('Create workspace backup')} busy={busy} onClose={close}>
    <form className="difm-workspace-fields" onSubmit={(event) => {
      event.preventDefault();
      if (!include) { create({}); return; }
      const data = new FormData(event.currentTarget);
      const passphrase = String(data.get('passphrase') ?? '');
      if (passphrase !== data.get('confirmPassphrase')) { setMismatch(true); return; }
      setMismatch(false);
      create({ passphrase });
    }}>
      <p>{t('Save a verified archive of settings, chats, Library files and plugin data.')}</p>
      <label className="difm-workspace-check">
        <input type="checkbox" checked={include} disabled={busy} onChange={(event) => {
          setInclude(event.currentTarget.checked);
          setMismatch(false);
        }} />{t('Include saved secrets and encrypt the backup')}
      </label>
      {include && <>
        <p>{t('Use at least 12 characters. You will need this passphrase to restore the backup.')}</p>
        <Passphrase ui={ui} label={t('Passphrase')} required busy={busy} />
        <Passphrase ui={ui} label={t('Confirm passphrase')} name="confirmPassphrase" required busy={busy} />
      </>}
      {mismatch && <p role="alert">{t('The passphrases do not match.')}</p>}
      {error && <p role="alert">{t(error)}</p>}
      {busy && <p role="status">{t('Creating and verifying the backup…')}</p>}
      <Actions ui={ui} busy={busy} close={close} action={t('Create backup')} />
    </form>
  </WorkspaceDialog>;
}

export function RestoreBackupDialog({ ui, busy, error, close, backup, restore }: ModalProps & { backup?: BackupRecord; restore: (input: Restore) => void } & { ui: AdminUi }) {
  const { useT } = ui;
  const t = useT();
  return <WorkspaceDialog ui={ui} title={t('Restore workspace backup')} busy={busy} onClose={close}>
    <form className="difm-workspace-fields" onSubmit={(event) => {
      event.preventDefault();
      const value = new FormData(event.currentTarget).get('passphrase');
      restore({ ...(backup && { id: backup.id }), ...(typeof value === 'string' && value && { passphrase: value }) });
    }}>
      {backup && <p className="difm-workspace-meta">{backup.id}</p>}
      <p>{t('Use a backup you trust. After verification, the backup replaces the current workspace the next time you start Do It For Me.')}</p>
      <p>{t('Restoring saved API keys and connection credentials requires an encrypted backup.')}</p>
      {backup?.encrypted !== false && <Passphrase ui={ui} label={t(backup ? 'Passphrase' : 'Passphrase (encrypted backups only)')} required={backup?.encrypted} busy={busy} />}
      {error && <p role="alert">{t(error)}</p>}
      {busy && <p role="status">{t('Waiting for the archive and verifying its contents…')}</p>}
      <Actions ui={ui} busy={busy} close={close} action={t(backup ? 'Verify and stage restore' : 'Choose archive and verify')} />
    </form>
  </WorkspaceDialog>;
}
