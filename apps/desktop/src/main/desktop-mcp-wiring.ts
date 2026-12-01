import type { DatabaseSync } from 'node:sqlite';
import type { BrowserWindow, Dialog, Shell } from 'electron';
import { bindDesktopMcpVault } from './desktop-vault-wiring.ts';
import type { ConnectionSecrets } from './external-mcp-credentials.ts';
import { bindMcpConnection } from './external-mcp-connection.ts';
import { createExternalMcpStore } from './external-mcp-store.ts';
import { createExternalMcp } from './external-mcp.ts';
import { bindHiggsfieldConfirmation } from './plugins/higgsfield-confirmation.ts';
import { bindHiggsfieldMcp } from './plugins/higgsfield-oauth.ts';
import type { PluginPackages } from './plugins/packages.ts';

export function bindDesktopMcp({ db, userData, appVersion, packages, dialog, window, shell, env, fetch, credentials, store }: {
  db: DatabaseSync; userData: string; appVersion: string; packages: PluginPackages; dialog: Pick<Dialog, 'showMessageBox'>;
  window: () => BrowserWindow | undefined; shell: Pick<Shell, 'openExternal'>; env: NodeJS.ProcessEnv; fetch: typeof globalThis.fetch; credentials: ConnectionSecrets; store: ReturnType<typeof createExternalMcpStore>;
}) {
  const adapter = bindHiggsfieldMcp({ vault: bindDesktopMcpVault({ db, userData, env }), fetch, openBrowser: ({ url }) => shell.openExternal(url),
    confirmCall: bindHiggsfieldConfirmation({ dialog, window }) });
  const mcp = createExternalMcp({ store, adapter, credentials: credentials.refs, connect: bindMcpConnection({ appVersion, credentials, bearerFor: adapter.bearerFor }),
    pluginEnabled: packages.enabled });
  const ready = packages.ready.then(() => {
    for (const plugin of packages.list()) {
      if (plugin.bundled) mcp.reconcilePlugin({ id: plugin.id, servers: plugin.mcpServers });
    }
  }).catch(() => console.warn('[difm] Could not reconcile bundled plugin connections.'));
  return { ...mcp, close: async () => { await ready; await adapter.close(); await mcp.close(); } };
}
