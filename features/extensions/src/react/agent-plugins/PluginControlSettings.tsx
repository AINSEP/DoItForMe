import { operationError } from '@difm/contracts';
import type { PackageActions } from '../ui-actions.ts';
import type { ExtensionUi } from '../ui.ts';
import { useEffect, useId, useRef, useState } from 'react';
import type { PluginControlConnection } from '@difm/contracts';
import type { PluginContributions } from '@difm/contracts';

type Declaration = NonNullable<PluginContributions['scopedControls']>;
type Props = { id: string; enabled: boolean; controls: Declaration; bridge: PackageActions };

function useSettingsAction() {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (action: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (error) { setError(operationError({ error, fallback: 'The package operation could not finish.' })); }
    finally { pending.current = false; setBusy(false); }
  };
  return { busy, error, run };
}

function ConnectionForm({ ui, useSettingsActionHook = useSettingsAction, id, enabled, controls, bridge, connection, onChange }: Props & {
  connection: PluginControlConnection | null; onChange: (connection: PluginControlConnection | null) => void;
} & { ui: ExtensionUi; useSettingsActionHook?: typeof useSettingsAction }) {
  const { useT } = ui;
  const t = useT();
  const { busy, error, run } = useSettingsActionHook();
  const disabled = busy || !enabled;
  const [endpoint, setEndpoint] = useState(connection?.endpoint ?? '');
  const token = useRef<HTMLInputElement>(null);
  const tokenId = useId();
  const connect = async () => {
    const value = token.current?.value.trim() ?? '';
    if (token.current) token.current.value = '';
    onChange(await bridge.runControlSettings({ type: 'connect', id, connectionId: connection?.connectionId ?? null, endpoint, token: value }));
  };
  return <form className="difm-plugin-control-form" onSubmit={(event) => { event.preventDefault(); void run(connect); }}>
    <label>{controls.endpointLabel}<input type="url" required maxLength={2048} value={endpoint} disabled={disabled}
      onChange={({ currentTarget }) => setEndpoint(currentTarget.value)} autoComplete="off" /></label>
    <div className="difm-secret-field">
      <label htmlFor={tokenId}>{controls.tokenLabel}</label>
      <ui.VaultSecretInput id={tokenId} ref={token} name="token" label={controls.tokenLabel} required maxLength={8192} disabled={disabled}
        toggleLabels={{ show: t('Show secret value'), hide: t('Hide secret value') }} />
    </div>
    {connection && <p>{t('Connected to')} <strong>{connection.endpoint}</strong>{t('. Replacing this connection clears its earlier approvals.')}</p>}
    <div className="difm-plugin-control-buttons">
      <button type="submit" className="difm-button is-primary" disabled={disabled}>{connection ? t('Replace connection') : t('Connect')}</button>
      {connection && <button type="button" className="difm-button" disabled={busy} onClick={() => void run(async () => {
        await bridge.runControlSettings({ type: 'disconnect', id, connectionId: connection.connectionId });
        onChange(null);
      })}>{t('Disconnect')}</button>}
    </div>
    {busy && <p role="status">{t('Updating connection…')}</p>}
    {error && <p role="alert">{error}</p>}
  </form>;
}

export function PluginControlSettings({ ui, ...props }: Props & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const { id, bridge, controls, enabled } = props;
  const [connection, setConnection] = useState<PluginControlConnection | null>();
  const [error, setError] = useState('');
  useEffect(() => {
    let mounted = true;
    void bridge.runControlSettings({ type: 'get', id }).then((value) => { if (mounted) setConnection(value); })
      .catch((error: unknown) => { if (mounted) setError(operationError({ error, fallback: 'The package operation could not finish.' })); });
    return () => { mounted = false; };
  }, [id, bridge]);
  return <div className="difm-plugin-layer difm-plugin-control-settings">
    <p>{controls.instructions}</p>
    {!enabled && <p>{t('Enable the plugin to connect it.')}</p>}
    {error && <p role="alert">{error}</p>}
    {connection === undefined && !error && <p role="status">{t('Loading connection…')}</p>}
    {connection !== undefined && <ConnectionForm ui={ui} key={`connection-${connection?.connectionId ?? 'disconnected'}`} {...props} connection={connection} onChange={setConnection} />}
  </div>;
}
