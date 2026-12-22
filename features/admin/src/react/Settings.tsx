import type { AdminUi } from './ports.ts';
import { useState, type ReactNode } from 'react';
import { WorkspaceSettings, type BackupControls } from './WorkspaceSettings.tsx';
import type { SettingsContribution, SidebarRequest } from '@difm/contracts';
import './settings.css';

export type InterfaceFont = 'inter' | 'geist';
type Preferences = {
  locale: 'system' | 'en' | 'es'; theme: 'system' | 'light' | 'dark'; font: InterfaceFont;
  aiErrorDetails?: boolean; wrapTabs: boolean; hideAssistantButton: boolean; agentPlugins?: 'auto' | 'ask' | 'off';
};
export type SettingsSection = { id: string; label: string; subtitle?: string; icon?: ReactNode; panel: ReactNode };

export interface SettingsProps {
  preferences: Preferences;
  changePreference: (input: { name: 'wrapTabs' | 'aiErrorDetails'; value: boolean }) => unknown;
  onFontChange: (font: InterfaceFont) => void;
  onThemeChange: (theme: Preferences['theme']) => void;
  onLocaleChange: (locale: Preferences['locale']) => void;
  onAgentPluginsChange: (mode: NonNullable<Preferences['agentPlugins']>) => void;
  sidebar: { changeOrder?: (request: SidebarRequest) => Promise<boolean> };
  version: string | null;
  execution: SettingsSection;
  sections: readonly SettingsContribution<SettingsSection>[];
  backups?: BackupControls;
  openSetup?: () => void;
  workspaceExtra?: ReactNode;
}
const fonts = ['inter', 'geist'] as const;

function SettingsEmpty({ ui, title, hint, link }: { title: string; hint?: string; link?: { href: string; label: string } } & { ui: AdminUi }) {
  const { EmptyState } = ui;
  return <div className="difm-card difm-settings-empty"><EmptyState title={title} {...(hint ? { hint } : {})} />{link && <a href={link.href}>{link.label}</a>}</div>;
}

function SidebarOrderSettings({ ui, change }: { change: SettingsProps['sidebar']['changeOrder'] } & { ui: AdminUi }) {
  const { useT } = ui;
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

function FontSettings({ ui, font, choose }: { font: InterfaceFont; choose: SettingsProps['onFontChange'] } & { ui: AdminUi }) {
  const { useT } = ui;
  const t = useT();
  return <details className="difm-card difm-font-settings">
    <summary>{t('Experimental')}</summary>
    <div className="difm-interface-row">
      <div><h3>{t('Interface font')}</h3><p>{t('Compare the two interface fonts. Saved on this computer only.')}</p></div>
      <div className="jini-seg-control" role="group" aria-label={t('Interface font')}>
        {fonts.map((id) => <button type="button" key={id} className={`jini-seg-btn${font === id ? ' active' : ''}`}
          aria-pressed={font === id} onClick={() => choose(id)}>{t(id === 'inter' ? 'Inter' : 'Geist')}</button>)}
      </div>
    </div>
  </details>;
}

function InterfaceSettings({ ui, preferences, changePreference, onThemeChange, onFontChange, sidebar }: Pick<SettingsProps,
  'preferences' | 'changePreference' | 'onThemeChange' | 'onFontChange' | 'sidebar'> & { ui: AdminUi }) {
  const { useT, Glyph, themeModes, themeChoices, agentControl } = ui;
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
      <SidebarOrderSettings ui={ui} change={sidebar.changeOrder} />
      <FontSettings ui={ui} font={preferences.font} choose={onFontChange} />
    </div>
  );
}

const agentPluginModes = [
  { id: 'auto', label: 'Automatic', icon: 'flashlight-line' },
  { id: 'ask', label: 'Ask first', icon: 'question-line' },
  { id: 'off', label: 'Off', icon: 'forbid-line' },
] as const;

