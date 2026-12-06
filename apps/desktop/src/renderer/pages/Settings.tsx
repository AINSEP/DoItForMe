import { agentControl } from '../page-publication.ts';
import { ActionModeSettings } from './action-modes/ActionModeSettings.tsx';
import { fastApiId, fastApiLabel } from '../../contracts/fast-api.ts';
import { invoke, readBridge } from '../bridge.ts';
import type { TrashBridge } from '../../contracts/trash.ts';
import { TrashSettings } from './Trash.tsx';
import { useEffect, useState } from 'react';
import type { GeminiToolState, GeminiToolStatus } from '../../contracts/gemini-tools.ts';
import { useT } from '@jini-ai/ui';
import { useFormats } from '../i18n/index.ts';
import { locales } from '../i18n/locales.ts';
import type { DesktopAgentSummary } from '../../contracts/bridge.ts';
import type { MessagingBridge } from '../../contracts/messaging.ts';
import { MessagingSettings } from './messaging/MessagingSettings.tsx';
import type { NotificationsBridge } from '../../contracts/notifications.ts';
import { NotificationSettings } from './notifications/NotificationSettings.tsx';
import type { useAgentInventory } from '../hooks/use-agent-inventory.ts';
import { Glyph, IconButton } from '../components/ShellChrome.tsx';
import { themeChoices, themeModes } from '../components/ThemePicker.tsx';
import { interfaceFont, type InterfaceFont } from '../../contracts/app-data.ts';
import type { useInterfacePreferences } from '../hooks/use-interface-preferences.ts';
import { InlinePageTabs } from './InlinePageTabs.tsx';
import type { AudioBridge } from '../../contracts/audio.ts';
import type { SecretsBridge } from '../../contracts/secrets.ts';
import { VoiceSettings } from '../audio/VoiceSettings.tsx';
import type { AudioState } from '../audio/use-audio-settings.ts';
import { EmptyState } from './PageLayout.tsx';
import type { BackupBridge } from '../../contracts/workspace-backup.ts';
import { WorkspaceSettings } from './workspace/WorkspaceSettings.tsx';
import './settings.css';

export interface SettingsProps extends ReturnType<typeof useInterfacePreferences> {
  inventory: AgentInventory;
  canScan: boolean;
  version: string | null;
  notifications?: NotificationsBridge;
  messaging?: MessagingBridge;
  audio?: AudioBridge;
  audioState?: AudioState;
  secrets?: SecretsBridge;
  backups?: BackupBridge;
  openSetup?: () => void;
  trash?: TrashBridge;
}

type AgentInventory = ReturnType<typeof useAgentInventory>;
type AgentSettingsProps = Pick<SettingsProps, 'inventory' | 'canScan'>;

function AgentCard({ agent }: { agent: DesktopAgentSummary }) {
  const t = useT();
  return (
    <article className="jini-agent-card difm-cli-card">
      <span className="jini-agent-card-icon" aria-hidden="true">{agent.name[0]}</span>
      <div className="jini-agent-card-body">
        <span className="jini-agent-card-name">
          <strong className="jini-agent-card-title">{agent.name}</strong>
        </span>
        {agent.version && <span className="jini-agent-card-meta">{agent.version}</span>}
        {!agent.supportsTools && <span className="jini-agent-card-meta">{t('No tools')}</span>}
      </div>
    </article>
  );
}

function geminiToolsDescription(t: ReturnType<typeof useT>, failed: boolean, state?: GeminiToolState) {
  if (failed) return t('Gemini tools were not connected.');
  switch (state) {
    case 'ready': return t('Gemini tools are connected');
    case 'conflict': return t('Disable other Antigravity MCP servers and hooks to connect Gemini tools.');
    case 'permissions': return t('Set Antigravity to Request Review and remove automatic command grants.');
    case 'unreadable': return t('Could not read Antigravity tool settings.');
    case 'setup-required': return t('One-time setup for the Antigravity CLI.');
    default: return t('Checking Gemini tool setup…');
  }
}

