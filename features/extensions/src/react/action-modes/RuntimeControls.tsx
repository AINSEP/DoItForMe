import type { ExtensionUi } from '../ui.ts';
import { useCallback, useState } from 'react';
import type { RuntimeId, RuntimeStatus } from '@difm/contracts';
import { useActionData } from './use-action-modes.ts';

export function RuntimeControls({ ui, useActionDataHook = useActionData, id }: { id: RuntimeId } & { ui: ExtensionUi; useActionDataHook?: typeof useActionData }) {
  const { useT } = ui;
  const t = useT();
  const bridge = ui.readBridge()?.actionModes;
  const read = useCallback((port: NonNullable<typeof bridge>) => port.run({ action: 'runtime', id }), [id]);
  const { value, setValue, failed, retry } = useActionDataHook(bridge, read);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!bridge || !value) return failed ? <><p role="alert">{t('Could not load runtime details.')}</p>
    <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button></> : null;
  const task = (action: 'install' | 'remove') => {
    setBusy(true);
    setError(false);
    void bridge.run({ action, id }).then(setValue, () => setError(true)).finally(() => setBusy(false));
  };
  return <RuntimeUsage ui={ui} value={value} busy={busy} error={error} task={task} />;
}

function RuntimeUsage({ ui, value, busy, error, task }: { value: RuntimeStatus; busy: boolean; error: boolean; task: (action: 'install' | 'remove') => void } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const size = new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: 1 }).format(value.bytes / 1_000_000);
  return <div className="difm-action-runtime">
    {value.bytes > 0 && <span>{t('Runtime disk use')} · {t('{size} MB', { size })}</span>}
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

export function PluginRuntimeUsage({ ui, id }: { id: string } & { ui: ExtensionUi }) {
  if (id === 'computer-use') return <RuntimeControls ui={ui} id={id} />;
  return null;
}
