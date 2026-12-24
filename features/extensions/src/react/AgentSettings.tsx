import { reportSettingsFailure } from './failures.js';
import { ChatUsagePanel, type ChatUsageUi } from './ChatUsagePanel.js';
import { AgentIcon } from '@jini-ai/ui';
import type { useT } from '@jini-ai/ui';
import { useEffect, useId, useRef, useState } from 'react';
import type { AgentSelection, DesktopAgentSummary } from '@difm/contracts';
import { fastApiId, fastApiLabel } from '@difm/contracts';
import type { GeminiToolStatus } from '@difm/contracts';
import type { SetupEngine } from '@difm/contracts';

type Inventory = { agents: DesktopAgentSummary[]; loading: boolean; error: string | null; rescan: () => Promise<void> };
type Picker = { selection?: AgentSelection; changeSelection: (input: AgentSelection) => void; saveError: boolean };
export type AgentSettingsUi = {
  useT: typeof useT;
  usePicker?: (input: { agents: DesktopAgentSummary[]; loading: boolean }) => Picker;
  readEngines: (engineId: Engine['id']) => Promise<SetupEngine[]>;
  readGemini: () => Promise<GeminiToolStatus>;
  setupGemini: () => Promise<GeminiToolStatus>;
  openKeys?: () => Promise<unknown>;
  usePageTab: (input: { route: string; ids: readonly string[]; fallback: string }) => { tab: string; onTabChange: (id: string) => void };
  readUsage: ChatUsageUi['readUsage'];
  mark: (id: `settings-cli-help-${'claude' | 'codex' | 'antigravity'}` | 'settings-execution-local' | 'settings-execution-byok', label: string) => Record<string, string>;
  Glyph: React.ComponentType<{ name: string }>;
};
type AgentSettingsProps = { inventory: Inventory; canScan: boolean; ui: AgentSettingsUi };

const engines = [
  { id: 'claude', name: 'Claude Code', command: 'claude' },
  { id: 'codex', name: 'Codex CLI', command: 'codex' },
  { id: 'antigravity', name: 'Antigravity', command: 'agy' },
] as const;

type Engine = typeof engines[number];
type CliStatus = SetupEngine['status'] | 'checking';
const cliLabels = { ok: 'Ready', missing: 'Sign in', 'missing-cli': 'Not found', unknown: 'Sign-in status unverified', checking: 'Checking…' } as const;

function useCliStatus(revision: number, readEngines: AgentSettingsUi['readEngines']) {
  type Result = { revision: number; row?: SetupEngine };
  const [results, setResults] = useState<Partial<Record<Engine['id'], Result>>>({});
  useEffect(() => {
    let active = true;
    for (const { id } of engines) {
      const apply = (row?: SetupEngine) => {
        if (active) setResults((current) => ({ ...current, [id]: { revision, row } }));
      };
      void readEngines(id).then(([row]) => apply(row), () => apply());
    }
    return () => { active = false; };
  }, [revision, readEngines]);
  return {
    rows: engines.flatMap(({ id }) => results[id]?.row ? [results[id].row] : []),
    pending: (id: Engine['id']) => results[id]?.revision !== revision,
    failed: engines.some(({ id }) => results[id]?.revision === revision && !results[id]?.row),
  };
}