function GeminiToolsSettings() {
  const t = useT();
  const [status, setStatus] = useState<GeminiToolStatus>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => void invoke('agent.geminiToolsStatus', {}).then((next) => {
      if (active) setStatus(next);
    }).catch(() => { if (active) setFailed(true); });
    refresh();
    window.addEventListener('focus', refresh);
    return () => { active = false; window.removeEventListener('focus', refresh); };
  }, []);
  const setup = async () => {
    setBusy(true);
    setFailed(false);
    try { setStatus(await invoke('agent.setupGeminiTools', {})); }
    catch { setFailed(true); }
    finally { setBusy(false); }
  };
  const ready = status?.state === 'ready';
  const label = ready ? t('Gemini tools are connected') : t('Let Gemini use Do It For Me tools');
  const description = geminiToolsDescription(t, failed, status?.state);
  return <div className="jini-section-head difm-gemini-tools">
    <div><h3>{t('Gemini app tools')}</h3><p role="status">{description}</p></div>
    <IconButton icon={ready ? 'check-line' : 'link'} label={label}
      disabled={busy || !status?.canSetup || status.state !== 'setup-required'} onClick={() => void setup()} />
  </div>;
}

function CliInventory({ inventory: { agents: engines, loading, error, rescan }, canScan }: AgentSettingsProps) {
  const { t, number } = useFormats();
  const agents = engines.filter(({ id }) => id !== fastApiId);
  const notice = error ?? (!loading && agents.length === 0 ? t('No local agent CLIs detected.') : null);
  return (
    <div className="jini-settings-section difm-cli-inventory">
      <div className="jini-section-head">
        <div><h3>{t('Your CLIs ({count})', { count: number(agents.length) })}</h3><p>{t('Local agents available for your prompts.')}</p></div>
        <button className="difm-button" type="button" onClick={rescan} disabled={loading || !canScan}>
          <Glyph name="refresh-line" /> {t('Rescan PATH')}
        </button>
      </div>
      <p className="difm-cli-scope">{t('Detected on this computer.')}</p>
      {loading && <p role="status">{t('Scanning for local CLIs…')}</p>}
      {notice && <p role="status" className="difm-settings-note">{t(notice)}</p>}
      <div className="jini-agent-grid">{agents.map((agent) => <AgentCard key={agent.id} agent={agent} />)}</div>
      {agents.some(({ id }) => id === 'antigravity') && <GeminiToolsSettings />}
    </div>
  );
}

function ApiEngineSettings({ inventory }: Pick<AgentSettingsProps, 'inventory'>) {
  const t = useT();
  const api = readBridge({ win: window })?.apiKeys;
  const models = inventory.agents.find(({ id }) => id === fastApiId)?.models ?? [];
  return <div className="jini-settings-section difm-cli-inventory">
    <div className="jini-section-head">
      <div><h3>{fastApiLabel}</h3><p>{models.length ? t('Available in the assistant and schedule engine pickers.') : t('Save a provider key to enable the fast engine.')}</p></div>
      {api && <button className="difm-button" type="button" onClick={() => void api.open().catch(() => {})}>{t('API keys')}</button>}
    </div>
    {models.length > 0 && <ul>{models.map(({ id, label }) => <li key={id}>{label}</li>)}</ul>}
    {api && <a href="#/secrets">{t('Manage saved keys in Secrets')}</a>}
  </div>;
}

function AgentSettings(props: AgentSettingsProps) {
  const t = useT();
  const [local, setLocal] = useState(true);
  return (
    <div>
      <div className="jini-seg-control" role="group" aria-label={t('Execution mode')}>
        <button type="button" className={`jini-seg-btn${local ? ' active' : ''}`} aria-pressed={local} onClick={() => setLocal(true)}>{t('Local CLI')}</button>
        <button type="button" className={`jini-seg-btn${local ? '' : ' active'}`} aria-pressed={!local} onClick={() => setLocal(false)}>{t('BYOK')}</button>
      </div>
      {local ? <CliInventory {...props} /> : <ApiEngineSettings inventory={props.inventory} />}
    </div>
  );
}

function SettingsEmpty({ title, hint }: { title: string; hint?: string }) {
  return <div className="difm-card difm-settings-empty"><EmptyState title={title} {...(hint ? { hint } : {})} /></div>;
}

