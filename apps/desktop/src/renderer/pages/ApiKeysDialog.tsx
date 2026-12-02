import { useEffect, useId, useState, type FormEvent } from 'react';
import { SecretInput } from '@jini-ai/ui-kit/react';
import type { ApiKeyPreset } from '../../contracts/fast-api.ts';
import type { SecretsBridge } from '../../contracts/secrets.ts';
import { WorkspaceDialog } from '../components/WorkspaceDialog.tsx';

type ApiKeys = NonNullable<SecretsBridge['apiKeys']>;

export function ApiKeysDialog({ api, close, saved }: { api: ApiKeys; close: () => void; saved: () => void }) {
  const [presets, setPresets] = useState<ApiKeyPreset[]>();
  const [provider, setProvider] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field = useId();
  useEffect(() => {
    let open = true;
    void api.list().then((rows) => { if (open) setPresets(rows); }).catch(() => { if (open) setError('Could not load API presets.'); });
    return () => { open = false; };
  }, [api]);

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !provider) return;
    const form = event.currentTarget;
    const value = String(new FormData(form).get('value') ?? '');
    form.reset();
    setBusy(true);
    setError('');
    void api.save({ action: 'save', provider, value }).then(saved)
      .catch(() => setError('Could not save the API key. Check the value and try again.'))
      .finally(() => setBusy(false));
  };

  return <WorkspaceDialog title="API keys" close={close} busy={busy}>
    <p>Choose which provider can run Fast (API key). Use Rotate or Delete in Secrets to manage a saved key.</p>
    {error && <p role="alert">{error}</p>}
    {presets ? <form className="difm-secret-form" onSubmit={save}>
      <label>Provider<select value={provider} required disabled={busy} onChange={(event) => {
        setProvider(event.target.value);
        setError('');
      }}>
        <option value="" disabled>Choose a provider</option>
        {presets.map(({ id, label, modelLabel, configured }) =>
          <option key={id} value={id} disabled={configured}>{label} · {modelLabel}{configured ? ' · Saved' : ''}</option>)}
      </select></label>
      <label htmlFor={field}>API key</label>
      <SecretInput key={provider} id={field} name="value" label="API key" required disabled={busy || !provider}
        autoComplete="off" maxLength={8192} />
      <div className="difm-page-actions">
        <button className="difm-button is-primary" type="submit" disabled={busy || !provider}>Save API key</button>
      </div>
    </form> : !error && <p role="status">Loading presets…</p>}
  </WorkspaceDialog>;
}

export function ApiKeysButton({ api, busy = false, saved }: { api: SecretsBridge['apiKeys']; busy?: boolean; saved?: () => void }) {
  const [open, setOpen] = useState(false);
  if (!api) return null;
  const close = () => setOpen(false);
  return <>
    <button className="difm-button" type="button" disabled={busy} onClick={() => setOpen(true)}>API keys</button>
    {open && <ApiKeysDialog api={api} close={close} saved={() => { close(); saved?.(); }} />}
  </>;
}
