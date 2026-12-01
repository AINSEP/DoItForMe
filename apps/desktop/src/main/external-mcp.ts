import { createHash, randomUUID } from 'node:crypto';
import { McpAuthFailedError, admitRemoteTools, type McpSessionPort, type RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import type { McpGrantInput, McpSourceInput, McpSourceView } from '../contracts/external-mcp.ts';
import type { McpConnectionAdapter } from './external-mcp-adapter.ts';
import { fingerprintTool, mcpLimits, readEligible, type bindMcpConnection } from './external-mcp-connection.ts';
import type { ExternalMcpStore, McpSource as Source } from './external-mcp-store.ts';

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

type ReadEligibility = (input: { source: Source; tool: RemoteToolDescriptor }) => boolean;

function toView({ source, read, store, canRead }: {
  source: Source; read: ReadConnection; store: ExternalMcpStore; canRead: ReadEligibility;
}): McpSourceView {
  const { id, config } = source;
  const connection = read(source);
  const grants = store.grants({ id });
  return { id, label: config.label, transport: config.transport, status: connection.status,
    tools: connection.tools.map((tool) => ({ name: tool.name, description: tool.description?.slice(0, 300) ?? '',
      readEligible: canRead({ source, tool }), grant: grantFor({ tool, grants }) })) };
}

function bindGrant({ read, store, find, canRead }: {
  read: ReadConnection; store: ExternalMcpStore; find: (id: string) => Source | undefined; canRead: ReadEligibility;
}) {
  return (input: McpGrantInput) => {
    const source = find(input.id);
    if (!source) throw new Error('MCP server was removed.');
    const tool = read(source).tools.find(({ name }) => name === input.tool);
    if (input.grant && !tool) throw new Error('Check the connection before granting access.');
    if (tool && input.grant === 'read' && !canRead({ source, tool })) throw new Error('This tool requires a write grant.');
    const fingerprint = tool ? fingerprintTool({ tool }) : '';
    store.setGrant({ ...input, fingerprint });
  };
}

function pluginConnectionId({ pluginId, server }: { pluginId: string; server: string }) {
  return createHash('sha256').update(JSON.stringify([pluginId, server])).digest('hex').slice(0, 28);
}

function reconcilePluginSources({ store, remove, id, servers }: {
  store: ExternalMcpStore; remove: (input: { id: string }) => void; id: string;
  servers: readonly { name: string; config: McpSourceInput | null }[];
}) {
  const current = new Map(servers.map(({ name, config }) => [pluginConnectionId({ pluginId: id, server: name }), config]));
  for (const source of store.list()) {
    if (source.pluginId !== id) continue;
    const next = current.get(source.id);
    if (JSON.stringify(next) === JSON.stringify(source.config)) continue;
    remove({ id: source.id });
  }
}

type McpPorts = { store: ExternalMcpStore; connect: Connect; pluginEnabled?: (input: { id: string }) => boolean; adapter?: McpConnectionAdapter };

function bindConnections({ store, connect, pluginEnabled, adapter }: McpPorts) {
  const connections = new Map<string, Connection>();
  const find = (id: string) => store.list().find((source) => source.id === id);
  const read: ReadConnection = ({ id, pluginId }) => {
    if (pluginId && !pluginEnabled?.({ id: pluginId })) return disabled;
    return connections.get(id) ?? empty;
  };
  const canRead: ReadEligibility = ({ source, tool }) => readEligible({ tool }) && !adapter?.requiresWrite({ source, tool });
  const list = () => store.list().map((source) => toView({ source, read, store, canRead }));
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
  return { list, check, disconnect, read, find, canRead, close: async () => {
    for (const id of connections.keys()) disconnect(id);
    await Promise.allSettled(checks);
  } };
}

export function createExternalMcp(ports: McpPorts, { newId = randomUUID } = {}) {
  const { store, adapter } = ports;
  const { check, disconnect, find, read, list, close, canRead } = bindConnections(ports);
  const remove = ({ id }: { id: string }) => {
    const source = find(id);
    if (source) adapter?.forget(source);
    store.remove({ id });
    disconnect(id);
  };
  return { list, check, close, remove, policy: (source: Source) => adapter?.policy(source), grant: bindGrant({ read, store, find, canRead }),
    disconnectPlugin: ({ id }: { id: string }) => {
      adapter?.cancel({ pluginId: id });
      for (const source of store.list()) if (source.pluginId === id) disconnect(source.id);
    },
    reconcilePlugin: ({ id, servers }: Pick<Parameters<typeof reconcilePluginSources>[0], 'id' | 'servers'>) =>
      reconcilePluginSources({ store, remove, id, servers }),
    connectPlugin: async ({ pluginId, server, config }: { pluginId: string; server: string; config: McpSourceInput }) => {
      if (!ports.pluginEnabled?.({ id: pluginId })) throw new Error('Enable the agent plugin before connecting.');
      const id = pluginConnectionId({ pluginId, server });
      if (!find(id)) store.add({ id, config, pluginId });
      await adapter?.authorize({ id, config, pluginId });
      await check({ id });
    },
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
      return { source, session: connection.session, tools: connection.tools, grantFor: (tool: RemoteToolDescriptor) => {
        const grant = grantFor({ tool, grants });
        return grant === 'read' && !canRead({ source, tool }) ? null : grant;
      } };
    },
  };
}
export type ExternalMcp = ReturnType<typeof createExternalMcp>;
