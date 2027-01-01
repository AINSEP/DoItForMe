import type { ActiveChatApproval } from '@difm/contracts';
import { TRASH_CHANNELS } from '../../contracts/trash.ts';
import { createTrashService } from './bridges/admin-storage.ts';
import { readTrashRetention } from '../trash/ipc.ts';
import { COMMAND_CHANNELS } from '@difm/contracts';
import { createDesktopCommands } from '../commands/service.ts';
import { bindDesktopConfirmation } from '../external-mcp-confirmation.ts';
import { TASK_CHANNELS } from '../../contracts/tasks.ts';
import { registerAppVersionIpc } from '../app-version-ipc.ts';
import { registerUpdateCommands } from '../app-updates.ts';
import { updateCheckCommand } from '../app-update-check.ts';
import { createPluginControlStore, bindScopedControls, bindMcpCredentials, createExternalMcpStore } from './bridges/extensions-adapters.ts';
import { PLUGIN_CHANNELS } from '../../contracts/plugins.ts';
import { bindLocalizedDialogs, nativeLocale, nativeText } from '../localized-dialog.ts';
import { createAppValues } from '../app-values.ts';
import { openDesktopDatabase } from '../desktop-database.ts';
import { initializeAppStorage } from '../app-storage-migrations.ts';
import { bindDesktopMcp } from '../desktop-mcp-wiring.ts';
import { ChatAgUi } from '../chat-ipc.ts';
import { createActionModes } from '../action-modes/wiring.ts';
import { startBrowserCompanion, type BrowserCompanion } from '../browser-tab/wiring.ts';
import type { ServicePorts } from './ports.ts';
import { vaultScopedWrites, vaultStatusUse } from './bridges/vault-ports.ts';
import { startVault } from './bridges/vault-runtime.ts';
import { startTaskPlugins } from './bridges/tasks-extensions.ts';
import { removeLeftoverWorkFolders } from './leftovers.ts';
import { bindNoticeLanguage } from './bridges/chat-adapters.ts';
import { measureMainWork } from './diagnostics/stall-watchdog.ts';

export async function createDesktopIntegrations({ env, approve, approveActive, ...ports }: ServicePorts & { approve: ChatAgUi['approve']; approveActive: ActiveChatApproval }) {
  const { userData, appVersion, shell, window, fetch } = ports;
  registerAppVersionIpc({ ipcMain: ports.ipcMain, app: { getVersion: () => appVersion }, isTrustedFrame: ports.sender.isTrustedFrame });
  const { db, file } = openDesktopDatabase({ userData, name: 'app.db' }, { diagnostics: ports.diagnostics });
  await initializeAppStorage({ db, file, report: ports.diagnostics?.record });
  await removeLeftoverWorkFolders({ userData, report: ports.diagnostics?.record });
  const values = createAppValues({ db });
  const locale = () => nativeLocale(values, ports.systemLocale ?? (() => 'en'));
  // Failed replies are written here in the main process, so they need the person's language too.
  bindNoticeLanguage(locale);
  const t = nativeText(values, ports.systemLocale ?? (() => 'en'));
  const dialog = t ? bindLocalizedDialogs(ports.dialog, t) : ports.dialog;
  const trashChanged = () => ports.publishChange({ channel: TRASH_CHANNELS.changed });
  const trash = createTrashService({ db, changed: trashChanged, retention: () => readTrashRetention(values) });
  const { tasks, packages, skills } = startTaskPlugins({ db, ...ports, trash });
  const { secrets, fastApi, pluginRefs, cards } = await startVault({ db, file, userData, env, trash,
    bundledDir: ports.bundledDir, report: ports.diagnostics?.record ?? (() => {}) });
  const mcpStore = createExternalMcpStore({ db, trash });
  const mcpRefs = bindMcpCredentials({ db });
  const commands = createDesktopCommands({ db, approve, measure: measureMainWork, testAgentSelfApprove: env['DIFM_TEST_AGENT_SELF_APPROVE'] === '1', runOperation: ports.diagnostics?.dispatch, navigationTarget: ports.commandNavigationTarget,
    changed: () => ports.publishChange({ channel: COMMAND_CHANNELS.changed }) });
  registerUpdateCommands(commands.registry, ports.updates);
  commands.registry.register(updateCheckCommand({ fetch, appVersion, allowReleaseCheck: ports.allowReleaseCheck === true }));
  const review: ChatAgUi['approve'] = (request) => approve(request) ?? commands.confirm(request);
  const mcp = bindDesktopMcp({ db, userData, appVersion, packages, dialog, window, shell, env, fetch,
    credentials: { refs: mcpRefs, secrets: vaultStatusUse(secrets) }, pluginRefs, store: mcpStore, approve: review, approveActive, t, report: ports.diagnostics?.record });
  const modes = await createActionModes({ ...ports, db, packages, dialog, t, approveActive, integration: (id, name) => {
    const connection = mcp.catalog({ id });
    return Boolean(connection?.tools.some((descriptor) => descriptor.name === name));
  } });
  let browser: BrowserCompanion | undefined;
  let notifyPluginTools = () => {};
  const observePluginChange = (listener: () => void) => { notifyPluginTools = listener; };
  const pluginsChanged = () => {
    browser?.pluginChanged();
    mcp.refreshPluginSessions();
    modes.changed();
    notifyPluginTools();
    ports.publishChange({ channel: TASK_CHANNELS.changed });
    ports.publishChange({ channel: PLUGIN_CHANNELS.changed });
  };
  const confirm = bindDesktopConfirmation({ dialog, window, approve: review, approveActive, t });
  const startBrowser = async () => {
    browser = await startBrowserCompanion({ ...ports, packages, modes, dialog, approveActive, report: ports.diagnostics?.record });
    return browser;
  };
  const controlStore = createPluginControlStore({ db });
  const scoped = bindScopedControls({ store: controlStore, packages, secrets: vaultScopedWrites(secrets), call: mcp.callPlugin, confirm, report: ports.diagnostics?.record });
  return { db, file, databaseDialog: ports.dialog, values, trash, trashChanged, tasks, packages, skills, mcp, secrets, fastApi, cards, mcpRefs, pluginRefs, pluginsChanged, observePluginChange, confirm, startBrowser, controlStore, scoped, modes, commands, dialog, t, locale, approveActive };
}
