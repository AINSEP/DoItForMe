import type { ComputerActions } from '../ui-actions.ts';
import type { ExtensionUi } from '../ui.ts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { operationError, type ComputerApp, type ComputerUseAudit, type ComputerUseState } from '@difm/contracts';
import './computer-use.css';

function ComputerUseAuditList({ ui, rows, refresh, busy }: { rows: ComputerUseAudit[]; refresh: () => void; busy: boolean } & { ui: ExtensionUi }) {
  const { useFormats } = ui;
  const { t, date } = useFormats();
  return <section className="difm-computer-audit" aria-label={t('Computer use audit log')}>
    <div className="difm-computer-heading"><h3>{t('Audit log')}</h3>
      <button type="button" className="difm-button" disabled={busy} onClick={refresh}>{t('Refresh audit log')}</button></div>
    {rows.length ? <ol>{rows.map((row) => <li key={row.id}>
      {row.thumbnail ? <img src={row.thumbnail} alt={t('Window at the time of the request')} width="100" />
        : <span className="difm-computer-no-image">{t('No window capture')}</span>}
      <div><strong>{row.operation.replaceAll('_', ' ')}</strong> · {t(row.status)}
        {row.app && <p>{row.app}</p>}<time dateTime={new Date(row.at).toISOString()}>{date(row.at, { dateStyle: 'medium', timeStyle: 'short' })}</time></div>
    </li>)}</ol> : <p>{t('No computer operations recorded.')}</p>}
  </section>;
}

function AppGrants({ ui, apps, grants, choose }: { apps: ComputerApp[]; grants: string[]; choose: (ids: string[]) => void } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  return <fieldset className="difm-computer-apps">
    <legend>{t('Allowed apps for this session')}</legend>
    {apps.map(({ id, name }) => <label key={id}><input type="checkbox" checked={grants.includes(id)}
      disabled={grants.length >= 12 && !grants.includes(id)}
      onChange={({ currentTarget }) => choose(currentTarget.checked ? [...grants, id] : grants.filter((grant) => grant !== id))} /> {name}</label>)}
    {!apps.length && <p>{t('Open the apps you want to grant, then refresh the app list.')}</p>}
  </fieldset>;
}

function useComputerSettings(bridge: ComputerActions) {
  const [state, update] = useState<ComputerUseState>();
  const [apps, setApps] = useState<ComputerApp[]>([]);
  const [grants, choose] = useState<string[]>([]);
  const [audit, setAudit] = useState<ComputerUseAudit[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const computerSettingsReporter = (error: unknown) => setError(operationError({ error, fallback: 'The package operation could not finish.' }));
  useEffect(() => {
    let generation = 0;
    const read = () => {
      const current = ++generation;
      void bridge.run({ type: 'state' }).then((value) => { if (current === generation) update(value); })
        .catch((error: unknown) => { if (current === generation) computerSettingsReporter(error); });
    };
    read();
    const unsubscribe = bridge.onChanged({ listener: read });
    return () => { generation++; unsubscribe(); };
  }, [bridge]);
  const run = (work: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    void work().catch(computerSettingsReporter).finally(() => setBusy(false));
  };
  return { state, apps, grants, choose, audit, busy, error,
    refreshAudit: () => run(async () => setAudit(await bridge.run({ type: 'audit' }))),
    refreshApps: () => run(async () => { choose([]); setApps(await bridge.run({ type: 'apps' })); }),
    configure: (provider: string) => run(async () => { update(await bridge.run({ type: 'provider', provider })); choose([]); setApps([]); }),
    start: () => run(async () => { update(await bridge.run({ type: 'start', apps: grants })); choose([]); setApps([]); }),
    stop: () => { void bridge.run({ type: 'stop' }).then(update).catch(computerSettingsReporter); },
  };
}

function SessionSettings({ ui, model, state }: { model: ReturnType<typeof useComputerSettings>; state: ComputerUseState } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const implemented = state.providers.some(({ id, implemented }) => id === state.provider && implemented);
  if (!state.enabled) return <p>{t('Enable the bundled plugin to change settings or start computer control.')}</p>;
  if (!state.native) return <p>{t('Live computer control requires the macOS or Windows desktop app and its global Stop shortcut.')}</p>;
  if (!implemented) return <p>{t('The selected provider has no desktop adapter. Select a working provider to start a session.')}</p>;
  if (state.active) return <section>
    <p>{t('AI is controlling your computer. Stop with')} <kbd>{state.hotkey}</kbd>.</p>
    <p>{t('Allowed apps:')} {state.grants.map(({ name }) => name).join(', ')}</p>
    <button type="button" className="difm-button" onClick={model.stop}>{t('Stop')}</button>
  </section>;
  return <section>
    <button type="button" className="difm-button" disabled={model.busy} onClick={model.refreshApps}>{t('Refresh app list')}</button>
    <AppGrants ui={ui} apps={model.apps} grants={model.grants} choose={model.choose} />
    <button type="button" className="difm-button" disabled={model.busy || !model.grants.length} onClick={model.start}>{t('Start computer control')}</button>
  </section>;
}

function ComputerUseControls({ ui, useComputerSettingsHook = useComputerSettings, bridge }: { bridge: ComputerActions } & { ui: ExtensionUi; useComputerSettingsHook?: typeof useComputerSettings }) {
  const { useT } = ui;
  const t = useT();
  const model = useComputerSettingsHook(bridge);
  const { state, busy, error } = model;
  return <>
    {error && <p role="alert">{t(error)}</p>}
    {!state && !error && <p role="status">{t('Loading…')}</p>}
    {state && <>
      <label className="difm-computer-provider">{t('Provider')}
        <select value={state.provider} disabled={busy || !state.enabled}
          onChange={(event) => model.configure(event.currentTarget.value)}>
          {state.providers.map(({ id, label }) => <option key={id} value={id}>{t(label)}</option>)}
        </select>
      </label>
      {state.notice && <p role="status">{t(state.notice)}</p>}
      <SessionSettings ui={ui} model={model} state={state} />
      {state.mcpConfig && <details><summary>{t('External MCP configuration')}</summary>
        <p>{t('Use this configuration with an engine running on this computer. Refresh its configuration after restarting the desktop app.')}</p>
        <textarea aria-label={t('MCP configuration JSON')} rows={7} value={state.mcpConfig} readOnly />
      </details>}
      <ComputerUseAuditList ui={ui} rows={model.audit} refresh={model.refreshAudit} busy={busy} />
    </>}
  </>;
}

function SettingsDialog({ ui, children, onClose }: { children: ReactNode; onClose: () => void } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="difm-computer-dialog" aria-label={t('Computer Use settings')} onClose={onClose}>
    <ui.DialogX onClose={onClose} />
    <div className="difm-computer-heading"><h2>{t('Computer Use settings')}</h2></div>{children}
  </dialog>;
}

export function ComputerUseSettings({ ui, bridge }: { bridge: ComputerActions } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="difm-button" onClick={() => setOpen(true)}>{t('Computer Use settings')}</button>
    {open && <SettingsDialog ui={ui} onClose={() => setOpen(false)}><ComputerUseControls ui={ui} bridge={bridge} /></SettingsDialog>}
  </>;
}
