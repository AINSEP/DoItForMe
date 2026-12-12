import { describeFailure } from '../failures.ts';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { createAgentPluginLayout, createAgentPluginLifecycle, parseAgentPluginMcpConfig, type McpServerConfig, type PackAgentPluginDirectoryOptional } from '@jini-ai/agent-plugins/lifecycle';
import { createNodeAgentPluginEffects } from '@jini-ai/node-adapters/agent-plugins';
import { writeJsonFileAtomicAsync } from '@jini-ai/platform/fs';
import { readBootIdentity, withFileLock } from '@jini-ai/platform/fs/file-lock';
import { readPluginArchive } from '@jini-ai/plugins/host/node';
import type { PluginOAuth } from '@difm/contracts';
import type { InstalledPackage } from '@difm/contracts';
import { mcpSourceInput } from '@difm/contracts';
import { archiveReader } from './archive.ts';
import { readPluginContributions } from './contributions.ts';
import { readBundledStdio, type PluginServerRecord } from './bundled-stdio.ts';
import { declaresBearerKey, pluginCredentialCards } from './credential-declarations.ts';

const workspaceId = 'difm';
const unbound = async (): Promise<never> => { throw new Error('This plugin operation is unavailable in Do It For Me.'); };

export function bindAgentPackages({ userData }: { userData: string }) {
  const layout = createAgentPluginLayout({ root: path.join(userData, 'agent-plugins') });
  const lifecycle = createAgentPluginLifecycle({
    ...createNodeAgentPluginEffects({ withFileLock, writeJsonFileAtomicAsync, readBootIdentity }),
    layout, productName: 'Do It For Me', extensionNamespace: 'difm', bundledArchiveMagic: 'DIFMPKG1\n',
    seededEnabledPluginIds: new Set(), retiredBundledPlugins: new Map(), deliveryMode: 'pointer',
    formatPluginToolPointer: ({ pluginId, skill }) => `Use read_installed_plugin with id ${pluginId}${skill ? ` and skill ${skill}` : ''}.`,
    fetch: unbound, outboundGuard: { assertAllowed: unbound },
    mcpProvisioning: { provision: unbound, setEnabled: unbound, remove: unbound, notifyRosterChanged: unbound },
  });
  const reader = ({ bundled }: { bundled: boolean }) => bundled ? lifecycle.createBundledSourceArchiveReader({}) : archiveReader;
  return {
    rank: lifecycle.rankInstalledAgentPlugins,
    pack: ({ sourceDir }: { sourceDir: string }, options: PackAgentPluginDirectoryOptional = { allowPaths: ['plugin.json', 'skills'] }) =>
      lifecycle.packAgentPluginDirectory({ sourceDir }, options),
    files: ({ bytes, bundled }: { bytes: Uint8Array; bundled: boolean }) => readPluginArchive({ archive: bytes, reader: reader({ bundled }) }),
    load: ({ bytes, bundled, previewOnly }: { bytes: Uint8Array; bundled: boolean; previewOnly: boolean }) => lifecycle.installAgentPlugin({
      archive: bytes, expectedSha256: createHash('sha256').update(bytes).digest('hex'), archiveReader: reader({ bundled }), layout, workspaceId,
    }, { previewOnly, pruneSupersededRevisions: false }),
    remove: ({ id }: { id: string }) => lifecycle.uninstallAgentPlugin({ layout, workspaceId, pluginId: id }),
  };
}

function toSource({ label, config }: { label: string; config: McpServerConfig }) {
  const input = config.type === 'stdio' ? stdioSource({ label, config }) : httpSource({ label, config });
  return mcpSourceInput.safeParse(input).data ?? null;
}

function stdioSource({ label, config }: { label: string; config: Extract<McpServerConfig, { type: 'stdio' }> }) {
  if (config.cwd || Object.keys(config.env ?? {}).length) return null;
  return { label, transport: 'stdio', command: config.command, args: config.args ?? [] };
}

function httpSource({ label, config }: { label: string; config: Exclude<McpServerConfig, { type: 'stdio' }> }) {
  if (config.type !== 'streamable-http' || (config.authMode === 'oauth' && !config.tokenAuth) || Object.keys(config.headers ?? {}).length) return null;
  return { label, transport: 'http', url: config.url };
}

