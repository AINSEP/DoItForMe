import type { HealthContribution } from '@difm/contracts';
import type { ApiKeyRow } from '../../contracts/api-keys.ts';
import type { McpSourceView } from '../../contracts/external-mcp.ts';
import type { InstalledPackage, PluginSetupItems } from '../../contracts/plugins.ts';
import type { ExternalMcp } from '../external-mcp.ts';
import type { PluginSecretRefs } from '../composition/bridges/vault-ports.ts';
import type { PluginControlStore } from './control-store.ts';

type Ports = {
  mcp: ExternalMcp; pluginRefs: PluginSecretRefs; controlStore: PluginControlStore;
  keys: (plugins: readonly InstalledPackage[]) => Promise<{ rows: readonly ApiKeyRow[]; savedKeyIds: ReadonlySet<string> }>;
  health: readonly HealthContribution<string | undefined, InstalledPackage>[];
};

function credentialIssues(plugin: InstalledPackage, rows: readonly ApiKeyRow[]): PluginSetupItems {
  const optional = new Set(Object.values(plugin.contributions?.chatToolCredentials ?? {}).map(({ target }) => `plugin:${plugin.id}:${target}`));
  const keys = rows.filter(({ id, mode }) => mode !== 'none' && !optional.has(id));
  const missing = keys.filter(({ mode, status }) => status !== 'connected' && (status !== 'saved' || mode === 'channel'));
  if (plugin.contributions?.actions && missing.length < keys.length) return [];
  return missing.map(({ mode, label }) => mode === 'channel'
    ? { instruction: 'Connect the account in Messaging.' }
    : { label, instruction: mode === 'oauth' ? 'Sign in from the plugin’s connection card.' : 'Add the credential in API Keys.' });
}

function connectionIssues(plugin: InstalledPackage, sources: ReadonlyMap<string, McpSourceView>, mcp: ExternalMcp): PluginSetupItems {
  return plugin.mcpServers.flatMap(({ name, config, localEntry, bearer, oauth, connectCard }): PluginSetupItems => {
    if (localEntry) return [];
    if (!config) return [{ instruction: 'This server’s connection setup is unavailable in Do It For Me.', label: name }];
    if (bearer || oauth || connectCard) return []; // The credential inventory owns these setup states.
    const source = sources.get(mcp.pluginServerId({ pluginId: plugin.id, server: name }));
    if (!source?.verifiedAt) return [{ instruction: 'Connect the server from Agent Plugins.', label: name }];
    return [];
  });
}

function voiceSetup(plugin: InstalledPackage, pluginRefs: PluginSecretRefs, savedKeyIds: ReadonlySet<string>): PluginSetupItems {
  const audio = plugin.contributions?.audio;
  if (audio?.kind !== 'server' || !audio.credentialLabel) return [];
  const key = pluginRefs.get({ pluginId: plugin.id, target: 'audio-api-key' });
  return key && savedKeyIds.has(key) ? [] : [{ instruction: 'Select a saved credential in Voice settings.', label: audio.credentialLabel }];
}

async function localSetup(plugin: InstalledPackage, { controlStore, pluginRefs, health }: Ports, savedKeyIds: ReadonlySet<string>): Promise<PluginSetupItems> {
  const { id, contributions } = plugin;
  if (!contributions) return [];
  const { scopedControls } = contributions;
  if (scopedControls && !controlStore.get(id)) {
    return [{ instruction: 'Add the server URL and access token in the plugin’s Settings tab.' }];
  }
  for (const { check } of health) {
    const issue = await check(plugin);
    if (issue) return [{ instruction: issue }];
  }
  return voiceSetup(plugin, pluginRefs, savedKeyIds);
}

/** Read saved setup state without probing a provider, starting a server, or opening a credential. */
export function bindPluginSetup(ports: Ports) {
  return async (plugins: readonly InstalledPackage[]) => {
    const { rows: keys, savedKeyIds } = await ports.keys(plugins);
    const sources = new Map(ports.mcp.list().map((source) => [source.id, source]));
    return new Map(await Promise.all(plugins.map(async (plugin): Promise<[string, PluginSetupItems]> => {
      const serverIssues = connectionIssues(plugin, sources, ports.mcp);
      const keyIssues = credentialIssues(plugin, keys.filter(({ plugin: owner, mode }) => owner?.id === plugin.id &&
        !(mode === 'oauth' && plugin.mcpServers.some(({ config }) => !config))));
      return [plugin.id, [...await localSetup(plugin, ports, savedKeyIds), ...keyIssues, ...serverIssues]];
    })));
  };
}

export type PluginSetup = ReturnType<typeof bindPluginSetup>;
