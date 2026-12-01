import { randomUUID } from 'node:crypto';
import { McpAuthFailedError, admitRemoteTools, type McpSessionPort, type RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import type { McpGrantInput, McpSourceInput, McpSourceView } from '../contracts/external-mcp.ts';
import { fingerprintTool, mcpLimits, readEligible, type bindMcpConnection } from './external-mcp-connection.ts';
import type { ExternalMcpStore } from './external-mcp-store.ts';

type Source = ReturnType<ExternalMcpStore['list']>[number];
type Connection = { session?: McpSessionPort; tools: readonly RemoteToolDescriptor[]; status: McpSourceView['status'] };
type Connect = ReturnType<typeof bindMcpConnection>;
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
  source: Source; read: (id: string) => Connection; store: ExternalMcpStore;
}): McpSourceView {
  const { id, config } = source;
  const connection = read(id);
  const grants = store.grants({ id });
  return { id, label: config.label, transport: config.transport, status: connection.status,
    tools: connection.tools.map((tool) => ({ name: tool.name, description: tool.description?.slice(0, 300) ?? '',
      readEligible: readEligible({ tool }), grant: grantFor({ tool, grants }) })) };
}

function bindGrant({ read, store }: { read: (id: string) => Connection; store: ExternalMcpStore }) {
  return (input: McpGrantInput) => {
    const tool = read(input.id).tools.find(({ name }) => name === input.tool);
    if (input.grant && !tool) throw new Error('Check the connection before granting access.');
    if (tool && input.grant === 'read' && !readEligible({ tool })) throw new Error('This tool requires a write grant.');
    const fingerprint = tool ? fingerprintTool({ tool }) : '';
    store.setGrant({ ...input, fingerprint });
  };
}

export function createExternalMcp({ store, connect }: { store: ExternalMcpStore; connect: Connect }, { newId = randomUUID } = {}) {
  const connections = new Map<string, Connection>();
  const read = (id: string) => connections.get(id) ?? empty;
  const list = () => store.list().map((source) => toView({ source, read, store }));
  const checks = new Set<Promise<void>>();
  const check = async ({ id }: { id: string }) => {
    const source = store.list().find((source) => source.id === id);
    if (!source) throw new Error('MCP server was removed.');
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
  const remove = ({ id }: { id: string }) => {
    store.remove({ id });
    connections.get(id)?.session?.close({});
    connections.delete(id);
  };
  return { list, check, remove, grant: bindGrant({ read, store }),
    add: async (config: McpSourceInput) => {
      const id = newId();
      store.add({ id, config });
      await check({ id });
    },
    lookup: ({ id }: { id: string }) => {
      const source = store.list().find((entry) => entry.id === id);
      const connection = read(id);
      if (!source || connection.status !== 'ready' || !connection.session) return null;
      const grants = store.grants({ id });
      return { source, session: connection.session, tools: connection.tools, grantFor: (tool: RemoteToolDescriptor) => grantFor({ tool, grants }) };
    },
    close: async () => {
      for (const { session } of connections.values()) session?.close({});
      connections.clear();
      await Promise.allSettled(checks);
    },
  };
}
export type ExternalMcp = ReturnType<typeof createExternalMcp>;
