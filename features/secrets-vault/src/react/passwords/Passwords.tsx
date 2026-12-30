import { describeFailure } from '../failure.ts';
import type { LoginViewActions, VaultDialogUi } from '../ports.ts';
import { useT } from '@jini-ai/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { secretCardSavedEvent } from '@difm/contracts';
import type { LoginResults, LoginSummary } from '@difm/contracts';
import { LoginForm } from './LoginForm.tsx';
import { LoginRows, loginVersion } from './LoginRows.tsx';
import { LoginCsvExport, LoginCsvImport } from './LoginCsv.tsx';
import './passwords.css';

type Modal = { action: 'add' | 'import' | 'export' | 'permissions' } | { action: 'edit' | 'delete'; row: LoginSummary };
const updateError = 'Could not update website passwords. Check the form and try again.';

function usePasswordInventory(bridge: LoginViewActions) {
  const [data, setData] = useState<LoginResults['list']>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const refresh = useCallback(() => {
    void bridge.run({ action: 'list' }).then(setData).catch((error: unknown) => setError(describeFailure(error, 'Could not load website passwords.')));
  }, [bridge]);
  useEffect(() => {
    refresh();
    const unsubscribe = bridge.onChanged(refresh);
    window.addEventListener(secretCardSavedEvent, refresh);
    return () => { unsubscribe(); window.removeEventListener(secretCardSavedEvent, refresh); };
  }, [bridge, refresh]);
  const run = (work: () => Promise<unknown>, done?: () => void) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    void work().then(() => { refresh(); done?.(); }).catch((error: unknown) => setError(describeFailure(error, updateError))).finally(() => {
      locked.current = false;
      setBusy(false);
    });
  };
  const retry = () => { setError(''); refresh(); };
  return { data, error, busy, run, retry, clearError: () => setError('') };
}

function Permissions({ sites, revoke, close, busy, error, ui: { WorkspaceDialog, IconButton }, useTranslate = useT }: {
  ui: VaultDialogUi; useTranslate?: typeof useT;
  sites: string[]; revoke: (site: string) => void; close: () => void; busy: boolean; error: string;
}) {
  const t = useTranslate();
  return <WorkspaceDialog title={t('Automatic fill permissions')} size="small" pending={busy} onClose={close}>
    <div className="difm-dialog-body">
      {sites.length ? <ul className="difm-password-permissions">{sites.map((site) => <li key={site}>
        <span>{site}</span><IconButton label={t('Revoke permission')} icon="close-circle-line" disabled={busy} onClick={() => revoke(site)} />
      </li>)}</ul> : <p>{t('No websites have automatic fill permission.')}</p>}
      {error && <p role="alert">{t(error)}</p>}
    </div>
  </WorkspaceDialog>;
}

function PasswordModal({ modal, bridge, inventory, close, status, ui, useTranslate }: {
  ui: VaultDialogUi; useTranslate: typeof useT;
  modal: Modal; bridge: LoginViewActions; inventory: ReturnType<typeof usePasswordInventory>; close: () => void; status: (text: string) => void;
}) {
  const t = useTranslate();
  const { WorkspaceConfirmation } = ui;
  const { run, busy, error, data: { allowed } = { allowed: [] } } = inventory;
  switch (modal.action) {
    case 'add':
    case 'edit':
      return <LoginForm row={modal.action === 'edit' ? modal.row : undefined} {...{ close, busy, error, ui, useTranslate }}
        save={(input) => run(() => bridge.run({ action: 'write', data: input }), close)} />;
    case 'delete':
      return <WorkspaceConfirmation title={t('Move website login to Trash?')} confirmLabel={t('Confirm move to Trash')}
        pending={busy} onCancel={close} onConfirm={() => run(() => bridge.run({ action: 'delete', version: loginVersion(modal.row) }), close)}
        body={<><p>{t('You can restore this website login from Trash.')}</p>{error && <p role="alert">{t(error)}</p>}</>} />;
    case 'import':
      return <LoginCsvImport {...{ bridge, close, ui }} imported={(count, skipped) => {
        status(t('Imported {count} logins. Skipped {skipped}.', { count, skipped }));
        close();
      }} />;
    case 'export':
      return <LoginCsvExport {...{ bridge, close, WorkspaceConfirmation }} saved={close} />;
    case 'permissions':
      return <Permissions {...{ busy, error, close, ui }} sites={allowed}
        revoke={(site) => run(() => bridge.run({ action: 'revoke', site }))} />;
  }
}

function matches(row: LoginSummary, query: string) {
  return [row.url, row.name, row.username, ...row.extraOrigins].some((value) => value.toLowerCase().includes(query.trim().toLowerCase()));
}

function ListStatus({ error, loaded, modal, retry, useTranslate }: { error: string; loaded: boolean; modal: boolean; retry: () => void; useTranslate: typeof useT }) {
  const t = useTranslate();
  return <>
    {error && !modal && <p role="alert">{t(error)}</p>}
    {!loaded && error && !modal && <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button>}
    {!loaded && !error && <p role="status">{t('Loading passwords…')}</p>}
  </>;
}

export function Passwords({ bridge, ui, useTranslate, useInventory = usePasswordInventory }: { bridge: LoginViewActions; ui: VaultDialogUi; useTranslate: typeof useT; useInventory?: typeof usePasswordInventory }) {
  const t = useTranslate();
  const inventory = useInventory(bridge);
  const { IconButton } = ui;
  const { data, error, clearError } = inventory;
  const [query, search] = useState('');
  const [modal, setModal] = useState<Modal>();
  const [feedback, status] = useState('');
  const choose = (next?: Modal) => { clearError(); status(''); setModal(next); };
  const close = () => setModal(undefined);
  return <div className="difm-passwords">
    <div className="difm-password-toolbar">
      <input type="search" aria-label={t('Search passwords')} placeholder={t('Search passwords')} value={query} onChange={(event) => search(event.currentTarget.value)} />
      <IconButton label={t('Add website login')} icon="add-line" onClick={() => choose({ action: 'add' })} />
      <IconButton label={t('Import Chrome passwords')} icon="upload-2-line" onClick={() => choose({ action: 'import' })} />
      <IconButton label={t('Export website passwords')} icon="download-2-line" disabled={!data?.rows.length} onClick={() => choose({ action: 'export' })} />
      <IconButton label={t('Automatic fill permissions')} icon="shield-keyhole-line" onClick={() => choose({ action: 'permissions' })} />
    </div>
    {feedback && <p role="status">{t(feedback)}</p>}
    <ListStatus error={error} loaded={data !== undefined} modal={modal !== undefined} retry={inventory.retry} useTranslate={useTranslate} />
    {data && <LoginRows rows={data.rows.filter((row) => matches(row, query))} {...{ bridge, status, ui }} choose={(action, row) => choose({ action, row })} />}
    {modal && <PasswordModal {...{ modal, bridge, inventory, status, ui, useTranslate }} close={close} />}
  </div>;
}
