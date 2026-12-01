import { createHash } from 'node:crypto';
import path from 'node:path';
import { createAgentPluginLayout, createAgentPluginLifecycle, parseAgentPluginMcpConfig, type McpServerConfig, type PackAgentPluginDirectoryOptional } from '@jini-ai/agent-plugins/lifecycle';
import { createNodeAgentPluginEffects } from '@jini-ai/node-adapters/agent-plugins';
import { writeJsonFileAtomicAsync } from '@jini-ai/platform/fs';
import { readBootIdentity, withFileLock } from '@jini-ai/platform/fs/file-lock';
import { readPluginArchive } from '@jini-ai/plugins/host/node';
import { mcpSourceInput } from '../../contracts/external-mcp.ts';
import { archiveReader } from './archive.ts';
import { readBundledStdio, type PluginServerRecord } from './bundled-stdio.ts';
import { higgsfieldConnectCard } from './higgsfield-package.ts';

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

function readUnmanagedServer({ id, name, config, manifest, namespace }: {
  id: string; name: string; config: McpServerConfig; manifest: unknown; namespace: string;
}): PluginServerRecord {
  const card = namespace === 'jini' ? higgsfieldConnectCard({ id, name, config, manifest }) : undefined;
  if (card) return card;
  const source = toSource({ label: `${id} / ${name}`.slice(0, 80), config });
  return { name, config: source, ...(source?.transport === 'http' && config.type === 'streamable-http' && config.tokenAuth ? { bearer: true } : {}) };
}

export function readAgentPackageServers({ files, id }: { files: ReadonlyMap<string, Buffer>; id: string },
  { namespace = 'difm', localDirectory }: { namespace?: string; localDirectory?: string } = {}): PluginServerRecord[] {
  const configFile = files.get('mcp.json');
  if (!configFile) return [];
  let value: unknown;
  try { value = JSON.parse(configFile.toString('utf8')); }
  catch { throw new Error('mcp.json must contain valid JSON.'); }
  const manifestFile = files.get('plugin.json');
  if (!manifestFile) throw new Error('Put plugin.json and mcp.json at the root of the ZIP.');
  const pluginManifest: unknown = JSON.parse(manifestFile.toString('utf8'));
  const parsed = parseAgentPluginMcpConfig({ value, extensionNamespace: namespace }, { pluginManifest });
  if (!parsed.ok) throw new Error(`Invalid mcp.json: ${parsed.errors.join(' ')}`);
  return parsed.config.serverIds.map((name) => {
    const config = Object.hasOwn(parsed.config.servers, name) ? parsed.config.servers[name] : undefined;
    if (!config || name.length > 128) throw new Error(`Invalid MCP server declaration: ${name.slice(0, 128)}.`);
    return readBundledStdio({ id, name, config, manifest: pluginManifest, files, directory: localDirectory }) ??
      readUnmanagedServer({ id, name, config, manifest: pluginManifest, namespace });
  });
}
