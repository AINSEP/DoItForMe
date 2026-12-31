import { openRoute } from '@difm/contracts/route-location';
import { operationError } from '@difm/contracts';
import type { PackageActions } from './ui-actions.ts';
import type { ExtensionUi } from './ui.ts';
import { PluginRuntimeUsage } from './action-modes/RuntimeControls.tsx';
import { useEffect, useRef, useState } from 'react';
import type { InstalledPackage, PluginFamily } from '@difm/contracts';
import { packageSetupText } from './package-setup.ts';
import { PackageInspector } from './PackageInspector.tsx';
import { packageIcon } from './package-icon.ts';
import { ComputerUseSettings } from './agent-plugins/ComputerUseSettings.tsx';
import { PluginConnectCard } from './agent-plugins/PluginConnectCard.tsx';

export function useInstalledPackages({ bridge }: { bridge: PackageActions | undefined }) {
  const [packages, setPackages] = useState<InstalledPackage[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!bridge) return;
    let current = true;
    let generation = 0;
    const read = () => {
      const id = ++generation;
      void bridge.list().then((rows) => {
        if (current && id === generation) setPackages(rows);
      }).catch((error: unknown) => {
        if (current && id === generation) setError(operationError({ error, fallback: 'The package operation could not finish.' }));
      });
    };
    read();
    window.addEventListener('focus', read);
    const unsubscribe = bridge.onChanged?.({ listener: read });
    return () => { current = false; unsubscribe?.(); window.removeEventListener('focus', read); };
  }, [bridge, attempt]);
  const retry = () => { setError(''); setAttempt((value) => value + 1); };
  const run = (operation: () => Promise<void>, onError: (message: string) => void = setError) => {
    if (!bridge || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    void operation().then(() => bridge.list()).then(setPackages)
      .catch((error: unknown) => onError(operationError({ error, fallback: 'The package operation could not finish.' }))).finally(() => {
        pending.current = false;
        setBusy(false);
      });
  };
  return { packages, error, busy, run, retry };
}

type McpServer = InstalledPackage['mcpServers'][number];

/** Hosted MCP servers a person can connect (stdio and HTTP). Servers that run from a local entry are internal. */
function remoteServers(plugin: InstalledPackage) {
  return plugin.mcpServers.filter(({ localEntry }) => !localEntry);
}

/** One plain server with no setup card: its Connect button sits in the plugin row itself. */
function inlineServer(plugin: InstalledPackage): McpServer | undefined {
  const [only, ...rest] = remoteServers(plugin);
  return only && !rest.length && only.config && !only.connectCard ? only : undefined;
}

function connectServer({ bridge, plugin, name, run, onError }: RowPorts & { name: string; onError?: (message: string) => void }) {
  run(async () => {
    await bridge.runConnect({ id: plugin.id, server: name });
    openRoute('/connectors?tab=external-mcp');
  }, onError);
}

function PluginMcpServers({ ui, plugin, bridge, run, busy }: RowPorts & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const servers = remoteServers(plugin);
  if (!servers.length || inlineServer(plugin)) return null;
  return <div className="difm-plugin-servers">
    <strong>{t('MCP servers')}</strong>
    {servers.map((server) => <PluginServer ui={ui} key={server.name} server={server} plugin={plugin} busy={busy} run={run} bridge={bridge} />)}
    <small>{plugin.enabled ? t('Its tools are ready to use once connected.') : t('Enable this plugin to connect its servers.')}</small>
  </div>;
}

