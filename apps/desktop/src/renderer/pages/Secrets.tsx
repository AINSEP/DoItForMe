import { useEffect, useId, useState, type FormEvent } from 'react';
import { SecretInput } from '@jini-ai/ui-kit/react';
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
  const fieldId = useId();
  const fieldLabel = row ? 'New secret value' : 'Secret value';
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    save({ label: String(data.get('label') ?? ''), value: String(data.get('value') ?? '') });
    form.reset();
  };
  return <form className="difm-secret-form" onSubmit={submit}>
    {!row && <label>Label<input name="label" maxLength={120} required disabled={busy} /></label>}
    <label htmlFor={fieldId}>{fieldLabel}</label>
    <SecretInput id={fieldId} name="value" label={fieldLabel} autoComplete="off"
      maxLength={8192} required disabled={busy} />
    <div className="difm-mcp-actions">
      <button className="difm-button is-primary" type="submit" disabled={busy}>{row ? 'Save new value' : 'Save secret'}</button>
      <button className="difm-button" type="button" onClick={cancel} disabled={busy}>Cancel</button>
    </div>
  </form>;
}

function SecretRow({ row, bridge, busy, run }: { row: SecretSummary; bridge: SecretsBridge; busy: boolean; run: Run }) {
  const [action, setAction] = useState<'rotate' | 'delete'>();
  const version = { id: row.id, expectedRevision: row.revision };
  return <article className="difm-card difm-secret-row">
    <h2>{row.label}</h2>
    <code aria-label={row.last4 ? `Masked secret ending in ${row.last4}` : 'Masked secret'}>••••••••{row.last4}</code>
    <p>Used by {row.usedBy.length ? row.usedBy.join(', ') : 'no connections'}</p>
    {row.worksFor?.length ? <p>Works for {row.worksFor.join(', ')}</p> : null}
    <div className="difm-mcp-actions">
      <button className="difm-button" type="button" onClick={() => setAction('rotate')} disabled={busy}>Rotate</button>
      <button className="difm-button" type="button" onClick={() => setAction('delete')} disabled={busy}>Delete</button>
    </div>
    {action === 'rotate' && <SecretForm row={row} busy={busy} cancel={() => setAction(undefined)}
      save={({ value }) => run(async () => { await bridge.rotate({ ...version, value }); setAction(undefined); })} />}
    {action === 'delete' && <div className="difm-secret-form">
      <p>Delete this secret{row.usedBy.length ? ' and remove it from its connections' : ''}?</p>
      <div className="difm-mcp-actions">
        <button className="difm-button is-primary" type="button" disabled={busy} onClick={() => run(() => bridge.delete(version))}>Delete secret</button>
        <button className="difm-button" type="button" disabled={busy} onClick={() => setAction(undefined)}>Cancel</button>
      </div>
    </div>}
  </article>;
}

function OpenApiKeys({ busy }: { busy: boolean }) {
  const api = readBridge({ win: window })?.apiKeys;
  if (!api) return null;
  return <button className="difm-button" type="button" disabled={busy} onClick={() => void api.open().catch(() => {})}>API keys</button>;
}

function SecretInventory({ bridge }: { bridge: SecretsBridge }) {
  const { rows, busy, error, run } = useSecrets({ bridge });
  const [adding, setAdding] = useState(false);
  return <>
    <PageHeading kicker="Administration" title="Secrets" description="Manage encrypted API keys and credentials."
      actions={<>
        <OpenApiKeys busy={busy} />
        <button className="difm-button is-primary" type="button" disabled={busy || adding}
        onClick={() => setAdding(true)}>Add secret</button></>} />
    {error && <p role="alert">{error}</p>}
    {adding && <div className="difm-card difm-secret-row">
      <h2>Add secret</h2>
      <SecretForm busy={busy} cancel={() => setAdding(false)} save={(input) => run(async () => {
        await bridge.create(input);
        setAdding(false);
      })} />
    </div>}
    {!adding && rows?.length === 0 && <div className="difm-card"><EmptyState title="No saved secrets" /></div>}
    {rows?.map((row) => <SecretRow key={row.id} row={row} bridge={bridge} busy={busy} run={run} />)}
  </>;
}

export function Secrets() {
  const bridge = readBridge({ win: window })?.secrets;
  return <section className="difm-page">
    {bridge ? <SecretInventory bridge={bridge} /> : <>
      <PageHeading kicker="Administration" title="Secrets" />
      <div className="difm-card"><EmptyState title="Open DoItForMe in Electron to manage secrets" /></div>
    </>}
  </section>;
}
