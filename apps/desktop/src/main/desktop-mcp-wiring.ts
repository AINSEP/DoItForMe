import type { DatabaseSync } from 'node:sqlite';
import type { BrowserWindow, Dialog, Shell } from 'electron';
import { bindDesktopMcpVault } from './desktop-vault-wiring.ts';
import type { ConnectionSecrets } from './external-mcp-credentials.ts';
import { bindMcpConnection } from './external-mcp-connection.ts';
import { createExternalMcpStore } from './external-mcp-store.ts';
import { createExternalMcp, pluginServerId } from './external-mcp.ts';
import type { ChatAgUi } from './chat-ipc.ts';
import { bindMcpConfirmation } from './external-mcp-confirmation.ts';
import { bindLocalPluginMcp } from './plugins/local-mcp.ts';
import { withPluginOAuthProxy } from './plugins/oauth-proxy.ts';
import { bindMcpOAuth } from './external-mcp-oauth.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { PluginSecretRefs } from './secret-refs.ts';
import type { McpConnectionAdapter } from './external-mcp-adapter.ts';
import { bindBundledStdioOAuth, isManagedStdio } from './plugins/bundled-stdio-oauth.ts';
import type { DesktopSecrets } from './secrets.ts';

function withDeclaredWrites({ adapter, packages }: {
  adapter: McpConnectionAdapter; packages: PluginPackages;
}): McpConnectionAdapter {
  return {
    ...adapter,
    requiresWrite: ({ source, tool }) => {
      if (adapter.requiresWrite({ source, tool })) return true;
      if (!source.pluginId || !packages.enabled({ id: source.pluginId })) return false;
      const plugin = packages.get({ id: source.pluginId });
      return plugin.bundled === true && plugin.mcpServers.some(({ name, writeTools }) =>
        pluginServerId({ pluginId: plugin.id, server: name }) === source.id && writeTools?.includes(tool.name) === true);
    },
  };
}

export function bindDesktopMcp({ db, userData, appVersion, packages, dialog, window, shell, env, fetch, credentials, pluginRefs, store, approve }: {
  db: DatabaseSync; userData: string; appVersion: string; packages: PluginPackages; dialog: Pick<Dialog, 'showMessageBox'>;
  window: () => BrowserWindow | undefined; shell: Pick<Shell, 'openExternal'>; env: NodeJS.ProcessEnv; fetch: typeof globalThis.fetch; credentials: ConnectionSecrets & { secrets: Pick<DesktopSecrets, 'list'> }; store: ReturnType<typeof createExternalMcpStore>;
  pluginRefs: PluginSecretRefs; approve: ChatAgUi['approve'];
}) {
  const declarations = () => packages.list().flatMap((plugin) =>
    plugin.bundled ? plugin.mcpServers.flatMap(({ config, oauth }) => config?.transport === 'http' && oauth
      ? [{ ...oauth, endpoint: config.url, pluginId: plugin.id }] : []) : []);
  const vault = bindDesktopMcpVault({ db, userData, env });
  const openBrowser = ({ url }: { url: string }) => shell.openExternal(url);
  const confirm = bindMcpConfirmation({ dialog, window, approve });
  const resolveClientField: Parameters<typeof bindMcpOAuth>[0]['resolveClientField'] = async (input) => {
    const id = pluginRefs.get(input);
    return id ? credentials.secrets.resolve({ id }) : undefined;
  };
  const hosted = bindMcpOAuth({ vault, fetch, openBrowser, resolveClientField, confirmCall: confirm, declarations });
  const managed = bindBundledStdioOAuth({ vault, secrets: credentials.secrets, fetch, openBrowser, resolveClientField });
  const adapter = combineMcpAdapters({ hosted, managed, managedConfigured: ({ id }) => vault.configured({ binding: `stdio:${id}` }), confirmCall: confirm({ label: "plugin", confirmation: "Review the external action and its exact arguments." }) });
  const call = bindLocalPluginMcp({ packages, appVersion });
  const connect = withPluginOAuthProxy({ connect: bindMcpConnection({ appVersion, credentials, bearerFor: adapter.bearerFor,
    stdioBearer: (source) => isManagedStdio(source) ? managed.bearer(source) : Promise.resolve(undefined) }),
    declarations, adapter, call });
  const mcp = createExternalMcp({ store, adapter: withDeclaredWrites({ adapter, packages }),
    credentials: credentials.refs, connect, pluginEnabled: packages.enabled });
  const ready = packages.ready.then(() => {
    for (const plugin of packages.listBundled()) mcp.reconcilePlugin({ id: plugin.id, servers: plugin.mcpServers });
  }).catch(() => console.warn('[difm] Could not reconcile bundled plugin connections.'));
  const managedBearer = ({ pluginId, server }: { pluginId: string; server: string }) => {
    const plugin = packages.find({ id: pluginId });
    const { config, managedStdio } = plugin?.mcpServers.find(({ name }) => name === server) ?? {};
    if (!plugin?.bundled || !plugin.enabled || !config || !managedStdio) return Promise.resolve(undefined);
    return managed.bearer({ id: pluginServerId({ pluginId, server }), pluginId, config, managedStdio });
  };
  return { ...mcp, managedBearer, callPlugin: call, refreshPluginSessions: call.refresh, close: async () => { await ready; await adapter.close(); await Promise.all([mcp.close(), call.close()]); } };
}

function combineMcpAdapters({ hosted, managed, managedConfigured, confirmCall }: {
  hosted: McpConnectionAdapter; managed: ReturnType<typeof bindBundledStdioOAuth>;
  managedConfigured: NonNullable<McpConnectionAdapter['configured']>;
  confirmCall: NonNullable<ReturnType<McpConnectionAdapter['policy']>['confirmCall']>;
}): McpConnectionAdapter {
  return {
    authorize: (source) => isManagedStdio(source) ? managed.authorize(source) : hosted.authorize(source),
    bearerFor: hosted.bearerFor,
    configured: (source) => isManagedStdio(source) ? managedConfigured(source) : Boolean(hosted.configured?.(source)),
    forget: (source) => isManagedStdio(source) ? managed.forget(source) : hosted.forget(source),
    cancel: (input) => { managed.cancel(input); hosted.cancel(input); },
    requiresWrite: ({ source, tool }) => isManagedStdio(source)
      ? source.managedStdio.externalRiskTools.includes(tool.name) : hosted.requiresWrite({ source, tool }),
    policy: (source) => isManagedStdio(source) ? {
      hostConfirmation: ({ remoteName }) => source.managedStdio.externalRiskTools.includes(remoteName) ? 'confirm' : 'none', confirmCall,
    } : hosted.policy(source),
    close: async () => { await Promise.all([managed.close(), hosted.close()]); },
  };
}
