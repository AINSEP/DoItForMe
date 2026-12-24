import { actionableFailure } from '../failures.ts';
import type { ActionModeActions } from '../ui-actions.ts';
import type { ExtensionUi } from '../ui.ts';
import { useState, type FormEvent } from 'react';
import { actionModes, type ActionChoice, type ActionMode, type ActionModeState } from '@difm/contracts';
import { ComputerUseSettings } from '../agent-plugins/ComputerUseSettings.tsx';
import { modeCopy } from './copy.ts';
import { AinsepSettings } from './AinsepSettings.tsx';
import { Permissions, PluginPermissions } from './Permissions.tsx';
import { PluginToolFields, usePluginChoices } from './PluginToolFields.tsx';
import { RuntimeControls } from './RuntimeControls.tsx';
import { readModeState, useActionData } from './use-action-modes.ts';
import './action-modes.css';

type PluginChoice = ReturnType<typeof usePluginChoices>[number];

/** A plugin target is stored by its ID; the person knows it by its name. */
function PluginName({ ui, plugin }: { plugin: PluginChoice } & { ui: ExtensionUi }) {
  const { usePluginText } = ui;
  const t = usePluginText(plugin.i18n);
  return t(plugin.contributions?.displayName ?? plugin.name);
}

function RouteResult({ ui, choice, plugins }: { choice: ActionChoice; plugins: PluginChoice[] } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const chosen = choice.mode === 'plugin' ? plugins.find((plugin) => plugin.id === choice.target) : undefined;
  return <p role="status">{t(modeCopy[choice.mode].title)} · {chosen ? <PluginName ui={ui} plugin={chosen} /> : choice.target} · {t(choice.permission === 'allowed' ? 'Permission saved' : 'Permission needed')}</p>;
}

export function RoutePreview({ ui, bridge, usePluginChoicesHook = usePluginChoices }: {
  bridge: ActionModeActions; usePluginChoicesHook?: typeof usePluginChoices;
} & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const [choice, setChoice] = useState<ActionChoice | null>();
  const [error, setError] = useState(false);
  // One preview at a time, so an older answer never replaces a newer one.
  const [busy, setBusy] = useState(false);
  const plugins = usePluginChoicesHook({ ui });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const site = String(data.get('site')).trim();
    const app = String(data.get('app')).trim();
    const id = String(data.get('plugin') ?? '');
    const tool = String(data.get('tool') ?? '');
    setError(false);
    setChoice(undefined);
    setBusy(true);
    void bridge.run({ action: 'preview', input: {
      site: site || undefined, app: app || undefined, ...(id && tool ? { plugin: { id, tool } } : {}),
    } }).then(setChoice, () => setError(true)).finally(() => setBusy(false));
  };
  return <section className="difm-card difm-action-card">
    <h3>{t('Preview an action mode')}</h3>
    <p>{t(plugins.length ? 'Enter a site or app, or pick a plugin and one of its tools.' : 'Enter a site or app.')}</p>
    <form className="difm-action-fields" onSubmit={submit}>
      <label>{t('Website origin')}<input name="site" type="url" maxLength={250} /></label>
      <label>{t('Application name')}<input name="app" maxLength={250} /></label>
      <PluginToolFields ui={ui} plugins={plugins} />
      <button className="difm-button" type="submit" disabled={busy}>{t('Preview')}</button>
    </form>
    {error && <p role="alert">{t(plugins.length ? 'Enter a site, app, or plugin with a tool.' : 'Enter a site or app.')}</p>}
    {choice === null && <p role="status">{t('No action mode is available for this target.')}</p>}
    {choice && <RouteResult ui={ui} choice={choice} plugins={plugins} />}
  </section>;
}

type Update = (operation: Promise<ActionModeState>) => void;
function ModeCard({ ui, mode, state, bridge, update, toggle }: { mode: ActionMode; state: ActionModeState; bridge: ActionModeActions; update: Update; toggle: (mode: ActionMode, enabled: boolean) => void } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const computer = mode === 'computer' ? ui.readBridge()?.computerUse : undefined;
  const { title, example } = modeCopy[mode];
  const change = (target: string, allowed: boolean) => update(bridge.run({ action: 'permission', mode, target, allowed }));
  return <section className="difm-card difm-action-card" aria-label={t(title)}>
    <label className="difm-action-heading"><span>{t(title)}</span>
      <input type="checkbox" role="switch" checked={state.enabled[mode]} onChange={({ currentTarget }) => toggle(mode, currentTarget.checked)} />
    </label>
    <p>{t(example)}</p>
    {mode === 'browser-tab' && <p>{state.active[mode]
      ? t('Chrome extension connected to {site}', { site: state.active[mode] })
      : t('Open a website in Chrome, choose Share this tab in the Do It For Me extension, then approve in Do It For Me.')}</p>}
    {mode === 'plugin'
      ? <PluginPermissions ui={ui} values={state.permissions[mode]} change={change} />
      : <Permissions ui={ui} mode={mode} values={state.permissions[mode]} change={change} />}
    {computer && <><RuntimeControls ui={ui} id="computer-use" /><ComputerUseSettings ui={ui} bridge={computer} /></>}
  </section>;
}

export function ActionModeSettings({ ui, useActionDataHook = useActionData }: { ui: ExtensionUi; useActionDataHook?: typeof useActionData }) {
  const { useT } = ui;
  const t = useT();
  const bridge = ui.readBridge()?.actionModes;
  const { value, setValue, failed, retry } = useActionDataHook(bridge, readModeState);
  const [error, setError] = useState(false);
  if (!bridge) return <p role="alert">{t('Action mode settings are unavailable.')}</p>;
  if (failed) return <><p role="alert">{t('Action mode settings are unavailable.')}</p>
    <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button></>;
  if (!value) return <p role="status">{t('Loading action modes…')}</p>;
  const update: Update = (work) => {
    setError(false);
    void work.then(setValue, () => setError(true));
  };
  const toggle = (mode: ActionMode, enabled: boolean) => update(bridge.run({ action: 'toggle', mode, enabled }).then((state) => {
    if (enabled && mode === 'computer') void bridge.run({ action: 'install', id: 'computer-use' }).catch((error: unknown) => { if (actionableFailure(error)) setError(true); });
    return state;
  }));
  return <div className="difm-action-settings">
    {error && <p role="alert">{t('Could not save action mode settings.')}</p>}
    <AinsepSettings ui={ui} />
    <section className="difm-card difm-action-card">
      <label className="difm-action-heading"><span>{t('Claude in Chrome for Claude Code')}</span>
        <input type="checkbox" role="switch" checked={value.chromeIntegration.claude}
          onChange={({ currentTarget }) => update(bridge.run({ action: 'chromeIntegration', enabled: currentTarget.checked }))} />
      </label>
      <p>{t('Changes apply to the next Claude Code run. Connect the Claude in Chrome extension from Claude Code with /chrome.')}</p>
    </section>
    {actionModes.map((mode) =>
      <ModeCard ui={ui} key={mode} mode={mode} state={value} bridge={bridge} update={update} toggle={toggle} />)}
    <RoutePreview ui={ui} bridge={bridge} />
  </div>;
}
