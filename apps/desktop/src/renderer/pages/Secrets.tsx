import { useFormats } from '../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { DialogForm, WorkspaceConfirmation, WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';
import { VaultSecretInput } from '../components/VaultSecretInput.tsx';
import { secretCardSavedEvent, type SecretSummary, type SecretsBridge } from '../../contracts/secrets.ts';
import type { DifmBridge } from '../../contracts/bridge.ts';
import { ApiKeysDialog } from '../components/api-keys/ApiKeysLauncher.tsx';
import { readBridge } from '../bridge.ts';
import { Passwords } from './passwords/Passwords.tsx';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';

type Run = (operation: () => Promise<void>) => void;

function useSecrets({ bridge }: { bridge: SecretsBridge | undefined }) {
  const [rows, setRows] = useState<SecretSummary[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    const read = () => void bridge?.list().then((value) => { if (current) setRows(value); }).catch(() => {
      if (current) setError('Could not list saved secrets.');
    });
    read();
    window.addEventListener(secretCardSavedEvent, read);
    return () => { current = false; window.removeEventListener(secretCardSavedEvent, read); };
  }, [bridge]);
  const run: Run = (operation) => {
    if (!bridge || busy) return;
    setBusy(true);
    setError('');
    const reload = () => bridge.list().then(setRows);
    void operation().then(reload).catch(() => {
      setError('Could not update the secret. Check the form and current secret list.');
      return reload().catch(() => {});
    }).finally(() => setBusy(false));
  };
  return { rows, busy, error, run, clearError: () => setError('') };
}

function SecretForm({ row, busy, error, save, cancel }: {
  row?: SecretSummary; busy: boolean; error: string; save: (input: { label: string; value: string }) => void; cancel: () => void;
}) {
  const t = useT();
  const fieldId = useId();
  const fieldLabel = t(row ? 'New secret value' : 'Secret value');
  const title = row ? t('Rotate {label}', { label: row.label }) : t('Add secret');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    save({ label: String(data.get('label') ?? ''), value: String(data.get('value') ?? '') });
    const field = form.elements.namedItem('value');
    if (field instanceof HTMLInputElement) field.value = '';
  };
  return <WorkspaceDialog title={title} size="small" pending={busy} onClose={cancel}>
    <DialogForm onSubmit={submit} actions={<>
      <button className="difm-button" type="button" onClick={cancel} disabled={busy}>{t('Cancel')}</button>
      <button className="difm-button is-primary" type="submit" disabled={busy}>{t(row ? 'Save new value' : 'Save secret')}</button>
    </>}>
      <div className="difm-secret-form">
        {!row && <label>{t('Label')}<input name="label" maxLength={120} data-jini-autofocus required disabled={busy} /></label>}
        <div className="difm-secret-field">
          <label htmlFor={fieldId}>{fieldLabel}</label>
          <VaultSecretInput id={fieldId} name="value" label={fieldLabel} autoComplete="off"
            toggleLabels={{ show: t('Show secret value'), hide: t('Hide secret value') }}
            data-jini-autofocus={row ? '' : undefined} maxLength={8192} required disabled={busy} />
        </div>
        {error && <p role="alert">{t(error)}</p>}
      </div>
    </DialogForm>
  </WorkspaceDialog>;
}

function SecretRow({ row, bridge, busy, error, clearError, run }: {
  row: SecretSummary; bridge: SecretsBridge; busy: boolean; error: string; clearError: () => void; run: Run;
}) {
  const { t, list } = useFormats();
  const [action, setAction] = useState<'rotate' | 'delete'>();
  const choose = (next?: typeof action) => { clearError(); setAction(next); };
  const version = { id: row.id, expectedRevision: row.revision };
  return <article className="difm-card difm-secret-row">
    <h2>{row.label}</h2>
    <code aria-label={row.last4 ? t('Masked secret ending in {v1}', { v1: row.last4 }) : t('Masked secret')}>••••••••{row.last4}</code>
    <p>{t('Used by')}{' '}{row.usedBy.length ? list(row.usedBy) : t('no connections')}</p>
    {row.worksFor?.length ? <p>{t('Works for')}{' '}{list(row.worksFor)}</p> : null}
    <div className="difm-mcp-actions">
      <button className="difm-button" type="button" onClick={() => choose('rotate')} disabled={busy}>{t('Rotate')}</button>
      <button className="difm-button" type="button" onClick={() => choose('delete')} disabled={busy}>{t('Move to Trash')}</button>
    </div>
    {action === 'rotate' && <SecretForm row={row} busy={busy} error={error} cancel={() => choose()}
      save={({ value }) => run(async () => { await bridge.rotate({ ...version, value }); choose(); })} />}
    {action === 'delete' && <WorkspaceConfirmation title={t('Move secret to Trash?')} confirmLabel={t('Confirm move to Trash')}
      tone="danger" pending={busy} onCancel={() => choose()} onConfirm={() => run(() => bridge.delete(version))}
      body={<>
        <p>{t(row.usedBy.length ? 'Move this secret to Trash and disconnect it from its integrations?' : 'Move this secret to Trash?')}</p>
        {error && <p role="alert">{t(error)}</p>}
      </>} />}
  </article>;
}

