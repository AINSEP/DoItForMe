import type { PluginCredentialCard } from '@jini-ai/core/contracts/credentials';
import { redactSecrets, type VaultDiagnostics } from '@difm/contracts';
import type { ApiKeyProbe, KeyDeclaration, VaultMcpServer as Server } from '@difm/secrets-vault';
import type { InstalledPackage } from '../../../contracts/plugins.ts';
import { readAgentPackageServers, readPluginCredentials, type PluginServerRecord, type PluginPackages } from './extensions-adapters.ts';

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

const unreadPluginNotice = '[difm] Could not read what a plugin declares:';

// Every credential listing reads each package again, so a broken one is recorded once until its read succeeds.
const recorded = new WeakMap<PluginPackages, Set<string>>();

function safeReadFailure(error: unknown) {
  const message = error instanceof Error ? error.message : 'Unknown failure';
  const path = (error as NodeJS.ErrnoException | null)?.path;
  const withoutPath = path ? message.replaceAll(path, '[path]') : message;
  return redactSecrets({ input: withoutPath }, { redactPii: true }).slice(0, 300);
}

async function readOr<T>({ packages, pluginId, operation, report, read, fallback }: {
  packages: PluginPackages; pluginId: string; operation: string; report: VaultDiagnostics; read: () => Promise<T>; fallback: T;
}): Promise<T> {
  const seen = recorded.get(packages) ?? new Set<string>();
  recorded.set(packages, seen);
  const key = `${operation} ${pluginId}`;
  try {
    const value = await read();
    seen.delete(key);
    return value;
  } catch (error) {
    if (!seen.has(key)) {
      seen.add(key);
      // The incident history has no plugin field; the id is a package name, not a credential.
      // Redacted and capped: this is a developer log line, never copy shown to the person.
      const redacted = safeReadFailure(error);
      console.warn(unreadPluginNotice, operation, pluginId, redacted);
      report({ operation, error });
    }
    return fallback;
  }
}

export async function pluginKeyDeclarations(packages: PluginPackages, report: VaultDiagnostics, installed: readonly InstalledPackage[] = packages.list()): Promise<KeyDeclaration[]> {
  const plugins = await Promise.all(installed.map(async (plugin) => {
    const shared = { packages, pluginId: plugin.id, report };
    const { cards, aliases } = await readOr({ ...shared, operation: 'vault.read-plugin-credentials',
      read: () => readPluginCredentials({ packages, pluginId: plugin.id }), fallback: { cards: [], aliases: [] } });
    const declared = await readOr({ ...shared, operation: 'vault.read-plugin-servers',
      read: () => installedServers(plugin, packages), fallback: plugin.mcpServers });
    const servers = declared.flatMap((server) => serverKey(plugin, server, cards));
    const rows = [...channelKey(plugin), ...servers, ...cardOnlyRows(plugin, cards, servers)];
    return aliases.length ? rows.map((row) => ({ ...row, credentialAliases: aliases })) : rows;
  }));
  return plugins.flat();
}
