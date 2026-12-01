import { createHash, randomUUID } from 'node:crypto';
import { McpAuthFailedError, admitRemoteTools, type McpSessionPort, type RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import type { McpCredentialInput, McpGrantInput, McpSourceInput, McpSourceView } from '../contracts/external-mcp.ts';
import { fingerprintTool, mcpLimits, readEligible, type bindMcpConnection } from './external-mcp-connection.ts';
import type { ExternalMcpStore, McpCredentials } from './external-mcp-store.ts';

type Source = ReturnType<ExternalMcpStore['list']>[number];
type Connection = { session?: McpSessionPort; tools: readonly RemoteToolDescriptor[]; status: McpSourceView['status'] };
type Connect = ReturnType<typeof bindMcpConnection>;
type ReadConnection = (source: Source) => Connection;
const disabled: Connection = { tools: [], status: 'disabled' };
const empty: Connection = { tools: [], status: 'offline' };

async function probe({ source, connect, check }: { source: Source; connect: Connect; check: Connection }) {
  try {
    const session = await connect(source);
    check.session = session;
    const advertised = (await session.listTools()).slice(0, mcpLimits.maxTools);
    const config = { ...mcpLimits, connectionId: source.id, label: source.config.label,
      allowedToolNames: advertised.map(({ name }) => name), writeAllowedToolNames: advertised.map(({ name }) => name) };
    const { admitted } = admitRemoteTools({ tools: advertised, config });
    const validNames = new Set(admitted.map(({ remoteName }) => remoteName));
    check.tools = advertised.filter(({ name }) => validNames.has(name) && advertised.filter((tool) => tool.name === name).length === 1);
    check.status = 'ready';
  } catch (error) {
    check.session?.close({});
    delete check.session;
    check.status = error instanceof McpAuthFailedError ? 'sign-in-required' : 'offline';
  }
}

function grantFor({ tool, grants }: { tool: RemoteToolDescriptor; grants: ReturnType<ExternalMcpStore['grants']> }) {
  const grant = grants.get(tool.name);
  return grant?.fingerprint === fingerprintTool({ tool }) ? grant.mode : null;
}

function toView({ source, read, store }: {
  source: Source; read: ReadConnection; store: ExternalMcpStore;
}): McpSourceView {
  const { id, config } = source;
  const connection = read(source);
  const grants = store.grants({ id });
  return { id, label: config.label, transport: config.transport, status: connection.status,
    tools: connection.tools.map((tool) => ({ name: tool.name, description: tool.description?.slice(0, 300) ?? '',
      readEligible: readEligible({ tool }), grant: grantFor({ tool, grants }) })) };
}

function bindGrant({ read, store, find }: { read: ReadConnection; store: ExternalMcpStore; find: (id: string) => Source | undefined }) {
  return (input: McpGrantInput) => {
    const source = find(input.id);
    if (!source) throw new Error('MCP server was removed.');
    const tool = read(source).tools.find(({ name }) => name === input.tool);
    if (input.grant && !tool) throw new Error('Check the connection before granting access.');
    if (tool && input.grant === 'read' && !readEligible({ tool })) throw new Error('This tool requires a write grant.');
    const fingerprint = tool ? fingerprintTool({ tool }) : '';
    store.setGrant({ ...input, fingerprint });
  };
}

type McpPorts = { store: ExternalMcpStore; connect: Connect; credentials?: McpCredentials; pluginEnabled?: (input: { id: string }) => boolean };

function bindConnections({ store, connect, credentials, pluginEnabled }: McpPorts) {
  const connections = new Map<string, Connection>();
  const find = (id: string) => store.list().find((source) => source.id === id);
  const read: ReadConnection = ({ id, pluginId }) => {
    if (pluginId && !pluginEnabled?.({ id: pluginId })) return disabled;
    return connections.get(id) ?? empty;
  };
  const list = () => store.list().map((source) => ({
    ...toView({ source, read, store }), credential: credentials?.get({ id: source.id }),
  }));
  const checks = new Set<Promise<void>>();
  const check = async ({ id }: { id: string }) => {
    const source = find(id);
    if (!source) throw new Error('MCP server was removed.');
    if (read(source) === disabled) throw new Error('Enable the agent plugin before connecting.');
    connections.get(id)?.session?.close({});
    const pending: Connection = { status: 'checking', tools: [] };
    connections.set(id, pending);
    const work = probe({ source, connect, check: pending });
    checks.add(work);
    try { await work; } finally {
      checks.delete(work);
      if (connections.get(id) !== pending) pending.session?.close({});
    }
  };
  const disconnect = (id: string) => {
    connections.get(id)?.session?.close({});
    connections.delete(id);
  };
  return { list, check, disconnect, read, find, close: async () => {
    for (const id of connections.keys()) disconnect(id);
    await Promise.allSettled(checks);
  } };
}

function validCredentialTransport({ input, source }: { input: McpCredentialInput; source: Source }) {
  return input.credentialId === null || (source.config.transport === 'stdio') === Boolean(input.envName);
}

type PluginServer = { pluginId: string; server: string };
function pluginServerId({ pluginId, server }: PluginServer) {
  return createHash('sha256').update(JSON.stringify([pluginId, server])).digest('hex').slice(0, 28);
}

function reconcilePluginSources({ store, disconnect, id, servers }: {
  store: ExternalMcpStore; disconnect: (id: string) => void; id: string;
  servers: readonly { name: string; config: McpSourceInput | null }[];
}) {
  const current = new Map(servers.map(({ name, config }) => [pluginServerId({ pluginId: id, server: name }), config]));
  for (const source of store.list()) {
    if (source.pluginId !== id) continue;
    const next = current.get(source.id);
    if (JSON.stringify(next) === JSON.stringify(source.config)) continue;
    store.remove({ id: source.id });
    disconnect(source.id);
  }
}

function bindPluginConnection({ store, pluginEnabled, find, check }: Pick<McpPorts, 'store' | 'pluginEnabled'> &
  Pick<ReturnType<typeof bindConnections>, 'find' | 'check'>) {
  const stagePluginServer = (input: PluginServer & { config: McpSourceInput }) => {
    const { pluginId, config } = input;
    if (!pluginEnabled?.({ id: pluginId })) throw new Error('Enable the agent plugin before connecting.');
    const id = pluginServerId(input);
    const existing = find(id);
    if (!existing) store.add({ id, config, pluginId });
    else if (JSON.stringify(existing.config) !== JSON.stringify(config)) throw new Error('Remove the old MCP connection before reconnecting.');
    return id;
  };
  return {
    pluginServerId,
    stagePluginServer,
    connectPlugin: async (input: Parameters<typeof stagePluginServer>[0]) => {
      await check({ id: stagePluginServer(input) });
    },
  };
}

export function createExternalMcp(ports: McpPorts, { newId = randomUUID } = {}) {
  const { store } = ports;
  const { check, disconnect, find, read, list, close } = bindConnections(ports);
  const { credentials } = ports;
  return { list, check, close,
    disconnectServer: ({ id }: { id: string }) => disconnect(id),
    credentialRef: ({ id }: { id: string }) => credentials?.get({ id })?.id,
    attachCredential: (input: McpCredentialInput, { onlyIfEmpty = false } = {}) => {
      const source = find(input.id);
      if (!source || !credentials || read(source).status === 'disabled') throw new Error('This MCP server is unavailable.');
      if (onlyIfEmpty && credentials.get(input)) throw new Error('This MCP server already has a credential.');
      if (!validCredentialTransport({ input, source })) {
        throw new Error('Stdio credentials require an environment variable name.');
      }
      credentials.set(input);
      if (!onlyIfEmpty) disconnect(input.id);
    },
    disconnectSecret: ({ id }: { id: string }) => {
      for (const user of credentials?.users({ id }) ?? []) disconnect(user.id);
    },
    grant: bindGrant({ read, store, find }),
    remove: ({ id }: { id: string }) => { store.remove({ id }); disconnect(id); },
    disconnectPlugin: ({ id }: { id: string }) => {
      for (const source of store.list()) if (source.pluginId === id) disconnect(source.id);
    },
    reconcilePlugin: ({ id, servers }: Pick<Parameters<typeof reconcilePluginSources>[0], 'id' | 'servers'>) =>
      reconcilePluginSources({ store, disconnect, id, servers }),
    ...bindPluginConnection({ ...ports, find, check }),
    add: async (config: McpSourceInput) => {
      const id = newId();
      store.add({ id, config });
      await check({ id });
    },
    lookup: ({ id }: { id: string }) => {
      const source = find(id);
      if (!source) return null;
      const connection = read(source);
      if (connection.status !== 'ready' || !connection.session) return null;
      const grants = store.grants({ id });
      return { source, session: connection.session, tools: connection.tools, grantFor: (tool: RemoteToolDescriptor) => grantFor({ tool, grants }) };
    },
  };
}
export type ExternalMcp = ReturnType<typeof createExternalMcp>;
