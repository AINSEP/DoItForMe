import { useCallback, useState } from 'react';
import { useT } from '@jini-ai/ui';
import type { RuntimeId, RuntimeStatus } from '../../../contracts/action-modes.ts';
import { actionBridge, useActionData } from './use-action-modes.ts';

export function RuntimeControls({ id }: { id: RuntimeId }) {
  const t = useT();
  const bridge = actionBridge();
  const read = useCallback((port: NonNullable<typeof bridge>) => port.request({ action: 'runtime', id }), [id]);
  const { value, setValue, failed } = useActionData(bridge, read);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!bridge || !value) return failed ? <p role="alert">{t('Could not load runtime details.')}</p> : null;
  const task = (action: 'install' | 'remove') => {
    setBusy(true);
    setError(false);
    void bridge.request({ action, id }).then(setValue, () => setError(true)).finally(() => setBusy(false));
  };
  return <RuntimeUsage value={value} busy={busy} error={error} task={task} />;
}

function RuntimeUsage({ value, busy, error, task }: { value: RuntimeStatus; busy: boolean; error: boolean; task: (action: 'install' | 'remove') => void }) {
  const t = useT();
  const size = new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: 1 }).format(value.bytes / 1_000_000);
  return <div className="difm-action-runtime">
    <span>{t('Runtime disk use')} · {t('{size} MB', { size })}</span>
    {value.installing && <span role="status">{t('Downloading runtime…')}</span>}
    {!value.supported && <span>{t('Runtime unavailable on this platform')}</span>}
    {value.supported && !value.installed && <button type="button" className="difm-button" disabled={busy || value.installing} onClick={() => task('install')}>
      {t('Install optional runtime')}
    </button>}
    {value.bytes > 0 && <button type="button" className="difm-button" disabled={busy || value.installing} onClick={() => task('remove')}>
      {t('Remove downloaded runtime')}
    </button>}
    {error && <span role="alert">{t('Could not change the downloaded runtime.')}</span>}
  </div>;
}

export function PluginRuntimeUsage({ id }: { id: string }) {
  const t = useT();
  if (id === 'browser-tab' || id === 'computer-use') return <RuntimeControls id={id} />;
  return <small className="difm-action-runtime">{t('Runtime disk use')} · {t('{size} MB', { size: '0' })}</small>;
}