function SidebarOrderSettings({ change }: { change: SettingsProps['sidebar']['changeOrder'] }) {
  const t = useT();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const reset = async () => {
    if (!change) return;
    setBusy(true);
    setStatus('');
    const saved = await change({ action: 'reset' });
    setBusy(false);
    if (saved) setStatus(t('Sidebar order reset.'));
  };
  return <section className="difm-card difm-interface-row" aria-label={t('Sidebar order')}>
    <div><h3>{t('Sidebar order')}</h3><p>{t('Drag sections and pages in the sidebar to reorder them. This puts everything back in its original place.')}</p></div>
    <button className="difm-button" type="button" disabled={!change || busy} onClick={() => void reset()}>{t('Reset sidebar order')}</button>
    <span className="difm-visually-hidden" role="status">{status}</span>
  </section>;
}

function FontSettings({ font, choose }: { font: InterfaceFont; choose: SettingsProps['onFontChange'] }) {
  const t = useT();
  return <details className="difm-card difm-font-settings">
    <summary>{t('Experimental')}</summary>
    <div className="difm-interface-row">
      <div><h3>{t('Interface font')}</h3><p>{t('Compare the two interface fonts. Saved on this computer only.')}</p></div>
      <div className="jini-seg-control" role="group" aria-label={t('Interface font')}>
        {interfaceFont.options.map((id) => <button type="button" key={id} className={`jini-seg-btn${font === id ? ' active' : ''}`}
          aria-pressed={font === id} onClick={() => choose(id)}>{t(id === 'inter' ? 'Inter' : 'Geist')}</button>)}
      </div>
    </div>
  </details>;
}

function InterfaceSettings({ preferences, changePreference, onThemeChange, onFontChange, sidebar }: Pick<SettingsProps,
  'preferences' | 'changePreference' | 'onThemeChange' | 'onFontChange' | 'sidebar'>) {
  const t = useT();
  return (
    <div className="difm-interface-settings">
      <section className="difm-card difm-interface-row" aria-label={t('Appearance')}>
        <div><h3>{t('Color scheme')}</h3><p>{t('Choose how Do It For Me looks on this computer.')}</p></div>
        <div className="jini-seg-control" role="group" aria-label={t('Color scheme')}>
          {themeModes.map((id) => {
            const { label, icon } = themeChoices[id];
            const active = preferences.theme === id;
            return <button type="button" key={id} className={`jini-seg-btn${active ? ' active' : ''}`} aria-pressed={active}
              onClick={() => onThemeChange(id)}><Glyph name={icon} />{t(label)}</button>;
          })}
        </div>
      </section>
      <label className="difm-card difm-interface-row">
        <span><strong>{t('Wrap tabs instead of scrolling')}</strong>
          <span className="difm-interface-hint">{t('On narrow screens, tabs wrap to stay visible.')}</span></span>
        <input type="checkbox" role="switch" {...agentControl('settings-wrap-tabs', t('Wrap tabs instead of scrolling'))} checked={preferences.wrapTabs}
          onChange={(event) => changePreference({ name: 'wrapTabs', value: event.currentTarget.checked })} />
      </label>
      <SidebarOrderSettings change={sidebar.changeOrder} />
      <FontSettings font={preferences.font} choose={onFontChange} />
    </div>
  );
}

const agentPluginModes = [
  { id: 'auto', label: 'Automatic', icon: 'flashlight-line' },
  { id: 'ask', label: 'Ask first', icon: 'question-line' },
  { id: 'off', label: 'Off', icon: 'forbid-line' },
] as const;

function AgentPluginSettings({ mode, onChange }: { mode: SettingsProps['preferences']['agentPlugins']; onChange: SettingsProps['onAgentPluginsChange'] }) {
  const t = useT();
  const selected = mode ?? 'auto';
  return (
    <section className="difm-card difm-interface-row" aria-label={t('Agent Plugin guidance')}>
      <div><h3>{t('Agent Plugin guidance')}</h3><p>{t('Load the matching Agent Plugin\'s guidance when a request fits it, such as designing screens, making slides or generating images.')}</p></div>
      <div className="jini-seg-control" role="group" aria-label={t('Agent Plugin guidance')}>
        {agentPluginModes.map(({ id, label, icon }) => (
          <button type="button" key={id} className={`jini-seg-btn${selected === id ? ' active' : ''}`} aria-pressed={selected === id}
            onClick={() => onChange(id)}><Glyph name={icon} />{t(label)}</button>
        ))}
      </div>
    </section>
  );
}

