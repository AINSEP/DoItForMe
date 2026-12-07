import { PluginRuntimeUsage } from './action-modes/RuntimeControls.tsx';
import { usePluginText } from '../i18n/plugin-text.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useRef, useState } from 'react';
import type { InstalledPackage, PluginBridge, PluginFamily } from '../../contracts/plugins.ts';
import { Glyph } from '../shared/IconButton.tsx';
import { ToggleSwitch } from '../components/ToggleSwitch.tsx';
import { EmptyState } from '../shared/PageLayout.tsx';
import { PackageInspector } from './PackageInspector.tsx';
import { packageError } from './PackageInstall.tsx';
import { readBridge } from '../bridge.ts';
import { ComputerUseSettings } from './agent-plugins/ComputerUseSettings.tsx';
import { PluginConnectCard } from './agent-plugins/PluginConnectCard.tsx';
import { ChannelSetupHelp } from './messaging/ChannelSetupHelp.tsx';

export function useInstalledPackages({ bridge }: { bridge: PluginBridge | undefined }) {
  const [packages, setPackages] = useState<InstalledPackage[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    if (!bridge) return;
    let current = true;
    let generation = 0;
    const read = () => {
      const id = ++generation;
      void bridge.list().then((rows) => {
        if (current && id === generation) setPackages(rows);
      }).catch((error: unknown) => {
        if (current && id === generation) setError(packageError({ error }));
      });
    };
    read();
    window.addEventListener('focus', read);
    const unsubscribe = bridge.onChanged?.({ listener: read });
    return () => { current = false; unsubscribe?.(); window.removeEventListener('focus', read); };
  }, [bridge]);
  const run = (operation: () => Promise<void>) => {
    if (!bridge || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    void operation().then(() => bridge.list()).then(setPackages)
      .catch((error: unknown) => setError(packageError({ error }))).finally(() => {
        pending.current = false;
        setBusy(false);
      });
  };
  return { packages, error, busy, run };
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

function connectServer({ bridge, plugin, name, run }: RowPorts & { name: string }) {
  run(async () => {
    await bridge.connect({ id: plugin.id, server: name });
    location.hash = '/integrations';
  });
}

function PluginMcpServers({ plugin, bridge, run, busy }: RowPorts) {
  const t = useT();
  const servers = remoteServers(plugin);
  if (!servers.length || inlineServer(plugin)) return null;
  return <div className="difm-plugin-servers">
    <strong>{t('MCP servers')}</strong>
    {servers.map((server) => <PluginServer key={server.name} server={server} plugin={plugin} busy={busy} run={run} bridge={bridge} />)}
    <small>{plugin.enabled ? t('Manage per-tool grants in Integrations after connecting.') : t('Enable this plugin to connect its servers.')}</small>
  </div>;
}

function PluginServer({ server, plugin, busy, run, bridge }: RowPorts & { server: McpServer }) {
  const t = useT();
  const pluginText = usePluginText(plugin.i18n);
  const { name, config, connectCard } = server;
  const connect = () => connectServer({ plugin, bridge, busy, run, name });
  if (connectCard) return <PluginConnectCard title={pluginText(connectCard.title)} description={pluginText(connectCard.description)} id={`${plugin.id}-${name}-connect`} enabled={plugin.enabled}
    busy={busy} connect={connect} />;
  return <div className="difm-plugin-server">
    <span>{name}{config && <code>{config.transport === 'stdio' ? JSON.stringify([config.command, ...config.args]) : config.url}</code>}</span>
    {config ? <button type="button" className="difm-button" disabled={busy || !plugin.enabled} onClick={connect}>
      {config.transport === 'stdio' ? t('Run and connect') : t('Connect')}</button>
      : <small>{t('Connection setup is unavailable for this configuration.')}</small>}
  </div>;
}

type RowPorts = { plugin: InstalledPackage; bridge: PluginBridge; busy: boolean; run: ReturnType<typeof useInstalledPackages>['run'] };

function PackageSetup({ plugin }: { plugin: InstalledPackage }) {
  const t = useT();
  const pluginText = usePluginText(plugin.i18n);
  const [first, ...rest] = plugin.setup ?? [];
  if (!plugin.enabled || !first) return null;
  const labels = [first, ...rest].filter(({ instruction }) => instruction === first.instruction).flatMap(({ label }) => label ? [pluginText(label)] : []);
  return <span className="jini-plugin-row-subline difm-package-setup"><strong>{t('Needs setup')}</strong>{' · '}{t(first.instruction)}
    {labels.length > 0 && ` (${labels.join(', ')})`}</span>;
}

function computerUseBridge(plugin: InstalledPackage) {
  if (!plugin.bundled || !plugin.contributions?.computerUse) return undefined;
  return readBridge({ win: window })?.computerUse;
}

function PackageActions({ onInspect, ...ports }: RowPorts & { onInspect: () => void }) {
  const t = useT();
  const { plugin, bridge, busy, run } = ports;
  const pluginText = usePluginText(plugin.i18n);
  const inline = inlineServer(plugin);
  return <div className="jini-plugin-row-actions">
    <span className="difm-status-pill" data-on={plugin.enabled}>{plugin.enabled ? t('Enabled') : t('Disabled')}</span>
    {inline && <button type="button" className="difm-button" disabled={busy || !plugin.enabled}
      title={plugin.enabled ? undefined : t('Enable this plugin to connect its servers.')}
      onClick={() => connectServer({ ...ports, name: inline.name })}>
      {inline.config?.transport === 'stdio' ? t('Run and connect') : t('Connect')}</button>}
    <button type="button" className="jini-plugin-icon-btn" aria-label={t('Details for {v1}', { v1: pluginText(plugin.name) })} title={t('Plugin details')}
      onClick={onInspect}><Glyph name="eye-line" /></button>
    <ToggleSwitch label={t('Enable {v1}', { v1: pluginText(plugin.name) })} checked={plugin.enabled} disabled={busy}
      onChange={(enabled) => run(() => bridge.toggle({ id: plugin.id, enabled }))} />
  </div>;
}

function PackageRow({ onInspect, ...ports }: RowPorts & { onInspect: () => void }) {
  const t = useT();
  const { plugin, bridge, busy, run } = ports;
  const help = plugin.contributions?.channel?.setupHelp;
  const computerUse = computerUseBridge(plugin);
  const pluginText = usePluginText(plugin.i18n);
  return <li className="jini-plugin-row difm-installed-package" data-enabled={plugin.enabled}>
    <div className="jini-plugin-row-main">
      <div className="jini-plugin-row-summary">
        <span className="jini-plugin-row-glyph"><Glyph name="archive-line" /></span>
        <div className="jini-plugin-row-text">
          <div className="jini-plugin-row-heading"><strong className="jini-plugin-row-name">{pluginText(plugin.name)}</strong>
            <span className="jini-plugin-row-version">{plugin.version}{plugin.bundled && t(' · Bundled')}</span></div>
          <span className="jini-plugin-row-subline">{plugin.description ? pluginText(plugin.description) : plugin.id}</span>
          <PackageSetup plugin={plugin} />
          {help && <ChannelSetupHelp {...help} label={pluginText(help.label)} />}
        </div>
      </div>
      <PackageActions {...ports} onInspect={onInspect} />
    </div>
    <div className="difm-package-extras">
      {computerUse && <ComputerUseSettings bridge={computerUse} />}
      <PluginRuntimeUsage id={plugin.id} />
    </div>
    <PluginMcpServers {...ports} />
  </li>;
}

function NoPackages({ family, downloaded }: { family: PluginFamily; downloaded: boolean }) {
  const t = useT();
  const agent = family === 'agent';
  const title = downloaded
    ? t(agent ? 'No downloaded agent plugins yet' : 'No downloaded plugins yet')
    : t(agent ? 'No installed agent plugins yet' : 'No installed plugins yet');
  return <div className="difm-card"><EmptyState title={title}
    hint={t('Choose a ZIP package in Add a plugin.')} /></div>;
}

function matchesPackage(plugin: InstalledPackage, query: string) {
  const keywords = Object.values(plugin.contributions?.toolKeywords ?? {}).flat();
  const text = [plugin.id, plugin.name, plugin.description, ...keywords].join(' ').toLowerCase();
  return query.toLowerCase().trim().split(/\s+/u).every((word) => text.includes(word));
}

function PackageStatus({ error, loading }: { error: string; loading: boolean }) {
  const t = useT();
  if (error) return <p role="alert">{t(error)}</p>;
  if (loading) return <p role="status">{t('Loading packages…')}</p>;
}

export function PackageList({ bridge, family, downloaded, includeAgentPlugins }: { bridge: PluginBridge; family: PluginFamily; downloaded: boolean; includeAgentPlugins?: boolean }) {
  const t = useT();
  const { packages, error, busy, run } = useInstalledPackages({ bridge });
  const [inspected, setInspected] = useState<InstalledPackage>();
  const [query, setQuery] = useState('');
  const rows = packages?.filter((plugin) => (includeAgentPlugins || plugin.family === family) && matchesPackage(plugin, query));
  return <div className="difm-package-panel" aria-busy={busy}>
    <div className="difm-package-toolbar">
      <label className="difm-search">
        <Glyph name="search-line" />
        <input type="search" aria-label={t('Search plugins')} placeholder={t('Search plugins')} value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
      </label>
      <button type="button" className="difm-button is-primary"
        onClick={() => { location.hash = `/${family === 'agent' ? 'agent-plugins' : 'plugins'}?tab=add`; }}>
        <Glyph name="add-line" />{t('Add a plugin')}
      </button>
    </div>
    <PackageStatus error={error} loading={!packages} />
    {rows?.length === 0 && (query.trim() ? <p>{t('No matching plugins.')}</p> : <NoPackages family={family} downloaded={downloaded} />)}
    {!!rows?.length && <ul className="difm-package-list">
      {rows.map((plugin) => <PackageRow key={plugin.id} plugin={plugin} bridge={bridge} busy={busy} run={run} onInspect={() => setInspected(plugin)} />)}
    </ul>}
    {inspected && <PackageInspector key={inspected.id} bridge={bridge} plugin={inspected} onClose={() => setInspected(undefined)} onRemoved={() => {
      setInspected(undefined);
      run(async () => {});
    }} />}
  </div>;
}
