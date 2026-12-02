import { useFormats } from '../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { SecretInput } from '../components/SecretInput.tsx';
import type { SecretSummary, SecretsBridge } from '../../contracts/secrets.ts';
import { readBridge } from '../bridge.ts';
import { EmptyState, PageHeading } from './PageLayout.tsx';

type Run = (operation: () => Promise<void>) => void;

function useSecrets({ bridge }: { bridge: SecretsBridge | undefined }) {
  const [rows, setRows] = useState<SecretSummary[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    void bridge?.list().then((value) => { if (current) setRows(value); }).catch(() => {
      if (current) setError('Could not list saved secrets.');
    });
    return () => { current = false; };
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
  return { rows, busy, error, run };
}

function SecretForm({ row, busy, save, cancel }: {
  row?: SecretSummary; busy: boolean; save: (input: { label: string; value: string }) => void; cancel: () => void;
}) {
  const t = useT();
  const fieldId = useId();
  const fieldLabel = t(row ? 'New secret value' : 'Secret value');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    save({ label: String(data.get('label') ?? ''), value: String(data.get('value') ?? '') });
    form.reset();
  };
  return <form className="difm-secret-form" onSubmit={submit}>
    {!row && <label>{t('Label')}<input name="label" maxLength={120} required disabled={busy} /></label>}
    <label htmlFor={fieldId}>{fieldLabel}</label>
    <SecretInput id={fieldId} name="value" label={fieldLabel} autoComplete="off"
      maxLength={8192} required disabled={busy} />
    <div className="difm-mcp-actions">
      <button className="difm-button is-primary" type="submit" disabled={busy}>{row ? t('Save new value') : t('Save secret')}</button>
      <button className="difm-button" type="button" onClick={cancel} disabled={busy}>{t('Cancel')}</button>
    </div>
  </form>;
}

function SecretRow({ row, bridge, busy, run }: { row: SecretSummary; bridge: SecretsBridge; busy: boolean; run: Run }) {
  const { t, list } = useFormats();
  const [action, setAction] = useState<'rotate' | 'delete'>();
  const version = { id: row.id, expectedRevision: row.revision };
  return <article className="difm-card difm-secret-row">
    <h2>{row.label}</h2>
    <code aria-label={row.last4 ? t('Masked secret ending in {v1}', { v1: row.last4 }) : t('Masked secret')}>••••••••{row.last4}</code>
    <p>{t('Used by')}{' '}{row.usedBy.length ? list(row.usedBy) : t('no connections')}</p>
    {row.worksFor?.length ? <p>{t('Works for')}{' '}{list(row.worksFor)}</p> : null}
    <div className="difm-mcp-actions">
      <button className="difm-button" type="button" onClick={() => setAction('rotate')} disabled={busy}>{t('Rotate')}</button>
      <button className="difm-button" type="button" onClick={() => setAction('delete')} disabled={busy}>{t('Delete')}</button>
    </div>
    {action === 'rotate' && <SecretForm row={row} busy={busy} cancel={() => setAction(undefined)}
      save={({ value }) => run(async () => { await bridge.rotate({ ...version, value }); setAction(undefined); })} />}
    {action === 'delete' && <div className="difm-secret-form">
      <p>{t(row.usedBy.length ? 'Delete this secret and remove it from its connections?' : 'Delete this secret?')}</p>
      <div className="difm-mcp-actions">
        <button className="difm-button is-primary" type="button" disabled={busy} onClick={() => run(() => bridge.delete(version))}>{t('Delete secret')}</button>
        <button className="difm-button" type="button" disabled={busy} onClick={() => setAction(undefined)}>{t('Cancel')}</button>
      </div>
    </div>}
  </article>;
}

function SecretInventory({ bridge }: { bridge: SecretsBridge }) {
  const t = useT();
  const { rows, busy, error, run } = useSecrets({ bridge });
  const [adding, setAdding] = useState(false);
  return <>
    <PageHeading kicker={t('Administration')} title={t('Secrets')} description={t('Manage encrypted API keys and credentials.')}
      actions={<button className="difm-button is-primary" type="button" disabled={busy || adding}
        onClick={() => setAdding(true)}>{t('Add secret')}</button>} />
    {error && <p role="alert">{t(error)}</p>}
    {adding && <div className="difm-card difm-secret-row">
      <h2>{t('Add secret')}</h2>
      <SecretForm busy={busy} cancel={() => setAdding(false)} save={(input) => run(async () => {
        await bridge.create(input);
        setAdding(false);
      })} />
    </div>}
    {!adding && rows?.length === 0 && <div className="difm-card"><EmptyState title={t('No saved secrets')} /></div>}
    {rows?.map((row) => <SecretRow key={row.id} row={row} bridge={bridge} busy={busy} run={run} />)}
  </>;
}

export function Secrets() {
  const t = useT();
  const bridge = readBridge({ win: window })?.secrets;
  return <section className="difm-page">
    {bridge ? <SecretInventory bridge={bridge} /> : <>
      <PageHeading kicker={t('Administration')} title={t('Secrets')} />
      <div className="difm-card"><EmptyState title={t('Open DoItForMe in Electron to manage secrets')} /></div>
    </>}
  </section>;
}
