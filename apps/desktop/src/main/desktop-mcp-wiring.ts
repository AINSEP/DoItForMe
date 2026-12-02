import type { DatabaseSync } from 'node:sqlite';
import type { BrowserWindow, Dialog, Shell } from 'electron';
import { bindDesktopMcpVault } from './desktop-vault-wiring.ts';
import type { ConnectionSecrets } from './external-mcp-credentials.ts';
import { bindMcpConnection } from './external-mcp-connection.ts';
import { createExternalMcpStore } from './external-mcp-store.ts';
import { createExternalMcp, pluginServerId } from './external-mcp.ts';
import type { McpConnectionAdapter } from './external-mcp-adapter.ts';
import { bindMcpConfirmation } from './external-mcp-confirmation.ts';
import { bindLocalPluginMcp } from './plugins/local-mcp.ts';
import { withPluginOAuthProxy } from './plugins/oauth-proxy.ts';
import { bindMcpOAuth } from './external-mcp-oauth.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { PluginSecretRefs } from './secret-refs.ts';

function withDeclaredWrites({ adapter, packages, confirm }: {
  adapter: McpConnectionAdapter; packages: PluginPackages; confirm: ReturnType<typeof bindMcpConfirmation>;
}): McpConnectionAdapter {
  const writesFor = ({ id, pluginId }: Parameters<McpConnectionAdapter['policy']>[0]) => {
    if (!pluginId || !packages.enabled({ id: pluginId })) return;
    const plugin = packages.get({ id: pluginId });
    if (!plugin.bundled) return;
    return plugin.mcpServers.find(({ name }) => pluginServerId({ pluginId, server: name }) === id)?.writeTools;
  };
  return {
    ...adapter,
    requiresWrite: (input) => adapter.requiresWrite(input) || writesFor(input.source)?.includes(input.tool.name) === true,
    policy: (source) => {
      const base = adapter.policy(source);
      const writes = writesFor(source);
      if (!writes?.length) return base;
      return {
        hostConfirmation: (request) => {
          const confirmation = base.hostConfirmation?.(request) ?? 'none';
          return confirmation === 'none' && writes.includes(request.remoteName) ? 'confirm' : confirmation;
        },
        confirmCall: base.confirmCall ?? confirm({ label: source.config.label, confirmation: 'Approve this external action with the details below?' }),
      };
    },
  };
}

export function bindDesktopMcp({ db, userData, appVersion, packages, dialog, window, shell, env, fetch, credentials, pluginRefs, store }: {
  db: DatabaseSync; userData: string; appVersion: string; packages: PluginPackages; dialog: Pick<Dialog, 'showMessageBox'>;
  window: () => BrowserWindow | undefined; shell: Pick<Shell, 'openExternal'>; env: NodeJS.ProcessEnv; fetch: typeof globalThis.fetch; credentials: ConnectionSecrets; store: ReturnType<typeof createExternalMcpStore>;
  pluginRefs: PluginSecretRefs;
}) {
  const declarations = () => packages.list().flatMap((plugin) =>
    plugin.bundled ? plugin.mcpServers.flatMap(({ config, oauth }) => config?.transport === 'http' && oauth
      ? [{ ...oauth, endpoint: config.url, pluginId: plugin.id }] : []) : []);
  const confirm = bindMcpConfirmation({ dialog, window });
  const adapter = bindMcpOAuth({ vault: bindDesktopMcpVault({ db, userData, env }), fetch, openBrowser: ({ url }) => shell.openExternal(url),
    resolveClientField: async (input) => {
      const id = pluginRefs.get(input);
      return id ? credentials.secrets.resolve({ id }) : undefined;
    },
    confirmCall: confirm, declarations });
  const call = bindLocalPluginMcp({ packages, appVersion });
  const connect = withPluginOAuthProxy({ connect: bindMcpConnection({ appVersion, credentials, bearerFor: adapter.bearerFor }),
    declarations, adapter, call });
  const mcp = createExternalMcp({ store, adapter: withDeclaredWrites({ adapter, packages, confirm }),
    credentials: credentials.refs, connect, pluginEnabled: packages.enabled });
  const ready = packages.ready.then(() => {
    for (const plugin of packages.list()) {
      if (plugin.bundled) mcp.reconcilePlugin({ id: plugin.id, servers: plugin.mcpServers });
    }
  }).catch(() => console.warn('[difm] Could not reconcile bundled plugin connections.'));
  return { ...mcp, callPlugin: call, close: async () => { await ready; await adapter.close(); await mcp.close(); } };
}
