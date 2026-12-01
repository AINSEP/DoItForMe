import type { DatabaseSync } from 'node:sqlite';
import type { BrowserWindow, Dialog, Shell } from 'electron';
import { bindDesktopMcpVault } from './desktop-vault-wiring.ts';
import type { ConnectionSecrets } from './external-mcp-credentials.ts';
import { bindMcpConnection } from './external-mcp-connection.ts';
import { createExternalMcpStore } from './external-mcp-store.ts';
import { createExternalMcp } from './external-mcp.ts';
import type { ChatAgUi } from './chat-ipc.ts';
import { bindMcpConfirmation } from './external-mcp-confirmation.ts';
import { bindLocalPluginMcp } from './plugins/local-mcp.ts';
import { withPluginOAuthProxy } from './plugins/oauth-proxy.ts';
import { bindMcpOAuth } from './external-mcp-oauth.ts';
import type { PluginPackages } from './plugins/packages.ts';

export function bindDesktopMcp({ db, userData, appVersion, packages, dialog, window, shell, env, fetch, credentials, store, approve }: {
  db: DatabaseSync; userData: string; appVersion: string; packages: PluginPackages; dialog: Pick<Dialog, 'showMessageBox'>;
  window: () => BrowserWindow | undefined; shell: Pick<Shell, 'openExternal'>; env: NodeJS.ProcessEnv; fetch: typeof globalThis.fetch; credentials: ConnectionSecrets; store: ReturnType<typeof createExternalMcpStore>; approve: ChatAgUi['approve'];
}) {
  const declarations = () => packages.list().flatMap((plugin) =>
    plugin.bundled ? plugin.mcpServers.flatMap(({ config, oauth }) => config?.transport === 'http' && oauth
      ? [{ ...oauth, endpoint: config.url, pluginId: plugin.id }] : []) : []);
  const adapter = bindMcpOAuth({ vault: bindDesktopMcpVault({ db, userData, env }), fetch, openBrowser: ({ url }) => shell.openExternal(url),
    confirmCall: bindMcpConfirmation({ dialog, window, approve }), declarations });
  const call = bindLocalPluginMcp({ packages, appVersion });
  const connect = withPluginOAuthProxy({ connect: bindMcpConnection({ appVersion, credentials, bearerFor: adapter.bearerFor }),
    declarations, adapter, call });
  const mcp = createExternalMcp({ store, adapter, credentials: credentials.refs, connect, pluginEnabled: packages.enabled });
  const ready = packages.ready.then(() => {
    for (const plugin of packages.list()) {
      if (plugin.bundled) mcp.reconcilePlugin({ id: plugin.id, servers: plugin.mcpServers });
    }
  }).catch(() => console.warn('[difm] Could not reconcile bundled plugin connections.'));
  return { ...mcp, callPlugin: call, close: async () => { await ready; await adapter.close(); await mcp.close(); } };
}
