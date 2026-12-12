import type { HealthContribution } from '@difm/contracts';
import type { ApiKeyRow } from '@difm/contracts';
import type { McpSourceView } from '@difm/contracts';
import type { InstalledPackage, PluginSetupItems } from '@difm/contracts';
import type { ExternalMcp } from '../external-mcp.ts';
import type { PluginSecretRefs } from '../ports.ts';
import type { PluginControlStore } from './control-store.ts';

type Ports = {
  mcp: Pick<ExternalMcp, 'list' | 'pluginServerId'>; pluginRefs: PluginSecretRefs; controlStore: Pick<PluginControlStore, 'get'>;
  keys: (plugins: readonly InstalledPackage[]) => Promise<{ rows: readonly ApiKeyRow[]; savedKeyIds: ReadonlySet<string> }>;
  health: readonly HealthContribution<string | undefined, InstalledPackage>[];
};

function credentialIssues(plugin: InstalledPackage, rows: readonly ApiKeyRow[], rejected: ReadonlySet<string>): PluginSetupItems {
  const optional = new Set(Object.values(plugin.contributions?.chatToolCredentials ?? {}).map(({ target }) => `plugin:${plugin.id}:${target}`));
  // Only suppress a card when its own unavailable server already explains the problem.
  const unavailable = new Set(plugin.mcpServers.filter(({ config, localEntry }) => !config && !localEntry)
    .map(({ name }) => `oauth:${plugin.id}:${name}`));
  const keys = rows.filter(({ id, mode }) => mode !== 'none' && !optional.has(id) && !unavailable.has(id));
  const missing = keys.filter(({ id, mode, status }) => rejected.has(id) ||
    (status !== 'connected' && (status !== 'saved' || mode !== 'key')));
  if (plugin.contributions?.actions && missing.length < keys.length) return [];
  return missing.map(({ mode, label, status }) => {
    if (mode === 'channel') return { instruction: 'Connect the account in Messaging.' };
    if (mode === 'oauth' && status === 'unavailable') return { label, instruction: 'This server’s connection setup is unavailable in Do It For Me.' };
    return { label, instruction: mode === 'oauth' ? 'Sign in from the plugin’s connection card.' : 'Add the credential in API Keys.' };
  });
}

function connectionIssues(plugin: InstalledPackage, sources: ReadonlyMap<string, McpSourceView>, mcp: Ports['mcp']): PluginSetupItems {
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
      // A saved reference can outlive authorization. Prefer the server's rejection until the key changes.
      const rejected = new Set(plugin.mcpServers.flatMap(({ name, bearer }) => bearer &&
        sources.get(ports.mcp.pluginServerId({ pluginId: plugin.id, server: name }))?.status === 'sign-in-required'
        ? [`bearer:${plugin.id}:${name}`] : []));
      const keyIssues = credentialIssues(plugin, keys.filter(({ plugin: owner }) => owner?.id === plugin.id), rejected);
      return [plugin.id, [...await localSetup(plugin, ports, savedKeyIds), ...keyIssues, ...serverIssues]];
    })));
  };
}

export type PluginSetup = ReturnType<typeof bindPluginSetup>;