function PluginServer({ ui, server, plugin, busy, run, bridge }: RowPorts & { server: McpServer } & { ui: ExtensionUi }) {
  const { useT, usePluginText } = ui;
  const t = useT();
  const pluginText = usePluginText(plugin.i18n);
  const { name, config, connectCard } = server;
  const [error, setError] = useState('');
  const connect = () => {
    setError('');
    connectServer({ plugin, bridge, busy, run, name, onError: connectCard ? setError : undefined });
  };
  if (connectCard) return <PluginConnectCard ui={ui} title={pluginText(connectCard.title)} description={pluginText(connectCard.description)} id={`${plugin.id}-${name}-connect`} enabled={plugin.enabled}
    busy={busy} error={error} connect={connect} />;
  return <div className="difm-plugin-server">
    <span>{name}{config && <code>{config.transport === 'stdio' ? JSON.stringify([config.command, ...config.args]) : config.url}</code>}</span>
    {config ? <button type="button" className="difm-button" disabled={busy || !plugin.enabled} onClick={connect}>
      {config.transport === 'stdio' ? t('Run and connect') : t('Connect')}</button>
      : <small>{t('Connection setup is unavailable for this configuration.')}</small>}
  </div>;
}

type RowPorts = { plugin: InstalledPackage; bridge: PackageActions; busy: boolean; run: ReturnType<typeof useInstalledPackages>['run'] };

function PackageSetup({ ui, plugin }: { plugin: InstalledPackage } & { ui: ExtensionUi }) {
  const { useT, usePluginText } = ui;
  const t = useT();
  const pluginText = usePluginText(plugin.i18n);
  const setup = packageSetupText(plugin, t, pluginText);
  if (!plugin.enabled || !setup) return null;
  return <span className="jini-plugin-row-subline difm-package-setup">{setup}</span>;
}

function computerUseBridge(ui: ExtensionUi, plugin: InstalledPackage) {
  if (!plugin.bundled || !plugin.contributions?.computerUse) return undefined;
  return ui.readBridge()?.computerUse;
}

function PackageActions({ ui, onInspect, ...ports }: RowPorts & { onInspect: () => void } & { ui: ExtensionUi }) {
  const { useT, usePluginText } = ui;
  const t = useT();
  const { plugin, bridge, busy, run } = ports;
  const pluginText = usePluginText(plugin.i18n);
  const inline = inlineServer(plugin);
  return <div className="jini-plugin-row-actions">
    {inline && <button type="button" className="difm-button" disabled={busy || !plugin.enabled}
      title={plugin.enabled ? undefined : t('Enable this plugin to connect its servers.')}
      onClick={() => connectServer({ ...ports, name: inline.name })}>
      {inline.config?.transport === 'stdio' ? t('Run and connect') : t('Connect')}</button>}
    <button type="button" className="jini-plugin-icon-btn" aria-label={t('Details for {v1}', { v1: pluginText(plugin.name) })} title={t('Plugin details')}
      onClick={onInspect}><ui.Glyph name="eye-line" /></button>
    <ui.ToggleSwitch label={t('Enable {v1}', { v1: pluginText(plugin.name) })} checked={plugin.enabled} disabled={busy}
      onChange={(enabled) => run(() => bridge.runToggle({ id: plugin.id, enabled }))} />
  </div>;
}

function PackageRow({ ui, onInspect, ...ports }: RowPorts & { onInspect: () => void } & { ui: ExtensionUi }) {
  const { useT, usePluginText } = ui;
  const t = useT();
  const { plugin, bridge, busy, run } = ports;
  const help = plugin.contributions?.channel?.setupHelp;
  const computerUse = computerUseBridge(ui, plugin);
  const pluginText = usePluginText(plugin.i18n);
  return <li className="jini-plugin-row difm-installed-package" data-enabled={plugin.enabled}>
    <div className="jini-plugin-row-main">
      <div className="jini-plugin-row-summary">
        <span className="jini-plugin-row-glyph"><ui.Glyph name={packageIcon(plugin)} /></span>
        <div className="jini-plugin-row-text">
          <div className="jini-plugin-row-heading"><strong className="jini-plugin-row-name">{pluginText(plugin.name)}</strong>
            <span className="jini-plugin-row-version">{plugin.version}{plugin.bundled && t(' · Bundled')}</span></div>
          <span className="jini-plugin-row-subline">{plugin.description ? pluginText(plugin.description) : plugin.id}</span>
          <PackageSetup ui={ui} plugin={plugin} />
          {help && <ui.ChannelSetupHelp {...help} label={pluginText(help.label)} />}
        </div>
      </div>
      <PackageActions ui={ui} {...ports} onInspect={onInspect} />
    </div>
    <div className="difm-package-extras">
      {computerUse && <ComputerUseSettings ui={ui} bridge={computerUse} />}
      <PluginRuntimeUsage ui={ui} id={plugin.id} />
    </div>
    <PluginMcpServers ui={ui} {...ports} />
  </li>;
}

