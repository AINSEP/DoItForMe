import { useState, type FormEvent } from 'react';
import { useT } from '@jini-ai/ui';
import { actionModes, type ActionChoice, type ActionMode, type ActionModesBridge, type ActionModeState } from '../../../contracts/action-modes.ts';
import { ComputerUseSettings } from '../agent-plugins/ComputerUseSettings.tsx';
import { readBridge } from '../../bridge.ts';
import { modeCopy } from './copy.ts';
import { RuntimeControls } from './RuntimeControls.tsx';
import { actionBridge, readModeState, useActionData } from './use-action-modes.ts';
import './action-modes.css';

function Permissions({ mode, values, change }: { mode: ActionMode; values: string[]; change: (target: string, allowed: boolean) => void }) {
  const t = useT();
  const browser = mode === 'browser-tab' || mode === 'isolated-browser';
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const target = String(new FormData(event.currentTarget).get('target')).trim();
    if (target) change(target, true);
    event.currentTarget.reset();
  };
  return <div>
    <h4>{t(browser ? 'Allowed sites' : 'Allowed apps')}</h4>
    {values.length ? <ul className="difm-action-permissions">{values.map((target) => <li key={target}>
      <span>{target}</span><button className="difm-button" type="button" aria-label={t('Revoke access to {target}', { target })} onClick={() => change(target, false)}>{t('Revoke')}</button>
    </li>)}</ul> : <p>{t('No permissions saved.')}</p>}
    {(mode === 'plugin' || mode === 'isolated-browser') && <form className="difm-action-fields" onSubmit={submit}>
      <label>{t(browser ? 'Website origin' : 'Plugin or integration ID')}
        <input name="target" type={browser ? 'url' : 'text'} placeholder={browser ? t('https://example.com') : undefined} maxLength={250} required />
      </label><button className="difm-button" type="submit">{t(browser ? 'Allow site' : 'Allow app')}</button>
    </form>}
  </div>;
}

function RoutePreview({ bridge }: { bridge: ActionModesBridge }) {
  const t = useT();
  const [choice, setChoice] = useState<ActionChoice | null>();
  const [error, setError] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const site = String(data.get('site')).trim();
    const app = String(data.get('app')).trim();
    const id = String(data.get('plugin')).trim();
    const tool = String(data.get('tool')).trim();
    setError(false);
    setChoice(undefined);
    void bridge.request({ action: 'preview', input: {
      site: site || undefined, app: app || undefined, ...(id && tool ? { plugin: { id, tool } } : {}),
    } }).then(setChoice, () => setError(true));
  };
  return <section className="difm-card difm-action-card">
    <h3>{t('Preview an action mode')}</h3>
    <p>{t('Enter a site or app. Include a plugin and tool when you know which integration can do the work.')}</p>
    <form className="difm-action-fields" onSubmit={submit}>
      <label>{t('Website origin')}<input name="site" type="url" maxLength={250} /></label>
      <label>{t('Application name')}<input name="app" maxLength={250} /></label>
      <label>{t('Plugin or integration ID')}<input name="plugin" maxLength={250} /></label>
      <label>{t('Tool name')}<input name="tool" maxLength={250} /></label>
      <button className="difm-button" type="submit">{t('Preview')}</button>
    </form>
    {error && <p role="alert">{t('Enter a site, app, or plugin with a tool.')}</p>}
    {choice === null && <p role="status">{t('No action mode is available for this target.')}</p>}
    {choice && <p role="status">{t(modeCopy[choice.mode].title)} · {choice.target} · {t(choice.permission === 'allowed' ? 'Permission saved' : 'Permission needed')}</p>}
  </section>;
}

type Update = (operation: Promise<ActionModeState>) => void;
function ModeCard({ mode, state, bridge, update, toggle }: { mode: ActionMode; state: ActionModeState; bridge: ActionModesBridge; update: Update; toggle: (mode: ActionMode, enabled: boolean) => void }) {
  const t = useT();
  const computer = mode === 'computer' ? readBridge({ win: window })?.computerUse : undefined;
  const { title, example } = modeCopy[mode];
  return <section className="difm-card difm-action-card" aria-label={t(title)}>
    <label className="difm-action-heading"><span>{t(title)}</span>
      <input type="checkbox" role="switch" checked={state.enabled[mode]} onChange={({ currentTarget }) => toggle(mode, currentTarget.checked)} />
    </label>
    <p>{t(example)}</p>
    <Permissions mode={mode} values={state.permissions[mode]} change={(target, allowed) => update(bridge.request({ action: 'permission', mode, target, allowed }))} />
    {mode === 'browser-tab' && <p>{t('Share a tab from the Chrome companion to grant access.')}</p>}
    {mode === 'isolated-browser' && <RuntimeControls id="browser-tab" />}
    {computer && <><RuntimeControls id="computer-use" /><ComputerUseSettings bridge={computer} /></>}
  </section>;
}

export function ActionModeSettings() {
  const t = useT();
  const bridge = actionBridge();
  const { value, setValue, failed } = useActionData(bridge, readModeState);
  const [error, setError] = useState(false);
  if (!bridge || failed) return <p role="alert">{t('Action mode settings are unavailable.')}</p>;
  if (!value) return <p role="status">{t('Loading action modes…')}</p>;
  const update: Update = (work) => {
    setError(false);
    void work.then(setValue, () => setError(true));
  };
  const toggle = (mode: ActionMode, enabled: boolean) => update(bridge.request({ action: 'toggle', mode, enabled }).then(async (state) => {
    if (enabled && (mode === 'isolated-browser' || mode === 'computer')) {
      const id = mode === 'isolated-browser' ? 'browser-tab' : 'computer-use';
      await bridge.request({ action: 'install', id });
    }
    return state;
  }));
  return <div className="difm-action-settings">
    {error && <p role="alert">{t('Could not save action mode settings.')}</p>}
    {actionModes.map((mode) => <ModeCard key={mode} mode={mode} state={value} bridge={bridge} update={update} toggle={toggle} />)}
    <section className="difm-card difm-action-card">
      <label className="difm-action-fields">{t('Preferred browser provider')}
        <select value={value.browser} onChange={({ currentTarget }) => {
          if (currentTarget.value === 'browser-tab' || currentTarget.value === 'isolated-browser') {
            update(bridge.request({ action: 'browser', mode: currentTarget.value }));
          }
        }}>
          <option value="browser-tab">{t('Browser tab')}</option>
          <option value="isolated-browser">{t('Isolated browser')}</option>
        </select>
      </label>
    </section>
    <RoutePreview bridge={bridge} />
  </div>;
}
