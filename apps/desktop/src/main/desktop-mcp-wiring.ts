import type { ActiveChatApproval, VaultDiagnostics } from '@difm/contracts';
import type { DatabaseSync } from 'node:sqlite';
import type { BrowserWindow, Dialog, Shell } from 'electron';
import { openExternalSafe } from '../contracts/external-link.ts';
import { bindDesktopMcpVault } from './composition/bridges/vault-mcp.ts';
import {
  type ConnectionSecrets, createExternalMcpStore, bindExtensionMcp, type PluginPackages,
} from './composition/bridges/extensions-adapters.ts';
import type { ChatAgUi } from './chat-ipc.ts';
import { bindMcpConfirmation } from './external-mcp-confirmation.ts';
import type { PluginSecretRefs } from './composition/bridges/vault-ports.ts';
import type { VaultStatusReader } from './composition/bridges/vault-ports.ts';


export function bindDesktopMcp({ db, userData, appVersion, packages, dialog, window, shell, env, fetch, credentials, pluginRefs, store, approve, approveActive, t, report }: {
  db: DatabaseSync; userData: string; appVersion: string; packages: PluginPackages; dialog: Pick<Dialog, 'showMessageBox'>;
  window: () => BrowserWindow | undefined; shell: Pick<Shell, 'openExternal'>; env: NodeJS.ProcessEnv; fetch: typeof globalThis.fetch; credentials: ConnectionSecrets & { secrets: VaultStatusReader }; store: ReturnType<typeof createExternalMcpStore>;
  report?: VaultDiagnostics; pluginRefs: PluginSecretRefs; approve: ChatAgUi['approve']; approveActive: ActiveChatApproval; t?: (key: string, vars?: Record<string, string>) => string;
}) {
  const vault = bindDesktopMcpVault({ db, userData, env });
  const openBrowser = ({ url }: { url: string }) => openExternalSafe(url, (href) => shell.openExternal(href));
  const confirm = bindMcpConfirmation({ dialog, window, approve, approveActive, t });
  return bindExtensionMcp({ appVersion, packages, fetch, credentials, pluginRefs, store, vault, confirm, openBrowser, report });
}