function OpenApiKeys({ busy }: { busy: boolean }) {
  const t = useT();
  const api = readBridge({ win: window })?.apiKeys;
  if (!api) return null;
  return <button className="difm-button" type="button" disabled={busy} onClick={() => void api.open().catch(() => {})}>{t('API keys')}</button>;
}

type KeyPorts = { apiKeys?: DifmBridge['apiKeys']; openLink?: DifmBridge['chat']['openPublicLink'] };

function AddSecret({ bridge, apiKeys, openLink, busy, error, run, close }: { bridge: SecretsBridge } & KeyPorts & {
  busy: boolean; error: string; close: () => void;
  run: ReturnType<typeof useSecrets>['run'];
}) {
  if (apiKeys) return <ApiKeysDialog bridge={apiKeys} openLink={openLink} initialSection="custom"
    close={close} managed={() => {}} saved={() => run(async () => {})} />;
  return <SecretForm busy={busy} error={error} cancel={close} save={(input) => run(async () => {
    await bridge.create(input);
    close();
  })} />;
}

function SecretInventory({ bridge, apiKeys, openLink }: { bridge: SecretsBridge } & KeyPorts) {
  const t = useT();
  const { rows, busy, error, run, clearError } = useSecrets({ bridge });
  const [adding, setAdding] = useState(false);
  const showAdd = (open: boolean) => { clearError(); setAdding(open); };
  return <>
    <div className="difm-mcp-actions">
      <OpenApiKeys busy={busy} />
      <button className="difm-button is-primary" type="button" disabled={busy || adding}
        onClick={() => showAdd(true)}>{t('Add secret')}</button>
    </div>
    {error && !adding && <p role="alert">{t(error)}</p>}
    {adding && <AddSecret {...{ bridge, apiKeys, openLink, busy, error, run }} close={() => showAdd(false)} />}
    {rows?.length === 0 && <div className="difm-card"><EmptyState title={t('No saved secrets')} /></div>}
    {!rows && !error && <p role="status">{t('Loading secrets…')}</p>}
    {rows?.map((row) => <SecretRow key={row.id} {...{ row, bridge, busy, error, clearError, run }} />)}
  </>;
}

const sections = ['saved', 'passwords'] as const;

export function Secrets() {
  const t = useT();
  const bridge = readBridge({ win: window });
  const group = useId();
  const { tab, onTabChange } = usePageTab({ route: 'secrets', ids: sections, fallback: 'saved' });
  const logins = bridge?.logins;
  return <section className="difm-page">
    <PageHeading kicker={t('Administration')} title={t('Secrets')} description={t('Manage encrypted API keys and credentials.')} />
    {logins && <TabBar tabs={[{ id: 'saved', label: t('Saved secrets') }, { id: 'passwords', label: t('Passwords') }]}
      active={tab} select={onTabChange} group={group} label={t('Secrets')} />}
    <TabPanel active={tab} group={group}>
      {tab === 'passwords' && logins ? <Passwords bridge={logins} /> : bridge?.secrets
        ? <SecretInventory bridge={bridge.secrets} apiKeys={bridge.apiKeys} openLink={bridge.chat.openPublicLink} />
        : <div className="difm-card"><EmptyState title={t('Open DoItForMe in Electron to manage secrets')} /></div>}
    </TabPanel>
  </section>;
}
