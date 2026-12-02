import { useId, useState } from 'react';
import { useT } from '@jini-ai/ui';
import { SecretInput } from '@jini-ai/ui-kit/react';
import type { SecretsBridge } from '../../../contracts/secrets.ts';
import { WorkspaceDialog } from './WorkspaceDialog.tsx';

export function KeysModal({ bridge, close, saved }: { bridge: SecretsBridge; close: () => void; saved: () => void }) {
  const t = useT();
  const keyId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const title = t('Add API key');
  return <WorkspaceDialog title={title} busy={busy} close={close}>
    <form className="difm-secret-form" onSubmit={(event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      const label = String(data.get('label') ?? '');
      const value = String(data.get('value') ?? '');
      setBusy(true);
      setError(false);
      void bridge.create({ label, value }).then(saved).catch(() => setError(true)).finally(() => setBusy(false));
    }}>
      <label>{t('Label')}<input name="label" maxLength={120} required disabled={busy} /></label>
      <label htmlFor={keyId}>{t('API key')}</label>
      <SecretInput id={keyId} name="value" label={t('API key')} autoComplete="off" maxLength={8192} required disabled={busy} />
      {error && <p role="alert">{t('Could not save the API key. Check the label and value.')}</p>}
      <div className="difm-mcp-actions">
        <button type="submit" className="difm-button is-primary" disabled={busy}>{t('Save API key')}</button>
        <button type="button" className="difm-button" disabled={busy} onClick={close}>{t('Cancel')}</button>
      </div>
    </form>
  </WorkspaceDialog>;
}
