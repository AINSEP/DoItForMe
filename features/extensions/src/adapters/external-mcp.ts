import { type ExtensionReporter } from '../core/tool-failure.ts';
import { CommandRefusal } from '@difm/commands';
import { createHash, randomUUID } from 'node:crypto';
import { McpAuthFailedError, admitRemoteTools, classifyPersonalToolCall, type McpSessionPort, type RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import { assertMcpCatalogBudget, assertMcpCatalogBytes, assertMcpCatalogCount, maxMcpDescriptionLength, McpCatalogBudgetError,
  uniqueMcpCatalogTools, type McpCredentialInput, type McpFailure,
  type McpGrantInput, type McpSourceInput, type McpSourceView, type McpToolAccess } from '@difm/contracts';
import { McpLaunchUnavailableError } from '@jini-ai/mcp/federation/stdio';
import { mcpFailure } from '../core/mcp-failure.ts';
import { fingerprintTool, readEligible, type bindMcpConnection } from './external-mcp-connection.ts';
import { mcpLimits } from '../core/mcp-limits.ts';
import type { ExternalMcpStore, McpCredentials, McpSource as Source } from './external-mcp-store.ts';
import type { McpConnectionAdapter } from './external-mcp-adapter.ts';
import { idleSession } from './plugins/idle-session.ts';
import type { PluginServerRecord } from './plugins/bundled-stdio.ts';

type Connection = { session?: McpSessionPort; touch?: () => void; tools: readonly RemoteToolDescriptor[]; status: McpSourceView['status']; verifiedAt?: string; failure?: McpFailure };
type Connect = ReturnType<typeof bindMcpConnection>;
type ReadConnection = (source: Source) => Connection;
const disabled: Connection = { tools: [], status: 'disabled' };
const empty: Connection = { tools: [], status: 'offline' };

function admittedCatalog(source: Source, advertised: readonly RemoteToolDescriptor[]) {
  assertMcpCatalogBudget(advertised);
  const tools = uniqueMcpCatalogTools(advertised);
  const names = tools.map(({ name }) => name);
  const config = { ...mcpLimits, connectionId: source.id, label: source.config.label,
    allowedToolNames: names, writeAllowedToolNames: names };
  const { admitted } = admitRemoteTools({ tools, config });
  const validNames = new Set(admitted.map(({ remoteName }) => remoteName));
  return tools.filter(({ name }) => validNames.has(name));
}

async function probe({ source, connect, check, report }: { source: Source; connect: Connect; check: Connection; report?: ExtensionReporter }) {
  try {
    const session = await connect(source);
    check.session = session;
    check.tools = admittedCatalog(source, await session.listTools());
    if (source.pluginId) {
      const lease = idleSession(Promise.resolve(session), () => {
        delete check.session;
        delete check.touch;
        if (check.status === 'ready') check.status = 'stale';
      }, report);
      check.touch = lease.touch;
      check.session = { ...session, listTools: () => lease.use((live) => live.listTools()),
        callTool: (input, options) => lease.use((live) => live.callTool(input, options)), close: () => lease.close() };
    }
    check.status = 'ready';
    delete check.failure;
    check.verifiedAt = new Date().toISOString();
  } catch (error) {
    closeSession(check.session, report);
    if (!(error instanceof McpAuthFailedError)) report?.({ operation: 'extensions.mcp.probe', error });
    delete check.session;
    check.status = error instanceof McpAuthFailedError ? 'sign-in-required' : 'offline';
    if (check.status === 'offline') check.failure = mcpFailure(error, { launchUnavailable: error instanceof McpLaunchUnavailableError });
  }
}

function closeSession(session: McpSessionPort | undefined, report?: ExtensionReporter) {
  void session?.close({}).catch((error: unknown) => report?.({ operation: 'extensions.mcp.close', error }));
}

function grantFor({ tool, grants }: { tool: RemoteToolDescriptor; grants: ReturnType<ExternalMcpStore['grants']> }) {
  const grant = grants.get(tool.name);
  return grant?.fingerprint === fingerprintTool({ tool }) ? grant.mode : null;
}

type ReadEligibility = (input: { source: Source; tool: RemoteToolDescriptor }) => boolean;

type AccessInput = { source: Source; tool: RemoteToolDescriptor; args?: Record<string, unknown>; canRead: ReadEligibility };

function readGrantEligible({ source, tool, args = {}, canRead }: AccessInput) {
  return canRead({ source, tool })
    && classifyPersonalToolCall({ toolName: tool.name, args, annotations: tool.annotations }).confirmation === 'none';
}

/** A cardless view also requires an explicit read hint, which older saved read grants did not require. */
function accessOf(input: AccessInput): McpToolAccess {
  return input.tool.annotations?.readOnlyHint === true && readGrantEligible(input) ? 'read' : 'write';
}

function toView({ source, read, canRead, store }: { source: Source; read: ReadConnection; canRead: ReadEligibility; store: ExternalMcpStore }): McpSourceView {
  const { id, config } = source;
  const connection = read(source);
  const grants = store.grants({ id });
  return { id, label: config.label, ...(source.pluginId ? { pluginManaged: true } : {}), transport: config.transport,
    ...(config.transport === 'http' && !source.pluginId ? { url: config.url } : {}), status: connection.status, verifiedAt: connection.verifiedAt,
    ...(connection.status === 'offline' && connection.failure ? { failure: connection.failure } : {}),
    ...(source.managedStdio ? { pluginOAuth: true } : {}),
    toolsStale: Boolean(connection.verifiedAt && connection.status !== 'ready'),
    tools: connection.tools.map((tool) => ({ name: tool.name, description: tool.description ?? '', access: accessOf({ source, tool, canRead }), grant: grantFor({ tool, grants }) })) };
}

function bindGrant({ read, store, find, canRead }: {
  read: ReadConnection; store: ExternalMcpStore; find: (id: string) => Source | undefined; canRead: ReadEligibility;
}) {
  return (input: McpGrantInput) => {
    const source = find(input.id);
    if (!source) throw new Error('MCP server was removed.');
    const connection = read(source);
    const tool = connection.tools.find(({ name }) => name === input.tool);
    if (input.grant && (connection.status !== 'ready' || !tool)) throw new Error('Check the connection before granting access.');
    if (tool && input.grant === 'read' && !canRead({ source, tool })) throw new Error('This tool requires a write grant.');
    const fingerprint = tool ? fingerprintTool({ tool }) : '';
    store.setGrant({ ...input, fingerprint });
  };
}

type McpPorts = { report?: ExtensionReporter; store: ExternalMcpStore; connect: Connect; credentials?: McpCredentials; adapter?: McpConnectionAdapter; pluginEnabled?: (input: { id: string }) => boolean };

/** The saved tool catalog with the live status, and the failure reason when the last check failed. */
function withCatalog({ cached, connection }: { cached: Pick<Connection, 'tools' | 'verifiedAt'>; connection?: Connection }): Connection {
  try {
    assertMcpCatalogCount(cached.tools.length);
    // The previous catalog format stored full descriptions even when the UI showed a preview.
    const tools = cached.tools.map((tool) => {
      const { description } = tool;
      return description && description.length > maxMcpDescriptionLength
        ? { ...tool, description: description.slice(0, maxMcpDescriptionLength) }
        : tool;
    });
    assertMcpCatalogBytes(tools);
    return { ...cached, tools, status: connection?.status ?? 'stale',
      ...(connection?.failure ? { failure: connection.failure } : {}) };
  } catch (error) {
    if (!(error instanceof McpCatalogBudgetError)) throw error;
    return { ...empty, failure: mcpFailure(error) };
  }
}

function bindConnections({ store, connect, credentials, pluginEnabled, adapter, report }: McpPorts) {
  const connections = new Map<string, Connection>();
  const find = (id: string) => store.list().find((source) => source.id === id);
  const read: ReadConnection = ({ id, pluginId }) => {
    if (pluginId && !pluginEnabled?.({ id: pluginId })) return disabled;
    const connection = connections.get(id);
    if (connection?.status === 'ready') return connection;
    const cached = store.catalog({ id });
    if (!cached) return connection ?? empty;
    return withCatalog({ cached, connection });
  };
  const canRead: ReadEligibility = ({ source, tool }) => readEligible({ tool }) && !adapter?.requiresWrite({ source, tool });
  const list = () => store.list().map((source) => ({
    ...toView({ source, read, canRead, store }), credential: credentials?.get({ id: source.id }),
  }));
  const checking = new Map<string, Promise<void>>();
  const checks = new Set<Promise<void>>();
  const check = async ({ id }: { id: string }) => {
    const source = find(id);
    if (!source) throw new Error('MCP server was removed.');
    if (read(source) === disabled) throw new Error('Enable the agent plugin before connecting.');
    const existing = checking.get(id);
    if (existing) return existing;
    closeSession(connections.get(id)?.session, report);
    const pending: Connection = { status: 'checking', tools: [] };
    connections.set(id, pending);
    const work = probe({ source, connect, check: pending, report }).then(() => {
      if (connections.get(id) !== pending) {
        closeSession(pending.session, report);
        return;
      }
      if (pending.verifiedAt) store.saveCatalog({ id, tools: pending.tools, verifiedAt: pending.verifiedAt });
    });
    checking.set(id, work);
    checks.add(work);
    try { await work; } finally {
      checks.delete(work);
      if (checking.get(id) === work) checking.delete(id);
    }
  };
  const disconnect = (id: string) => {
    closeSession(connections.get(id)?.session, report);
    connections.delete(id);
    checking.delete(id);
  };
  return { list, check, disconnect, read, find, canRead, close: async () => {
    for (const id of connections.keys()) disconnect(id);
    await Promise.allSettled(checks);
  } };
}

function validCredentialTransport({ input, source }: { input: McpCredentialInput; source: Source }) {
  return input.credentialId === null || (source.config.transport === 'stdio') === Boolean(input.envName);
}

type PluginServer = { pluginId: string; server: string };
export function pluginServerId({ pluginId, server }: PluginServer) {
  return createHash('sha256').update(JSON.stringify([pluginId, server])).digest('hex').slice(0, 28);
}

function reconcilePluginSources({ store, remove, id, servers }: {
  store: ExternalMcpStore; remove: (input: { id: string }) => void; id: string;
  servers: readonly PluginServerRecord[];
}) {
  const current = new Map(servers.map((server) => [pluginServerId({ pluginId: id, server: server.name }), server]));
  for (const source of store.list()) {
    if (source.pluginId !== id) continue;
    const next = current.get(source.id);
    if (next && samePluginConfig({ existing: source, next })) continue;
    remove({ id: source.id });
  }
}

function samePluginConfig({ existing, next }: { existing: Source; next: Pick<PluginServerRecord, 'config' | 'managedStdio'> }) {
  return JSON.stringify(existing.config) === JSON.stringify(next.config) &&
    JSON.stringify(existing.managedStdio) === JSON.stringify(next.managedStdio);
}

function bindPluginConnection({ store, pluginEnabled, adapter, find, check, disconnect }: Pick<McpPorts, 'store' | 'pluginEnabled' | 'adapter'> &
  Pick<ReturnType<typeof bindConnections>, 'find' | 'check' | 'disconnect'>) {
  const stagePluginServer = (input: PluginServer & Pick<Source, 'config' | 'managedStdio'>) => {
    const { pluginId, config, managedStdio } = input;
    if (!pluginEnabled?.({ id: pluginId })) throw new Error('Enable the agent plugin before connecting.');
    const id = pluginServerId(input);
    const existing = find(id);
    if (!existing) store.add({ id, config, pluginId, managedStdio });
    else if (!samePluginConfig({ existing, next: input })) throw new Error('Remove the old MCP connection before reconnecting.');
    return id;
  };
  return {
    pluginServerId,
    stagePluginServer,
    connectPlugin: async (input: Parameters<typeof stagePluginServer>[0]) => {
      const id = stagePluginServer(input);
      if (input.managedStdio) disconnect(id);
      await adapter?.authorize({ id, config: input.config, pluginId: input.pluginId, managedStdio: input.managedStdio });
      await check({ id });
    },
  };
}

function bindCredentialControls({ credentials, find, read, disconnect }: Pick<McpPorts, 'credentials'> &
  Pick<ReturnType<typeof bindConnections>, 'find' | 'read' | 'disconnect'>) {
  const credentialSource = (id: string) => {
    const source = find(id);
    if (!source || read(source).status === 'disabled') throw new Error('This MCP server is unavailable.');
    if (source.managedStdio) throw new Error('Use the plugin sign-in card for this server.');
    return source;
  };
  return {
    disconnectServer: ({ id }: { id: string }) => disconnect(id),
    credentialRef: ({ id }: { id: string }) => credentials?.get({ id })?.id,
    attachCredential: (input: McpCredentialInput, { onlyIfEmpty = false } = {}) => {
      const source = credentialSource(input.id);
      if (!credentials) throw new Error('This MCP server is unavailable.');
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
  };
}

/** The servers the owner adds by hand: save and connect, and the browser sign-in they ask for. */
function bindOwnerSources({ store, adapter, find, check, disconnect }: Pick<McpPorts, 'store' | 'adapter'> &
  Pick<ReturnType<typeof bindConnections>, 'find' | 'check' | 'disconnect'>, newId: () => string) {
  return {
    add: async (config: McpSourceInput) => {
      const id = newId();
      store.add({ id, config });
      await check({ id });
      return { id };
    },
    signIn: async ({ id }: { id: string }) => {
      const source = find(id);
      if (!source || source.pluginId || source.config.transport !== 'http') {
        throw new CommandRefusal('INPUT', 'Browser sign-in is for HTTP servers you added. Plugin servers sign in from Agent Plugins.');
      }
      await adapter?.authorize(source);
      disconnect(id);
      await check({ id });
    },
  };
}

export function createExternalMcp(ports: McpPorts, { newId = randomUUID } = {}) {
  const { store, adapter, credentials } = ports;
  const { check, disconnect, find, read, list, close, canRead } = bindConnections(ports);
  store.onAddressPurged((url) => adapter?.forget({ id: url, config: { transport: 'http', url, label: url } }));
  const remove = ({ id }: { id: string }) => {
    const source = find(id);
    if (source) adapter?.forget(source);
    store.remove({ id });
    disconnect(id);
  };
  const catalog = ({ id }: { id: string }) => {
    const source = find(id);
    if (!source) return null;
    const connection = read(source);
    if (connection.status === 'disabled') return null;
    const grants = store.grants({ id });
    const accessFor = (tool: RemoteToolDescriptor, args?: Record<string, unknown>) => accessOf({ source, tool, args, canRead });
    return { ...connection, source, accessFor, grantFor: (tool: RemoteToolDescriptor, args?: Record<string, unknown>) => {
      const grant = grantFor({ tool, grants });
      return grant === 'read' && !readGrantEligible({ source, tool, args, canRead }) ? null : grant;
    } };
  };
  const refreshTool = bindToolRefresh({ catalog, check });
  return { list, check, close, remove, catalog, refreshTool, policy: (source: Source) => adapter?.policy(source),
    externalSources: () => store.list().flatMap(({ id, pluginId, config }) => pluginId ? [] : [{ id, config }]),
    oauthConfigured: ({ id }: { id: string }) => {
      const source = find(id);
      return Boolean(source && adapter?.configured?.(source));
    },
    ...bindCredentialControls({ credentials, find, read, disconnect }),
    grant: bindGrant({ read, store, find, canRead: ({ source, tool }) => readGrantEligible({ source, tool, canRead }) }),
    disconnectPlugin: ({ id }: { id: string }) => {
      adapter?.cancel({ pluginId: id });
      for (const source of store.list()) if (source.pluginId === id) disconnect(source.id);
    },
    reconcilePlugin: ({ id, servers }: Pick<Parameters<typeof reconcilePluginSources>[0], 'id' | 'servers'>) =>
      reconcilePluginSources({ store, remove, id, servers }),
    ...bindPluginConnection({ ...ports, find, check, disconnect }),
    ...bindOwnerSources({ store, adapter, find, check, disconnect }, newId),
    lookup: ({ id }: { id: string }) => {
      const connection = catalog({ id });
      if (connection?.status !== 'ready' || !connection.session) return null;
      connection.touch?.();
      return { ...connection, session: connection.session };
    },
  };
}

type Catalog = Connection & { source: Source; accessFor: (tool: RemoteToolDescriptor) => McpToolAccess };

/** Reconnects a saved server for one of its tools. `explicit` callers (views and other unattended reads) may only read. */
function bindToolRefresh({ catalog, check }: {
  catalog: (input: { id: string }) => Catalog | null;
  check: (input: { id: string }) => Promise<void>;
}) {
  return async ({ id, name, explicit, signal }: {
    id: string; name: string; explicit?: boolean; signal: AbortSignal;
  }) => {
    const current = catalog({ id });
    if (!current || current.status === 'ready') return;
    const original = current.tools.find((tool) => tool.name === name);
    if (!original || (explicit && current.accessFor(original) !== 'read')) return;
    signal.throwIfAborted();
    await check({ id });
    signal.throwIfAborted();
    const refreshed = catalog({ id });
    if (refreshed?.status !== 'ready') throw new Error('Could not reconnect this MCP tool. Check the connection in Connectors.');
    // The cached descriptor may already have set the command's risk or been shown in a card.
    const tool = refreshed.tools.find((entry) => entry.name === name);
    if (!tool || fingerprintTool({ tool }) !== fingerprintTool({ tool: original })) {
      throw new CommandRefusal('CHANGED', 'This MCP tool changed on reconnect. Review a new request.');
    }
  };
}
export type ExternalMcp = ReturnType<typeof createExternalMcp>;