function useGeminiTools(revision: number, { readGemini, setupGemini }: AgentSettingsUi) {
  const [status, setStatus] = useState<GeminiToolStatus>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const settingUp = useRef(false);
  const sequence = useRef(0);
  useEffect(() => {
    const refresh = () => {
      if (settingUp.current) return;
      const request = ++sequence.current;
      void readGemini().then((next) => {
        if (sequence.current === request) { setStatus(next); setFailed(false); }
      }).catch((error: unknown) => { reportSettingsFailure(error, 'Read Gemini tool status'); if (sequence.current === request) { setStatus(undefined); setFailed(true); } });
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => { sequence.current++; window.removeEventListener('focus', refresh); };
  }, [revision, readGemini]);
  const setup = async () => {
    settingUp.current = true;
    sequence.current++;
    setBusy(true);
    setFailed(false);
    try { setStatus(await setupGemini()); }
    catch (error) { reportSettingsFailure(error, 'Set up Gemini tools'); setFailed(true); }
    finally { settingUp.current = false; setBusy(false); }
  };
  return { status, busy, failed, setup };
}

type GeminiTools = ReturnType<typeof useGeminiTools>;
const geminiDetails = {
  conflict: 'Disable other Antigravity MCP servers and hooks to connect Gemini tools.',
  permissions: 'Set Antigravity to Request Review and remove automatic command grants.',
  unreadable: 'Could not read Antigravity tool settings.',
  'setup-required': 'One-time setup for the Antigravity CLI.',
} as const;
// What to do next, in the app's own words: errors and other programs' settings are never shown.
const geminiAdvice = {
  setupFailed: 'Check that Antigravity can save its settings, then select Set up again.',
  conflict: 'Open Antigravity, turn off its other tool servers and hooks, then come back here.',
  unreadable: 'Open Antigravity’s settings and repair or reset them, then select Rescan PATH.',
  permissions: 'Open Antigravity’s settings, make that change, then come back here.',
} as const;
const geminiLabels = {
  ready: 'Connected', 'setup-required': 'Setup required', conflict: 'Not connected', permissions: 'Not connected', unreadable: 'Not connected',
} as const;

function geminiLabel({ busy, failed, status }: GeminiTools) {
  if (busy) return 'Waiting for approval…';
  if (status) return geminiLabels[status.state];
  return failed ? 'Not connected' : 'Checking…';
}

function geminiNextStep({ failed, status }: GeminiTools) {
  if (failed) return geminiAdvice.setupFailed;
  const state = status?.state;
  return state === 'conflict' || state === 'unreadable' || state === 'permissions' ? geminiAdvice[state] : undefined;
}

function GeminiStatus({ tools, ui }: { tools: GeminiTools; ui: AgentSettingsUi }) {
  const t = ui.useT();
  const state = tools.status?.state;
  const detail = tools.failed ? 'Gemini tools were not connected.' : state && state !== 'ready' ? geminiDetails[state] : undefined;
  const advice = geminiNextStep(tools);
  return <div className="difm-cli-tools" role="status">
    <div><strong>{t('Gemini app tools')}</strong><span className="difm-cli-badge" data-status={state === 'ready' ? 'ok' : 'unknown'}>{t(geminiLabel(tools))}</span></div>
    {detail && <p>{t(detail)}</p>}
    {advice && <p>{t(advice)}</p>}
  </div>;
}

type CliCardProps = { ui: AgentSettingsUi;
  engine: Engine; detected?: DesktopAgentSummary; probe?: SetupEngine; checking: boolean; selected: boolean;
  choose: (id: string) => void; tools?: GeminiTools;
};

function cliStatus({ probe, detected, checking }: CliCardProps): CliStatus {
  if (probe) return probe.status;
  return checking ? 'checking' : detected?.authStatus ?? 'unknown';
}

function isInstalled({ probe, detected }: Pick<CliCardProps, 'probe' | 'detected'>) {
  return probe ? probe.status !== 'missing-cli' : detected?.available === true;
}

function CliHelp({ engine, missing, ui }: { engine: Engine; missing: boolean; ui: AgentSettingsUi }) {
  const t = ui.useT();
  const [open, setOpen] = useState(false);
  const id = useId();
  const label = t('Setup help for {name}', { name: engine.name });
  const message = missing ? 'Install {name}, make sure {command} is on PATH, then select Rescan PATH.'
    : 'Run {command} in a terminal and follow its sign-in prompts, then select Rescan PATH.';
  return <div className="difm-cli-action">
    <button type="button" className="difm-button" aria-label={label} aria-expanded={open} aria-controls={id}
      {...ui.mark(`settings-cli-help-${engine.id}`, label)} onClick={() => setOpen((value) => !value)}>{t('Setup help')}</button>
    <p id={id} hidden={!open}>{t(message, { name: engine.name, command: engine.command })}</p>
  </div>;
}

function CliAction({ engine, status, installed, selected, choose, tools, ui }: Pick<CliCardProps, 'engine' | 'selected' | 'choose' | 'tools' | 'ui'> & {
  status: CliStatus; installed: boolean;
}) {
  const t = ui.useT();
  if (status === 'missing-cli' || status === 'missing') return <CliHelp ui={ui} engine={engine} missing={status === 'missing-cli'} />;
  if (tools && tools.status?.canSetup && tools.status.state === 'setup-required') {
    return <div className="difm-cli-action"><button type="button" className="difm-button is-primary" disabled={tools.busy}
      aria-label={t('Set up Gemini tools')} onClick={() => void tools.setup()}>{t('Set up')}</button></div>;
  }
  return <div className="difm-cli-action"><button type="button" className="difm-button" disabled={!installed || selected}
    aria-label={selected ? undefined : t('Select {name} for chat', { name: engine.name })} onClick={() => choose(engine.id)}>
    {t(selected ? 'Selected for chat' : 'Select for chat')}
  </button></div>;
}

function CliCard(props: CliCardProps) {
  const { ui } = props;
  const t = ui.useT();
  const { engine, detected, probe, tools, selected, choose } = props;
  const status = cliStatus(props);
  const installed = status !== 'checking' && isInstalled(props);
  const executable = detected?.version || probe?.launchPath || engine.command;
  return <article className="difm-card difm-cli-card" data-selected={selected || undefined}>
    <div className="difm-cli-identity">
      <span className="difm-cli-logo"><AgentIcon id={engine.id} size={22} /></span>
      <div><h3>{engine.name}</h3><div className="difm-cli-badges">
        <span className="difm-cli-badge" data-status={status}>{t(cliLabels[status])}</span>
        {detected?.supportsTools === false && <span className="difm-cli-badge">{t('No tools')}</span>}
      </div></div>
    </div>
    <code className="difm-cli-executable" title={executable}>{executable}</code>
    {tools && <GeminiStatus ui={ui} tools={tools} />}
    <CliAction {...{ engine, status, installed, selected, choose, tools, ui }} />
  </article>;
}

function AntigravityCard({ revision, useTools = useGeminiTools, ...props }: CliCardProps & { revision: number; useTools?: typeof useGeminiTools }) {
  const tools = useTools(revision, props.ui);
  return <CliCard {...props} tools={tools} />;
}

function CliInventory({ inventory, canScan, ui, usePicker, useStatus = useCliStatus }: AgentSettingsProps & { usePicker: NonNullable<AgentSettingsUi['usePicker']>; useStatus?: typeof useCliStatus }) {
  const t = ui.useT();
  const [revision, bump] = useState(0);
  const status = useStatus(revision, ui.readEngines);
  const { selection, changeSelection, saveError } = usePicker({ agents: inventory.agents, loading: inventory.loading });
  const scan = () => { bump((value) => value + 1); void inventory.rescan(); };
  const scanning = engines.some(({ id }) => status.pending(id)) || inventory.loading;
  return <section className="difm-settings-stack">
    <div className="difm-settings-section-head">
      <div><h2>{t('Your CLIs')}</h2><p>{t('Local agents run on the computer hosting this workspace.')}</p></div>
      <button className="difm-button" type="button" onClick={scan} disabled={scanning || !canScan}>
        <ui.Glyph name="refresh-line" />{t('Rescan PATH')}
      </button>
    </div>
    <div role="status" className="difm-cli-feedback">
      {scanning && <p>{t('Scanning for local CLIs…')}</p>}
      {inventory.error && <p>{t(inventory.error)}</p>}
      {status.failed && <p>{t('Could not check CLI sign-in. Rescan PATH to try again.')}</p>}
      {saveError && <p>{t('Could not change the chat engine. Try again.')}</p>}
    </div>
    <div className="difm-cli-grid">
      {engines.map((engine) => {
        const detected = inventory.agents.find(({ id }) => id === engine.id);
        const probe = status.rows?.find(({ id }) => id === engine.id);
        const props = { ui, engine, detected, probe, checking: status.pending(engine.id), selected: !saveError && selection?.agentId === engine.id,
          choose: (agentId: string) => changeSelection({ agentId }) };
        return engine.id === 'antigravity' && isInstalled(props)
          ? <AntigravityCard key={engine.id} {...props} revision={revision} />
          : <CliCard key={engine.id} {...props} />;
      })}
    </div>
  </section>;
}

function ApiEngineSettings({ inventory, ui }: { inventory: Inventory; ui: AgentSettingsUi }) {
  const t = ui.useT();
  const [failed, setFailed] = useState(false);
  const openKeys = () => { setFailed(false); void ui.openKeys?.().catch((error: unknown) => { reportSettingsFailure(error, 'Open API Keys'); setFailed(true); }); };
  const models = inventory.agents.find(({ id }) => id === fastApiId)?.models ?? [];
  return <section className="difm-card difm-settings-stack difm-byok-panel">
    <div className="difm-settings-section-head">
      <div><h2>{fastApiLabel}</h2><p>{models.length ? t('Available in the assistant and schedule engine pickers.') : t('Save a provider key to enable the fast engine.')}</p></div>
      {ui.openKeys && <button className="difm-button is-primary" type="button" onClick={openKeys}>{t('API keys')}</button>}
    </div>
    {failed && <p role="alert">{t('Could not open API keys.')}</p>}
    {models.length > 0 && <ul>{models.map(({ id, label }) => <li key={id}>{label}</li>)}</ul>}
    {ui.openKeys && <a href="#/secrets">{t('Manage saved keys in Secrets')}</a>}
  </section>;
}

// Each side of the switch is a Settings section, so a link, the assistant, a reload and Back agree.
const modes = [{ id: 'local', label: 'Local CLI', section: 'execution' }, { id: 'byok', label: 'BYOK', section: 'execution-byok' }] as const;

export function AgentSettings(props: AgentSettingsProps) {
  const { ui } = props;
  const t = ui.useT();
  const { tab, onTabChange } = ui.usePageTab({ route: 'settings', ids: modes.map(({ section }) => section), fallback: modes[0].section });
  const mode = tab === 'execution-byok' ? 'byok' : 'local';
  return <div className="difm-settings-stack">
    <div className="jini-seg-control difm-execution-modes" role="group" aria-label={t('Execution mode')}>
      {modes.map(({ id, label, section }) => <button key={id} type="button" className={`jini-seg-btn${mode === id ? ' active' : ''}`}
        aria-pressed={mode === id} {...ui.mark(`settings-execution-${id}`, t(label))} onClick={() => { if (mode !== id) onTabChange(section); }}>{t(label)}</button>)}
    </div>
    {mode === 'byok' ? <ApiEngineSettings inventory={props.inventory} ui={ui} />
      : ui.usePicker ? <CliInventory {...props} usePicker={ui.usePicker} />
        : <p className="difm-settings-note" role="status">{t('Local CLI settings are unavailable.')}</p>}
    <ChatUsagePanel ui={ui} />
  </div>;
}
