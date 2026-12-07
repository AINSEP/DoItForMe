import type { PluginCredentialCard } from '@jini-ai/core/contracts/credentials';
import type { ApiKeyRow } from '../contracts/api-keys.ts';
import { apiKeyProviders, type ApiKeyProbe } from '../contracts/api-key-providers.ts';
import type { InstalledPackage } from '../contracts/plugins.ts';
import type { McpSourceInput } from '../contracts/external-mcp.ts';
import { readAgentPackageServers } from './plugins/agent-packages.ts';
import { readPluginCredentials } from './plugins/credential-declarations.ts';
import type { ManagedStdio, PluginServerRecord } from './plugins/bundled-stdio.ts';
import type { PluginPackages } from './plugins/packages.ts';

type Server = { pluginId: string; server: string; config: McpSourceInput; managedStdio?: ManagedStdio };
type Declaration = Omit<ApiKeyRow, 'status' | 'credential'>;
export type KeyDeclaration = Declaration & { provider?: string; target?: string; server?: Server; externalId?: string;
  externalConfig?: McpSourceInput; card?: PluginCredentialCard; probe?: ApiKeyProbe; credentialAliases?: readonly string[] };

export function externalKeyDeclaration({ id, config }: { id: string; config: McpSourceInput }): KeyDeclaration {
  const stdio = config.transport === 'stdio';
  return { id: `mcp:${id}`, group: 'plugins', mode: 'key', externalId: id, externalConfig: config, label: config.label,
    keyLabel: stdio ? 'Token' : 'Bearer token',
    description: stdio ? 'Choose the environment variable that the configured MCP server reads.'
      : `Do It For Me sends this token to ${new URL(config.url).origin} when using this MCP server.`,
    fields: stdio ? [{ name: 'envName', label: 'Environment variable name', required: true }] : undefined,
  };
}

export const providerKeyDeclarations: readonly KeyDeclaration[] = apiKeyProviders.map((preset) => ({
  id: `provider:${preset.id}`, provider: preset.id, group: 'providers', label: preset.title,
  mode: preset.requiresApiKey === false ? 'none' : 'key', helpUrl: preset.apiKeyConsoleUrl, probe: preset.probe,
}));

function pluginMeta({ id, name, enabled, i18n }: InstalledPackage) {
  return { id, name, enabled, i18n };
}

function pluginKey(plugin: InstalledPackage, card: PluginCredentialCard): KeyDeclaration {
  return { id: `plugin:${plugin.id}:${card.providerId}`, group: 'plugins', plugin: pluginMeta(plugin), target: card.providerId,
    mode: 'key', card, label: card.title, helpUrl: card.helpUrl, helpLabel: card.helpLabel,
    description: card.keyHint ?? card.intro, fields: card.fields, probe: bearerProbe(card.probeUrl) };
}

function bearerProbe(url: string | undefined): ApiKeyProbe | undefined {
  return url ? { url, header: 'Authorization', prefix: 'Bearer ' } : undefined;
}

function oauthServerKey({ plugin, server, oauth, connection, cards }: {
  plugin: InstalledPackage; server: string; oauth: NonNullable<InstalledPackage['mcpServers'][number]['oauth']>;
  connection: Server; cards: readonly PluginCredentialCard[];
}): KeyDeclaration {
  const card = cards.find((card) => card.saveKind === 'oauth' && (card.saveTarget ?? card.providerId) === server);
  return { id: `oauth:${plugin.id}:${server}`, group: 'plugins', plugin: pluginMeta(plugin), mode: 'oauth', requiresEnabled: true,
    label: oauth.title, description: oauth.description, helpUrl: oauth.helpUrl ?? card?.helpUrl, helpLabel: card?.helpLabel, server: connection };
}

function bearerDetails(card: PluginCredentialCard | undefined, tokenAuth: InstalledPackage['mcpServers'][number]['tokenAuth']) {
  const { helpUrl, helpLabel, keyHint, intro, probeUrl } = card ?? {};
  return {
    helpUrl: helpUrl ?? tokenAuth?.helpUrl, helpLabel, description: keyHint ?? intro,
    probe: bearerProbe(tokenAuth?.probeUrl ?? probeUrl),
  };
}

