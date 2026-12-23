import { operationError } from '@difm/contracts';
import type { PackageActions } from '../ui-actions.ts';
import type { ExtensionUi } from '../ui.ts';
import { useEffect, useId, useRef, useState } from 'react';
import type { PluginControlConnection, PluginControlInventory } from '@difm/contracts';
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
    {connection && <p>{t('Connected to')} <strong>{connection.endpoint}</strong>{t('. Replacing this connection clears its control grants and first-use approvals.')}</p>}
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

function GrantPage({ ui, useSettingsActionHook = useSettingsAction, id, bridge, controls, connectionId }: Pick<Props, 'id' | 'bridge' | 'controls'> & { connectionId: string } & { ui: ExtensionUi; useSettingsActionHook?: typeof useSettingsAction }) {
  const { useT } = ui;
  const t = useT();
  const { busy, error, run } = useSettingsActionHook();
  const [page, setPage] = useState<PluginControlInventory>();
  const [history, setHistory] = useState([0]);
  const [saved, setSaved] = useState('');
  const load = (offsets: number[]) => void run(async () => {
    setSaved('');
    const result = await bridge.runControlSettings({ type: 'inventory', id, connectionId, offset: offsets.at(-1)! });
    setPage(result);
    setHistory(offsets);
  });
  const update = (scope: PluginControlInventory['options'][number], granted: boolean) => void run(async () => {
    setSaved('');
    const { kind, id: target } = scope;
    await bridge.runControlSettings({ type: 'grant', id, connectionId, scope: { kind, id: target }, granted });
    setPage((current) => current && { ...current, options: current.options.map((option) =>
      option.kind === kind && option.id === target ? { ...option, granted } : option) });
    setSaved(granted ? 'Grant saved.' : 'Grant removed.');
  });
  return <section className="difm-plugin-control-grants" aria-label={t('Control grants')} aria-busy={busy}>
    <h3>{t('Control grants')}</h3>
    <p>{t('Grant access to individual targets or all eligible targets in a group. Each target needs approval on its first use.')}</p>
    <div className="difm-plugin-control-buttons">
      <button type="button" className="difm-button" disabled={busy} onClick={() => load([0])}>{page ? t('Refresh grants') : t('Load grants')}</button>
      {page && <GrantPager ui={ui} busy={busy} history={history} nextOffset={page.nextOffset} load={load} />}
    </div>
    {busy && <p role="status">{t('Updating grants…')}</p>}
    {saved && <p role="status">{saved}</p>}
    {error && <p role="alert">{error}</p>}
    {page?.options.length === 0 && <p>{t('No control targets were found on this page.')}</p>}
    <GrantGroups page={page} controls={controls} busy={busy} update={update} />
  </section>;
}

function GrantPager({ ui, busy, history, nextOffset, load }: {
  ui: ExtensionUi; busy: boolean; history: number[]; nextOffset: number | null; load(offsets: number[]): void;
}) {
  const t = ui.useT();
  return <>
    <button type="button" className="difm-button" disabled={busy || history.length < 2} onClick={() => load(history.slice(0, -1))}>{t('Previous')}</button>
    <button type="button" className="difm-button" disabled={busy || nextOffset === null}
      onClick={() => { if (nextOffset !== null) load([...history, nextOffset]); }}>{t('Next')}</button>
  </>;
}

function GrantGroups({ page, controls, busy, update }: {
  page?: PluginControlInventory; controls: Props['controls']; busy: boolean;
  update(scope: PluginControlInventory['options'][number], granted: boolean): void;
}) {
  const groups = [{ kind: 'collection', label: controls.collectionsLabel }, { kind: 'resource', label: controls.resourcesLabel }];
  return <>
      {groups.map(({ kind, label }) => {
      const options = page?.options.filter((option) => option.kind === kind);
      return options?.length ? <fieldset key={kind} disabled={busy}><legend>{label}</legend>
        {options.map((scope) => <label key={scope.id}><input type="checkbox" checked={scope.granted}
          onChange={({ currentTarget }) => update(scope, currentTarget.checked)} />
          <span>{scope.label}{scope.detail && <small>{scope.detail}</small>}</span></label>)}
      </fieldset> : null;
    })}
  </>;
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
    {!enabled && <p>{t('Enable the plugin to connect and manage control grants.')}</p>}
    {error && <p role="alert">{error}</p>}
    {connection === undefined && !error && <p role="status">{t('Loading connection…')}</p>}
    {connection !== undefined && <ConnectionForm ui={ui} key={`connection-${connection?.connectionId ?? 'disconnected'}`} {...props} connection={connection} onChange={setConnection} />}
    {connection && enabled && <GrantPage ui={ui} key={`grants-${connection.connectionId}`} id={id} bridge={bridge} controls={controls} connectionId={connection.connectionId} />}
  </div>;
}