function NoPackages({ ui, family, downloaded }: { family: PluginFamily; downloaded: boolean } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const agent = family === 'agent';
  const title = downloaded
    ? t(agent ? 'No downloaded agent plugins yet' : 'No downloaded plugins yet')
    : t(agent ? 'No installed agent plugins yet' : 'No installed plugins yet');
  return <div className="difm-card"><ui.EmptyState title={title}
    hint={t('Choose a ZIP package in Add a plugin.')} /></div>;
}

function matchesPackage(plugin: InstalledPackage, query: string) {
  const keywords = Object.values(plugin.contributions?.toolKeywords ?? {}).flat();
  const text = [plugin.id, plugin.name, plugin.description, ...keywords].join(' ').toLowerCase();
  return query.toLowerCase().trim().split(/\s+/u).every((word) => text.includes(word));
}

function PackageStatus({ ui, error, loading }: { error: string; loading: boolean } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  if (error) return <p role="alert">{t(error)}</p>;
  if (loading) return <p role="status">{t('Loading packages…')}</p>;
}

export function PackageList({ ui, useInstalledPackagesHook = useInstalledPackages, bridge, family, downloaded, includeAgentPlugins }: { bridge: PackageActions; family: PluginFamily; downloaded: boolean; includeAgentPlugins?: boolean } & { ui: ExtensionUi; useInstalledPackagesHook?: typeof useInstalledPackages }) {
  const { useT } = ui;
  const t = useT();
  const { packages, error, busy, run } = useInstalledPackagesHook({ bridge });
  const [inspectedId, setInspected] = useState<string>();
  // Refresh setup in the open inspector when the inventory changes.
  const inspected = packages?.find(({ id }) => id === inspectedId);
  const [query, setQuery] = useState('');
  const rows = packages?.filter((plugin) => (includeAgentPlugins || plugin.family === family) && matchesPackage(plugin, query));
  return <div className="difm-package-panel" aria-busy={busy}>
    <div className="difm-package-toolbar">
      <label className="difm-search">
        <ui.Glyph name="search-line" />
        <input type="search" aria-label={t('Search plugins')} placeholder={t('Search plugins')} value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
      </label>
      <button type="button" className="difm-button is-primary"
        onClick={() => { openRoute(`/${family === 'agent' ? 'agent-plugins' : 'plugins'}?tab=add`); }}>
        <ui.Glyph name="add-line" />{t('Add a plugin')}
      </button>
    </div>
    <PackageStatus ui={ui} error={error} loading={!packages} />
    {rows?.length === 0 && (query.trim() ? <p>{t('No matching plugins.')}</p> : <NoPackages ui={ui} family={family} downloaded={downloaded} />)}
    {!!rows?.length && <ul className="difm-package-list">
      {rows.map((plugin) => <PackageRow ui={ui} key={plugin.id} plugin={plugin} bridge={bridge} busy={busy} run={run} onInspect={() => setInspected(plugin.id)} />)}
    </ul>}
    {inspected && <PackageInspector ui={ui} key={inspected.id} bridge={bridge} plugin={inspected} onClose={() => setInspected(undefined)} onRemoved={() => {
      setInspected(undefined);
      run(async () => {});
    }} />}
  </div>;
}