function AgentPluginSettings({ ui, mode, onChange }: { mode: SettingsProps['preferences']['agentPlugins']; onChange: SettingsProps['onAgentPluginsChange'] } & { ui: AdminUi }) {
  const { useT, Glyph } = ui;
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

function LanguageSettings({ ui, selected, onSelect }: {
  selected: SettingsProps['preferences']['locale']; onSelect: SettingsProps['onLocaleChange'];
} & { ui: AdminUi }) {
  const { useT, Glyph, locales } = ui;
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

const defined = (section: SettingsSection | undefined): section is SettingsSection => section !== undefined;

const settingsGroups = [
  { label: 'Assistant', ids: ['execution', 'action-modes', 'instructions', 'memory'] },
  { label: 'Talk and notify', ids: ['voice', 'messaging', 'notifications'] },
  { label: 'App', ids: ['interface', 'language', 'workspace', 'local-access'] },
  { label: 'About', ids: ['privacy', 'about'] },
] as const;

export function Settings({ ui, version, execution, sections, backups, openSetup, workspaceExtra, ...appearance }: SettingsProps & { ui: AdminUi }) {
  const { useT, Glyph, InlinePageTabs } = ui;
  const t = useT();
  const contributed = new Map(sections.map(({ id, section }) => [id, section]));
  return <InlinePageTabs route="settings" label={t('Settings sections')} groups={settingsGroups} tabs={[
    execution,
    { id: 'action-modes', label: t('How the AI can act'), icon: <Glyph name="shield-check-line" />, panel: <><AgentPluginSettings ui={ui} mode={appearance.preferences.agentPlugins} onChange={appearance.onAgentPluginsChange} />{contributed.get('action-modes')?.panel}</> },
    { id: 'instructions', label: t('Instructions'), icon: <Glyph name="file-list-3-line" />, panel: <SettingsEmpty ui={ui} title={t('No custom instructions')}
      hint={t('Instructions shape how the assistant answers. You cannot write them here yet, so tell it in chat, for example “Remember I prefer short answers”.')} /> },
    ...['local-access', 'notifications', 'voice', 'messaging'].map((id) => contributed.get(id)).filter(defined),
    { id: 'privacy', label: t('Privacy'), icon: <Glyph name="lock-line" />,
      panel: <div className="difm-interface-settings">
        <label className="difm-card difm-interface-row">
          <span><strong>{t('Let the AI read recent error details')}</strong>
            <span className="difm-interface-hint">{t('Includes the error ID, operation, tool, failed step, cause and time.')}</span></span>
          <input type="checkbox" role="switch" checked={appearance.preferences.aiErrorDetails ?? true}
            onChange={(event) => appearance.changePreference({ name: 'aiErrorDetails', value: event.currentTarget.checked })} />
        </label>
        <SettingsEmpty ui={ui} title={t('Local transcripts')} hint={t('Do It For Me saves your chat transcripts on this computer.')} />
      </div> },
    { id: 'language', label: t('Language'), icon: <Glyph name="global-line" />,
      panel: <LanguageSettings ui={ui} selected={appearance.preferences.locale} onSelect={appearance.onLocaleChange} /> },
    { id: 'interface', label: t('User Interface'), subtitle: t('How controls behave for you.'), icon: <Glyph name="window-line" />, panel: <InterfaceSettings ui={ui} {...appearance} /> },
    { id: 'memory', label: t('Memory'), icon: <Glyph name="time-line" />, panel: <SettingsEmpty ui={ui} title={t('Memory')} link={{ href: '#/memory', label: t('Open Memory') }}
      hint={t('Memory keeps facts the assistant uses in later chats. Open the Memory page to add, review or forget them.')} /> },
    { id: 'workspace', label: t('Workspace'), icon: <Glyph name="layout-top-line" />, panel: <><WorkspaceSettings ui={ui} backups={backups} openSetup={openSetup} />{workspaceExtra}</> },
    { id: 'about', label: t('Info'), icon: <Glyph name="information-line" />,
      panel: <SettingsEmpty ui={ui} title={t('Do It For Me')} hint={version ? t('Version {version}', { version }) : undefined} /> },
  ]} />;
}