function serverKey(plugin: InstalledPackage, server: PluginServerRecord, cards: readonly PluginCredentialCard[]): KeyDeclaration[] {
  const { config, name, oauth, bearer, tokenAuth, managedStdio, connectCard } = server;
  if (!config) return [];
  const connection = { pluginId: plugin.id, server: name, config, managedStdio };
  if (managedStdio && connectCard) return [{ id: `oauth:${plugin.id}:${name}`, group: 'plugins', plugin: pluginMeta(plugin),
    mode: 'oauth', requiresEnabled: true, label: connectCard.title, description: connectCard.description, server: connection }];
  if (oauth) return [oauthServerKey({ plugin, server: name, oauth, connection, cards })];
  const card = cards.find((card) => card.saveKind === 'agent-plugin-token' && (card.saveTarget ?? card.providerId) === name);
  if (!bearer && !card) return [];
  return [{ id: `bearer:${plugin.id}:${name}`, group: 'plugins', plugin: pluginMeta(plugin), mode: 'key', requiresEnabled: true,
    label: card?.title ?? config.label, ...bearerDetails(card, tokenAuth), card, server: connection }];
}

function channelKey(plugin: InstalledPackage): KeyDeclaration[] {
  const channel = plugin.contributions?.channel;
  if (!plugin.bundled || !channel) return [];
  return [{ id: `channel:${plugin.id}`, group: 'plugins', plugin: pluginMeta(plugin), mode: 'channel', target: 'channel-token', requiresEnabled: true,
    label: plugin.name, description: channel.credentialInstructions, keyLabel: channel.credentialLabel, helpUrl: channel.setupHelp?.url ?? channel.helpUrl, helpLabel: channel.setupHelp?.label }];
}

function cardOnlyRows(plugin: InstalledPackage, cards: readonly PluginCredentialCard[], servers: KeyDeclaration[]) {
  const oauthServers = new Set(servers.filter(({ mode }) => mode === 'oauth').map(({ server }) => server?.server));
  const bearerTargets = new Set(servers.filter(({ mode }) => mode === 'key').map(({ server }) => server?.server));
  return cards.flatMap((card): KeyDeclaration[] => {
    if (card.saveKind === 'oauth' && !oauthServers.has(card.saveTarget ?? card.providerId)) {
      return [{ id: `oauth:${plugin.id}:${card.providerId}`, group: 'plugins', plugin: pluginMeta(plugin), mode: 'oauth',
        label: card.title, description: card.intro, helpUrl: card.helpUrl, helpLabel: card.helpLabel }];
    }
    if (card.saveKind === 'oauth' || (card.saveKind === 'agent-plugin-token' && bearerTargets.has(card.saveTarget ?? card.providerId))) return [];
    return [pluginKey(plugin, card)];
  });
}

async function installedServers(plugin: InstalledPackage, packages: PluginPackages) {
  // Older package records predate the persisted token-auth help and probe URLs.
  const servers = packages.get({ id: plugin.id }).mcpServers;
  const fallback = servers.some((server) => server.config?.transport === 'http' && !server.tokenAuth && !server.oauth);
  if (!fallback || !plugin.files.includes('mcp.json')) return servers;
  const files = await Promise.all(['mcp.json', 'plugin.json'].map(async (file) => {
    const content = await packages.file({ id: plugin.id, file });
    return [file, Buffer.from(content)] as const;
  }));
  const declarations = readAgentPackageServers({ id: plugin.id, files: new Map(files) });
  return servers.map((server) => {
    const auth = declarations.find(({ name }) => name === server.name)?.tokenAuth;
    return auth ? { ...server, bearer: true, tokenAuth: auth } : server;
  });
}

export async function pluginKeyDeclarations(packages: PluginPackages, installed: readonly InstalledPackage[] = packages.list()): Promise<KeyDeclaration[]> {
  const plugins = await Promise.all(installed.map(async (plugin) => {
    const { cards, aliases } = await readPluginCredentials({ packages, pluginId: plugin.id }).catch(() => ({ cards: [], aliases: [] }));
    const installed = await installedServers(plugin, packages).catch(() => plugin.mcpServers);
    const servers = installed.flatMap((server) => serverKey(plugin, server, cards));
    const rows = [...channelKey(plugin), ...servers, ...cardOnlyRows(plugin, cards, servers)];
    return aliases.length ? rows.map((row) => ({ ...row, credentialAliases: aliases })) : rows;
  }));
  return plugins.flat();
}
