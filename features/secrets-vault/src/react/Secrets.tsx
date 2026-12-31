import { useT } from '@jini-ai/ui';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { exactRedactable, secretCardSavedEvent, type SecretSummary } from '@difm/contracts';
import { Passwords } from './passwords/Passwords.tsx';
import { describeFailure } from './failure.ts';
import { RedactToggle, ShortWarning } from './RedactToggle.tsx';
import type { VaultPageUi, KeyViewActions, LoginViewActions, SecretViewActions } from './ports.ts';
import './secrets.css';

type Run = (operation: () => Promise<void>) => void;
function useSecrets({ bridge }: { bridge: SecretViewActions | undefined }) {
  const [rows, setRows] = useState<SecretSummary[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    const read = () => void bridge?.list().then((value) => { if (current) setRows(value); }).catch((error: unknown) => {
      if (current) setError(describeFailure(error, 'Could not list saved secrets.'));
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
    void operation().then(reload).catch((error: unknown) => {
      setError(describeFailure(error, 'Could not update the secret. Check the form and current secret list.'));
      return reload().catch((reloadError: unknown) => {
        const message = describeFailure(reloadError, 'Could not list saved secrets.');
        if (message) setError((existing) => existing || message);
      });
    }).finally(() => setBusy(false));
  };
  return { rows, busy, error, run, clearError: () => setError('') };
}

type SecretInput = { label: string; value: string; redactInChat?: boolean };

/** Reads the submitted form and clears the value field so the secret does not linger in the DOM. */
function takeSecretInput(form: HTMLFormElement, { rotate, redact }: { rotate: boolean; redact: boolean }): SecretInput {
  const data = new FormData(form);
  const entered = String(data.get('value') ?? '');
  const field = form.elements.namedItem('value');
  if (field instanceof HTMLInputElement) field.value = '';
  return { label: String(data.get('label') ?? ''), value: entered, ...(rotate ? {} : { redactInChat: redact && exactRedactable(entered) }) };
}

function SecretValueField({ row, busy, setValue, value, t, VaultSecretInput }: Pick<VaultPageUi, 'VaultSecretInput'> & {
  row?: SecretSummary; busy: boolean; value: string; setValue: (value: string) => void; t: ReturnType<typeof useT>;
}) {
  const fieldId = useId();
  const fieldLabel = t(row ? 'New secret value' : 'Secret value');
  const loses = row?.redactInChat && value && !exactRedactable(value);
  return <div className="difm-secret-field">
    <label htmlFor={fieldId}>{fieldLabel}</label>
    <VaultSecretInput id={fieldId} name="value" label={fieldLabel} autoComplete="off"
      toggleLabels={{ show: t('Show secret value'), hide: t('Hide secret value') }}
      data-jini-autofocus={row ? '' : undefined} maxLength={8192} required disabled={busy}
      onChange={(event) => setValue(event.currentTarget.value)} />
    <ShortWarning value={value} t={t} />
    {loses ? <small className="difm-secret-warning">{t('Redact in chat turns off for this value.')}</small> : null}
  </div>;
}

function SecretForm({ row, busy, error, save, cancel, ui: { WorkspaceDialog, DialogForm, VaultSecretInput }, useTranslate = useT }: {
  ui: VaultPageUi; useTranslate?: typeof useT;
  row?: SecretSummary; busy: boolean; error: string; save: (input: SecretInput) => void; cancel: () => void;
}) {
  const t = useTranslate();
  const [value, setValue] = useState('');
  const [redact, setRedact] = useState(false);
  const title = row ? t('Rotate {label}', { label: row.label }) : t('Add secret');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    save(takeSecretInput(event.currentTarget, { rotate: Boolean(row), redact }));
    setValue('');
  };
  return <WorkspaceDialog title={title} size="small" pending={busy} onClose={cancel}>
    <DialogForm onSubmit={submit} actions={<>
      <button className="difm-button" type="button" onClick={cancel} disabled={busy}>{t('Cancel')}</button>
      <button className="difm-button is-primary" type="submit" disabled={busy}>{t(row ? 'Save new value' : 'Save secret')}</button>
    </>}>
      <div className="difm-secret-form">
        {!row && <label>{t('Label')}<input name="label" maxLength={120} data-jini-autofocus required disabled={busy} /></label>}
        <SecretValueField row={row} busy={busy} value={value} setValue={setValue} t={t} VaultSecretInput={VaultSecretInput} />
        {!row && <RedactToggle on={redact && exactRedactable(value)} allowed={exactRedactable(value)} busy={busy} change={setRedact} t={t} />}
        {error && <p role="alert">{t(error)}</p>}
      </div>
    </DialogForm>
  </WorkspaceDialog>;
}

function SecretRow({ row, bridge, busy, error, clearError, run, ui, useFormats }: {
  ui: VaultPageUi; useFormats: UseFormats;
  row: SecretSummary; bridge: SecretViewActions; busy: boolean; error: string; clearError: () => void; run: Run;
}) {
  const { t, list } = useFormats();
  const { WorkspaceConfirmation } = ui;
  const [action, setAction] = useState<'rotate' | 'delete'>();
  const choose = (next?: typeof action) => { clearError(); setAction(next); };
  const version = { id: row.id, expectedRevision: row.revision };
  return <article className="difm-card difm-secret-row">
    <h2>{row.label}</h2>
    <code aria-label={row.last4 ? t('Masked secret ending in {v1}', { v1: row.last4 }) : t('Masked secret')}>••••••••{row.last4}</code>
    <p>{t('Used by')}{' '}{row.usedBy.length ? list(row.usedBy) : t('no connections')}</p>
    {row.worksFor?.length ? <p>{t('Works for')}{' '}{list(row.worksFor)}</p> : null}
    {bridge.runSetRedact && <RedactToggle on={row.redactInChat === true} allowed={row.redactable !== false} busy={busy} t={t}
      change={(on) => { clearError(); run(() => bridge.runSetRedact!({ ...version, on })); }} />}
    <div className="difm-mcp-actions">
      <button className="difm-button" type="button" onClick={() => choose('rotate')} disabled={busy}>{t('Rotate')}</button>
      <button className="difm-button" type="button" onClick={() => choose('delete')} disabled={busy}>{t('Move to Trash')}</button>
    </div>
    {action === 'rotate' && <SecretForm ui={ui} row={row} busy={busy} error={error} cancel={() => choose()}
      save={({ value }) => run(async () => { await bridge.runRotate({ ...version, value }); choose(); })} />}
    {action === 'delete' && <WorkspaceConfirmation title={t('Move secret to Trash?')} confirmLabel={t('Confirm move to Trash')}
      tone="danger" pending={busy} onCancel={() => choose()} onConfirm={() => run(() => bridge.runDelete(version))}
      body={<>
        <p>{t(row.usedBy.length ? 'Move this secret to Trash and disconnect it from its integrations?' : 'Move this secret to Trash?')}</p>
        {error && <p role="alert">{t(error)}</p>}
      </>} />}
  </article>;
}

function OpenApiKeys({ busy, runOpen, run, useTranslate = useT }: { busy: boolean; runOpen?: KeyViewActions['runOpen']; run: Run; useTranslate?: typeof useT }) {
  const t = useTranslate();
  if (!runOpen) return null;
  return <button className="difm-button" type="button" aria-disabled={busy} onClick={() => { if (!busy) run(runOpen); }}>{t('API keys')}</button>;
}

type UseFormats = () => { t: ReturnType<typeof useT>; list(values: readonly string[]): string };

function AddSecret({ bridge, apiKeys, openLink, busy, error, run, close, ui }: { bridge: SecretViewActions; ui: VaultPageUi } & KeyViewActions & {
  busy: boolean; error: string; close: () => void;
  run: ReturnType<typeof useSecrets>['run'];
}) {
  const { ApiKeysDialog } = ui;
  if (apiKeys) return <ApiKeysDialog bridge={apiKeys} openLink={openLink} initialSection="custom"
    close={close} managed={() => {}} saved={() => run(async () => {})} />;
  return <SecretForm ui={ui} busy={busy} error={error} cancel={close} save={(input) => run(async () => {
    await bridge.runCreate(input);
    close();
  })} />;
}

function InventoryStatus({ rows, error, adding, retry, EmptyState, t }: {
  retry: () => void; rows?: SecretSummary[]; error: string; adding: boolean; EmptyState: VaultPageUi['EmptyState']; t: ReturnType<typeof useT>;
}) {
  if (error && !adding) return <>
    <p role="alert">{t(error)}</p>
    {!rows && <button className="difm-button" type="button" onClick={retry}>{t('Retry')}</button>}
  </>;
  if (rows?.length === 0) return <div className="difm-card"><EmptyState title={t('No saved secrets')} hint={t('Choose Add secret to save one.')} /></div>;
  if (!rows && !error) return <p role="status">{t('Loading secrets…')}</p>;
  return null;
}

function SecretInventory({ bridge, keys, ui, useFormats, useTranslate = useT, useInventory = useSecrets }: { bridge: SecretViewActions; keys: KeyViewActions; ui: VaultPageUi; useFormats: UseFormats; useTranslate?: typeof useT; useInventory?: typeof useSecrets }) {
  const t = useTranslate();
  const { rows, busy, error, run, clearError } = useInventory({ bridge });
  const { EmptyState } = ui;
  const [adding, setAdding] = useState(false);
  const showAdd = (open: boolean) => { clearError(); setAdding(open); };
  return <>
    <div className="difm-mcp-actions">
      <OpenApiKeys busy={busy} runOpen={keys.runOpen} run={run} />
      <button className="difm-button is-primary" type="button" disabled={busy} aria-disabled={busy || adding}
        onClick={() => { if (!busy && !adding) showAdd(true); }}>{t('Add secret')}</button>
    </div>
    {adding && <AddSecret {...keys} {...{ bridge, busy, error, run, ui }} close={() => showAdd(false)} />}
    <InventoryStatus {...{ rows, error, adding, EmptyState, t }} retry={() => run(async () => {})} />
    {rows?.map((row) => <SecretRow key={row.id} {...{ row, bridge, busy, error, clearError, run, ui, useFormats }} />)}
  </>;
}

const sections = ['saved', 'passwords'] as const;

export function SecretsPage({ secrets, logins, keys, ui, usePageTab, useFormats, useTranslate = useT }: {
  secrets?: SecretViewActions; logins?: LoginViewActions; keys: KeyViewActions; ui: VaultPageUi;
  usePageTab(input: { route: string; ids: readonly string[]; fallback: string }): { tab: string; onTabChange(id: string): void };
  useFormats: UseFormats; useTranslate?: typeof useT;
}) {
  const t = useTranslate();
  const { TabBar, TabPanel, PageHeading, EmptyState } = ui;
  const group = useId();
  const { tab, onTabChange } = usePageTab({ route: 'secrets', ids: sections, fallback: 'saved' });
  return <section className="difm-page">
    <PageHeading title={t('Secrets')} description={t('Manage encrypted API keys and credentials.')} />
    {logins && <TabBar tabs={[{ id: 'saved', label: t('Saved secrets') }, { id: 'passwords', label: t('Passwords') }]}
      active={tab} select={onTabChange} group={group} label={t('Secrets')} />}
    <TabPanel active={tab} group={group}>
      {tab === 'passwords' && logins ? <Passwords bridge={logins} ui={ui} useTranslate={useTranslate} /> : secrets
        ? <SecretInventory bridge={secrets} keys={keys} ui={ui} useFormats={useFormats} />
        : <div className="difm-card"><EmptyState title={t('Open Do It For Me in the desktop app to manage secrets')} /></div>}
    </TabPanel>
  </section>;
}