function LanguageSettings({ selected, onSelect }: {
  selected: SettingsProps['preferences']['locale']; onSelect: SettingsProps['onLocaleChange'];
}) {
  const t = useT();
  const choices = { system: t('System language'), ...locales };
  return <fieldset className="difm-card difm-language-settings">
    <legend>{t('Interface language')}</legend>
    <p>{t('Choose the language used throughout Do It For Me.')}</p>
    <div className="jini-settings-language-grid">
      {(Object.keys(choices) as (keyof typeof choices)[]).map((code) => <label key={code}
        className={`jini-settings-language-tile${selected === code ? ' active' : ''}`}>
        <input type="radio" name="difm-language" value={code} checked={selected === code} onChange={() => onSelect(code)} />
        <span className="jini-settings-language-tile-text" lang={code === 'system' ? undefined : code}>
          <span className="jini-settings-language-tile-title">{choices[code]}</span>
          {code !== 'system' && <span className="jini-settings-language-tile-code">{code}</span>}
        </span>
        {selected === code && <Glyph name="check-line" />}
      </label>)}
    </div>
  </fieldset>;
}

const settingsGroups = [
  { label: 'Assistant', ids: ['execution', 'action-modes', 'instructions', 'memory'] },
  { label: 'Talk and notify', ids: ['voice', 'messaging', 'notifications'] },
  { label: 'App', ids: ['interface', 'language', 'workspace'] },
  { label: 'About', ids: ['privacy', 'about'] },
] as const;

export function Settings({ inventory, canScan, version, notifications, messaging, audio, audioState, secrets, backups, openSetup, trash, ...appearance }: SettingsProps) {
  const t = useT();
  return <InlinePageTabs route="settings" label={t('Settings sections')} kicker={t('Settings')} groups={settingsGroups} tabs={[
    { id: 'execution', label: t('AI agent'), subtitle: t('Choose Local CLI or BYOK.'), icon: <Glyph name="robot-2-line" />, panel: <AgentSettings inventory={inventory} canScan={canScan} /> },
    { id: 'action-modes', label: t('How the AI can act'), icon: <Glyph name="shield-check-line" />, panel: <><AgentPluginSettings mode={appearance.preferences.agentPlugins} onChange={appearance.onAgentPluginsChange} /><ActionModeSettings /></> },
    { id: 'instructions', label: t('Instructions'), icon: <Glyph name="file-list-3-line" />, panel: <SettingsEmpty title={t('No custom instructions')} /> },
    { id: 'notifications', label: t('Notifications'), icon: <Glyph name="notification-3-line" />, panel: <NotificationSettings bridge={notifications} /> },
    { id: 'voice', label: t('Voice'), icon: <Glyph name="mic-line" />,
      panel: <VoiceSettings bridge={audio} state={audioState} secrets={secrets} /> },
    { id: 'messaging', label: t('Messaging'), icon: <Glyph name="chat-3-line" />, panel: <MessagingSettings bridge={messaging} /> },
    { id: 'privacy', label: t('Privacy'), icon: <Glyph name="lock-line" />,
      panel: <SettingsEmpty title={t('Local transcripts')} hint={t('Do It For Me saves your chat transcripts on this computer.')} /> },
    { id: 'language', label: t('Language'), icon: <Glyph name="global-line" />,
      panel: <LanguageSettings selected={appearance.preferences.locale} onSelect={appearance.onLocaleChange} /> },
    { id: 'interface', label: t('User Interface'), subtitle: t('How controls behave for you.'), icon: <Glyph name="window-line" />, panel: <InterfaceSettings {...appearance} /> },
    { id: 'memory', label: t('Memory'), icon: <Glyph name="time-line" />, panel: <SettingsEmpty title={t('No saved memories')} /> },
    { id: 'workspace', label: t('Workspace'), icon: <Glyph name="layout-top-line" />, panel: <><WorkspaceSettings backups={backups} openSetup={openSetup} /><TrashSettings bridge={trash} /></> },
    { id: 'about', label: t('Info'), icon: <Glyph name="information-line" />,
      panel: <SettingsEmpty title={t('Do It For Me')} hint={version ? t('Version {version}', { version }) : undefined} /> },
  ]} />;
}