export function readAgentPackageServers({ files, id }: { files: ReadonlyMap<string, Buffer>; id: string }, { namespace = 'difm', bundled = false, localDirectory }: { namespace?: string; bundled?: boolean; localDirectory?: string } = {}): PluginServerRecord[] {
  const configFile = files.get('mcp.json');
  if (!configFile) return [];
  let value: unknown;
  try { value = JSON.parse(configFile.toString('utf8')); }
  catch (error) { throw describeFailure(error, 'mcp.json must contain valid JSON.'); }
  const manifestFile = files.get('plugin.json');
  if (!manifestFile) throw new Error('Put plugin.json and mcp.json at the root of the ZIP.');
  const pluginManifest: unknown = JSON.parse(manifestFile.toString('utf8'));
  const parsed = parseAgentPluginMcpConfig({ value, extensionNamespace: namespace }, {
    pluginManifest,
    readServerMetadata: ({ value, server }) => ({
      ...value, ...(Object.hasOwn(value, 'tokenAuth') || !Object.hasOwn(server, 'tokenAuth') ? {} : { tokenAuth: server['tokenAuth'] }),
    }),
  });
  if (!parsed.ok) throw new Error(`Invalid mcp.json: ${parsed.errors.join(' ')}`);
  const contributions = bundled ? readPluginContributions({ files }) : undefined;
  return parsed.config.serverIds.map((name) => {
    const config = Object.hasOwn(parsed.config.servers, name) ? parsed.config.servers[name] : undefined;
    if (!config || name.length > 128) throw new Error(`Invalid MCP server declaration: ${name.slice(0, 128)}.`);
    const managed = readBundledStdio({ id, name, config, manifest: pluginManifest, files, directory: localDirectory });
    if (managed) return managed;
    const oauth = serverOAuth({ name, config, manifestFile, bundled, declared: contributions?.oauth });
    const server = describeServer({ id, name, config, oauth, localEntry: bundled ? bundledEntry({ config, files }) : undefined });
    return bundled ? addWriteDeclarations(server, config) : server;
  });
}

function serverOAuth({ name, config, manifestFile, bundled, declared }: {
  name: string; config: McpServerConfig; manifestFile: Buffer; bundled: boolean; declared?: Record<string, PluginOAuth>;
}) {
  if (declared && Object.hasOwn(declared, name)) return declared[name];
  if (bundled) return bundledOAuthCard({ config, name, raw: manifestFile.toString('utf8') });
}

function bundledOAuthCard({ config, name, raw }: { config: McpServerConfig; name: string; raw: string }): PluginOAuth | undefined {
  if (config.type !== 'streamable-http' || config.tokenAuth) return;
  const card = pluginCredentialCards(raw).find(({ saveKind, providerId, saveTarget }) => saveKind === 'oauth' && (saveTarget ?? providerId) === name);
  if (!card?.baseUrl) return;
  const origin = new URL(config.url).origin;
  if (origin !== new URL(card.baseUrl).origin) return;
  return { origins: [origin], title: card.title, description: card.intro ?? card.title, label: card.label, helpUrl: card.helpUrl,
    // A portable sign-in card does not grant tool access or declare a desktop read allowlist.
    readTools: [], confirmation: 'Review the exact arguments for this protected tool call.' };
}

function addWriteDeclarations(server: InstalledPackage['mcpServers'][number], config: McpServerConfig) {
  const writeTools = config.type === 'stdio' ? undefined : config.defaultTools?.write;
  return writeTools?.length ? { ...server, writeTools } : server;
}

function oauthSource({ name, config, oauth }: { name: string; config: McpServerConfig; oauth?: PluginOAuth }) {
  if (!oauth || config.type !== 'streamable-http' || Object.keys(config.headers ?? {}).length) return;
  if (!oauth.origins.includes(new URL(config.url).origin)) return;
  return { name, oauth, config: mcpSourceInput.parse({ label: oauth.label, transport: 'http', url: config.url }),
    connectCard: { title: oauth.title, description: oauth.description } };
}

function describeServer({ id, name, config, oauth, localEntry }: {
  id: string; name: string; config: McpServerConfig; oauth?: PluginOAuth; localEntry?: string;
}): InstalledPackage['mcpServers'][number] {
  const connected = oauthSource({ name, config, oauth });
  if (connected) return connected;
  if (localEntry) return { name, config: null, localEntry };
  return remoteServer(name, `${id} / ${name}`.slice(0, 80), config);
}

function usesVaultHeader(config: McpServerConfig): config is Exclude<McpServerConfig, { type: 'stdio' }> {
  return config.type === 'streamable-http' && !config.tokenAuth && config.authMode !== 'oauth' &&
    config.url.startsWith('https://') && declaresBearerKey(config.headers ?? {});
}

function remoteServer(name: string, label: string, config: McpServerConfig) {
  if (usesVaultHeader(config)) {
    const source = mcpSourceInput.safeParse({ label, transport: 'http', url: config.url });
    if (source.success) return { name, config: source.data, bearer: true };
  }
  const source = toSource({ label, config });
  return { name, config: source, ...(source?.transport === 'http' && config.type === 'streamable-http' && config.tokenAuth ? { bearer: true, tokenAuth: { helpUrl: config.tokenAuth.helpUrl, probeUrl: config.tokenAuth.probeUrl } } : {}) };
}

function bundledEntry({ config, files }: { config: McpServerConfig; files: ReadonlyMap<string, Buffer> }) {
  if (config.type !== 'stdio' || config.command !== 'node' || config.cwd) return;
  if (Object.keys(config.env ?? {}).length) return;
  return declaredEntry({ args: config.args ?? [], files });
}

function declaredEntry({ args, files }: { args: readonly string[]; files: ReadonlyMap<string, Buffer> }) {
  if (args.length !== 1) return;
  const entry = /^\.\/([\w-]+\.mjs)$/u.exec(args[0]!)?.[1];
  if (entry === undefined) return;
  return files.has(entry) ? entry : undefined;
}
