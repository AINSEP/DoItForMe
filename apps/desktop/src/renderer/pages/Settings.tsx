import { useEffect, useState } from 'react';
import type { ColorSchemePreference } from '@jini-ai/ui/theme';
import type { AgentInventorySummary } from '@jini-ai/core/contracts/agents/inventory';
import type { ChatBridge } from '../../contracts/bridge.ts';
import { Glyph, THEME_CHOICES } from '../components/ShellChrome.tsx';
import type { useInterfacePreferences } from '../hooks/use-interface-preferences.ts';
import { InlinePageTabs } from './InlinePageTabs.tsx';
import { EmptyState } from './PageLayout.tsx';
import './settings.css';

export interface SettingsProps extends ReturnType<typeof useInterfacePreferences> {
  chatBridge: ChatBridge | undefined;
  version: string | null;
  theme: ColorSchemePreference;
  onThemeChange: (choice: ColorSchemePreference) => void;
}

type InventoryResult = { request: number; agents: AgentInventorySummary[]; error: string | null };

function useAgentInventory({ bridge }: { bridge: ChatBridge | undefined }) {
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState<InventoryResult | null>(null);
  useEffect(() => {
    if (!bridge) return;
    let active = true;
    void bridge.listAgents({ rescan: request > 0 }).then(
      (agents) => { if (active) setResult({ request, agents, error: null }); },
      () => { if (active) setResult({ request, agents: [], error: 'Unable to scan for Codex CLI.' }); },
    );
    return () => { active = false; };
  }, [bridge, request]);
  return { result, pending: Boolean(bridge) && result?.request !== request, rescan: () => setRequest(request + 1) };
}

function AgentCard({ agent }: { agent: AgentInventorySummary }) {
  return (
    <article className="jini-agent-card difm-cli-card">
      <span className="jini-agent-card-icon" aria-hidden="true">{agent.name[0]}</span>
      <div className="jini-agent-card-body">
        <span className="jini-agent-card-name">
          <strong className="jini-agent-card-title">{agent.name}</strong>
          <span className="jini-agent-card-tagline">· OpenAI official CLI</span>
        </span>
        {agent.version && <span className="jini-agent-card-meta">{agent.version}</span>}
        <span className="jini-agent-card-model-summary">Model <strong>CLI default</strong></span>
      </div>
    </article>
  );
}

function CliInventory({ bridge }: { bridge: ChatBridge | undefined }) {
  const { result, pending, rescan } = useAgentInventory({ bridge });
  const agents = result?.agents.filter(({ available }) => available) ?? [];
  const notice = result?.error ?? (!pending && agents.length === 0 ? 'No local Codex CLI detected.' : null);
  return (
    <div className="jini-settings-section difm-cli-inventory">
      <div className="jini-section-head">
        <div><h3>Your CLIs ({agents.length})</h3><p>Local agents available for your prompts.</p></div>
        <button className="difm-button" type="button" onClick={rescan} disabled={pending || !bridge}>
          <Glyph name="refresh-line" /> Rescan
        </button>
      </div>
      <p className="difm-cli-scope">Detected on this computer.</p>
      {pending && <p role="status">Scanning for local CLIs…</p>}
      {notice && <p role="status" className="difm-settings-note">{notice}</p>}
      <div className="jini-agent-grid">{agents.map((agent) => <AgentCard key={agent.id} agent={agent} />)}</div>
    </div>
  );
}

function AgentSettings({ bridge }: { bridge: ChatBridge | undefined }) {
  const [local, setLocal] = useState(true);
  return (
    <div>
      <div className="jini-seg-control" role="group" aria-label="Execution mode">
        <button type="button" className={`jini-seg-btn${local ? ' active' : ''}`} aria-pressed={local} onClick={() => setLocal(true)}>Local CLI</button>
        <button type="button" className={`jini-seg-btn${local ? '' : ' active'}`} aria-pressed={!local} onClick={() => setLocal(false)}>BYOK</button>
      </div>
      {local ? <CliInventory bridge={bridge} /> : <SettingsEmpty title="BYOK is unavailable in this preview" />}
    </div>
  );
}

function SettingsEmpty({ title, hint }: { title: string; hint?: string }) {
  return <div className="difm-card difm-settings-empty"><EmptyState title={title} {...(hint ? { hint } : {})} /></div>;
}

const interfaceControls = [
  { name: 'hideAssistantButton', label: 'Hide the chat button while the chat is open', hint: 'Use the × in the assistant header to close the panel.' },
  { name: 'wrapTabs', label: 'Wrap tabs instead of scrolling', hint: 'On narrow screens, tabs wrap to stay visible.' },
] as const;

function InterfaceSettings({ preferences, changePreference, theme, onThemeChange }: Omit<SettingsProps, 'chatBridge' | 'version'>) {
  return (
    <div className="difm-interface-settings">
      <section className="difm-card difm-interface-row" aria-label="Appearance">
        <div><h3>Color scheme</h3><p>Choose how DoItForMe looks on this computer.</p></div>
        <div className="jini-seg-control" role="group" aria-label="Color scheme">
          {THEME_CHOICES.map(({ id, label }) => <button type="button" key={id}
            className={`jini-seg-btn${theme === id ? ' active' : ''}`} aria-pressed={theme === id}
            onClick={() => onThemeChange(id)}>{label}</button>)}
        </div>
      </section>
      {interfaceControls.map(({ name, label, hint }) => (
        <label className="difm-card difm-interface-row" key={name}>
          <span><strong>{label}</strong><span className="difm-interface-hint">{hint}</span></span>
          <input type="checkbox" role="switch" checked={preferences[name]}
            onChange={(event) => changePreference({ name, value: event.currentTarget.checked })} />
        </label>
      ))}
    </div>
  );
}

export function Settings({ chatBridge, version, ...appearance }: SettingsProps) {
  return <InlinePageTabs route="settings" label="Settings sections" kicker="Settings" tabs={[
    { id: 'execution', label: 'AI agent', subtitle: 'Choose Local CLI or BYOK.', icon: <Glyph name="robot-2-line" />, panel: <AgentSettings bridge={chatBridge} /> },
    { id: 'instructions', label: 'Instructions', icon: <Glyph name="file-list-3-line" />, panel: <SettingsEmpty title="No custom instructions" /> },
    { id: 'notifications', label: 'Notifications', icon: <Glyph name="notification-3-line" />, panel: <SettingsEmpty title="No notification preferences configured" /> },
    { id: 'privacy', label: 'Privacy', icon: <Glyph name="shield-check-line" />,
      panel: <SettingsEmpty title="Local transcripts" hint="DoItForMe saves your chat transcripts on this computer." /> },
    { id: 'language', label: 'Language', icon: <Glyph name="global-line" />, panel: <SettingsEmpty title="English" hint="DoItForMe’s interface language." /> },
    { id: 'interface', label: 'User Interface', subtitle: 'How controls behave for you.', icon: <Glyph name="window-line" />, panel: <InterfaceSettings {...appearance} /> },
    { id: 'memory', label: 'Memory', icon: <Glyph name="time-line" />, panel: <SettingsEmpty title="No saved memories" /> },
    { id: 'workspace', label: 'Workspace', icon: <Glyph name="layout-top-line" />, panel: <SettingsEmpty title="Local workspace" /> },
    { id: 'about', label: 'Info', icon: <Glyph name="information-line" />,
      panel: <SettingsEmpty title="DoItForMe" {...(version ? { hint: `Version ${version}` } : {})} /> },
  ]} />;
}
