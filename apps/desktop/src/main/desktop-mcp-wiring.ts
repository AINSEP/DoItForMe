import type { DatabaseSync } from 'node:sqlite';
import type { BrowserWindow, Dialog, Shell } from 'electron';
import { bindDesktopMcpVault } from './desktop-vault-wiring.ts';
import type { ConnectionSecrets } from './external-mcp-credentials.ts';
import { bindMcpConnection } from './external-mcp-connection.ts';
import { createExternalMcpStore } from './external-mcp-store.ts';
import { createExternalMcp } from './external-mcp.ts';
import type { McpConnectionAdapter } from './external-mcp-adapter.ts';
import { bindMcpConfirmation } from './plugins/confirmation.ts';
import { bindBundledStdioOAuth, isManagedStdio } from './plugins/bundled-stdio-oauth.ts';
import { bindHiggsfieldConfirmation } from './plugins/higgsfield-confirmation.ts';
import { bindHiggsfieldMcp } from './plugins/higgsfield-oauth.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { DesktopSecrets } from './secrets.ts';

export function bindDesktopMcp({ db, userData, appVersion, packages, dialog, window, shell, env, fetch, credentials, store }: {
  db: DatabaseSync; userData: string; appVersion: string; packages: PluginPackages; dialog: Pick<Dialog, 'showMessageBox'>;
  window: () => BrowserWindow | undefined; shell: Pick<Shell, 'openExternal'>; env: NodeJS.ProcessEnv; fetch: typeof globalThis.fetch;
  credentials: ConnectionSecrets & { secrets: Pick<DesktopSecrets, 'resolve' | 'list'> }; store: ReturnType<typeof createExternalMcpStore>;
}) {
  const vault = bindDesktopMcpVault({ db, userData, env });
  const openBrowser = ({ url }: { url: string }) => shell.openExternal(url);
  const hosted = bindHiggsfieldMcp({ vault, fetch, openBrowser, confirmCall: bindHiggsfieldConfirmation({ dialog, window }) });
  const managed = bindBundledStdioOAuth({ vault, secrets: credentials.secrets, fetch, openBrowser });
  const adapter = combineMcpAdapters({ hosted, managed, confirmCall: bindMcpConfirmation({ dialog, window }) });
  const mcp = createExternalMcp({ store, adapter, credentials: credentials.refs, connect: bindMcpConnection({ appVersion, credentials,
    bearerFor: adapter.bearerFor, stdioBearer: (source) => isManagedStdio(source) ? managed.bearer(source) : Promise.resolve(undefined) }),
    pluginEnabled: packages.enabled });
  const ready = packages.ready.then(() => {
    for (const plugin of packages.listBundled()) mcp.reconcilePlugin({ id: plugin.id, servers: plugin.mcpServers });
  }).catch(() => console.warn('[difm] Could not reconcile bundled plugin connections.'));
  return { ...mcp, close: async () => { await ready; await adapter.close(); await mcp.close(); } };
}

function combineMcpAdapters({ hosted, managed, confirmCall }: {
  hosted: McpConnectionAdapter; managed: ReturnType<typeof bindBundledStdioOAuth>;
  confirmCall: NonNullable<ReturnType<McpConnectionAdapter['policy']>['confirmCall']>;
}): McpConnectionAdapter {
  return {
    authorize: (source) => isManagedStdio(source) ? managed.authorize(source) : hosted.authorize(source),
    bearerFor: hosted.bearerFor,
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
