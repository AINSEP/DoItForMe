import { TRASH_CHANNELS } from '../../contracts/trash.ts';
import { createTrashService } from '../trash/service.ts';
import { readTrashRetention } from '../trash/ipc.ts';
import { COMMAND_CHANNELS } from '@difm/contracts';
import { createDesktopCommands } from '../commands/service.ts';
import { loadFastApiKeys } from '../fast-api-keys.ts';
import { bindDesktopConfirmation } from '../external-mcp-confirmation.ts';
import { TASK_CHANNELS } from '../../contracts/tasks.ts';
import { registerAppVersionIpc } from '../app-version-ipc.ts';
import { createPluginControlStore } from '../plugins/control-store.ts';
import { bindScopedControls } from '../plugins/scoped-controls.ts';
import { PLUGIN_CHANNELS } from '../../contracts/plugins.ts';
import { bindLocalizedDialogs, nativeLocale, nativeText } from '../localized-dialog.ts';
import { createAppValues } from '../app-values.ts';
import { openDesktopDatabase } from '../desktop-database.ts';
import { bindDesktopMcp } from '../desktop-mcp-wiring.ts';
import { createDesktopSecrets } from '../secrets.ts';
import { createSecretCards } from '../secret-cards.ts';
import { bindPluginSecretRefs } from '../secret-refs.ts';
import { bindMcpCredentials, createExternalMcpStore } from '../external-mcp-store.ts';
import { ChatAgUi } from '../chat-ipc.ts';
import { createActionModes } from '../action-modes/wiring.ts';
import { startBrowserCompanion, type BrowserCompanion } from '../browser-tab/wiring.ts';
import type { ServicePorts } from './ports.ts';
import { startTaskPlugins } from './bridges/tasks-extensions.ts';

export async function createDesktopIntegrations({ env, approve, ...ports }: ServicePorts & { approve: ChatAgUi['approve'] }) {
  const { userData, appVersion, shell, window, fetch } = ports;
  registerAppVersionIpc({ ipcMain: ports.ipcMain, app: { getVersion: () => appVersion }, isTrustedFrame: ports.sender.isTrustedFrame });
  const { db, file } = openDesktopDatabase({ userData, name: 'app.db' });
  const values = createAppValues({ db });
  const locale = () => nativeLocale(values, ports.systemLocale ?? (() => 'en'));
  const t = nativeText(values, ports.systemLocale ?? (() => 'en'));
  const dialog = t ? bindLocalizedDialogs(ports.dialog, t) : ports.dialog;
  const trashChanged = () => ports.publishChange({ channel: TRASH_CHANNELS.changed });
  const trash = createTrashService({ db, changed: trashChanged, retention: () => readTrashRetention(values) });
  const { tasks, packages, skills } = startTaskPlugins({ db, ...ports, trash });
  const secrets = createDesktopSecrets({ db, file, userData, env, trash });
  await secrets.loadRedactionSecrets();
  await secrets.logins.primeRedaction().catch(() => console.warn('[difm] Could not load website password redactions.'));
  const fastApi = await loadFastApiKeys({ db, bundledDir: ports.bundledDir, secrets });
  const mcpStore = createExternalMcpStore({ db, trash });
  const mcpRefs = bindMcpCredentials({ db });
  const pluginRefs = bindPluginSecretRefs({ db });
  const cards = createSecretCards();
  const commands = createDesktopCommands({ db, approve, runOperation: ports.diagnostics?.dispatch, navigationTarget: ports.commandNavigationTarget,
    changed: () => ports.publishChange({ channel: COMMAND_CHANNELS.changed }) });
  const review: ChatAgUi['approve'] = (request) => approve(request) ?? (request.daemonRunId ? commands.confirm(request) : undefined);
  const mcp = bindDesktopMcp({ db, userData, appVersion, packages, dialog, window, shell, env, fetch,
    credentials: { refs: mcpRefs, secrets }, pluginRefs, store: mcpStore, approve: review, t });
  const modes = await createActionModes({ ...ports, db, packages, dialog, t, integration: (id, name) => {
    const connection = mcp.catalog({ id });
    const tool = connection?.tools.find((descriptor) => descriptor.name === name);
    return Boolean(tool && connection?.grantFor(tool));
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
  const confirm = bindDesktopConfirmation({ dialog, window, approve: review, t });
  const startBrowser = async () => {
    browser = await startBrowserCompanion({ ...ports, packages, modes, dialog });
    return browser;
  };
  const controlStore = createPluginControlStore({ db });
  const scoped = bindScopedControls({ store: controlStore, packages, secrets, call: mcp.callPlugin, confirm });
  return { db, file, values, trash, trashChanged, tasks, packages, skills, mcp, secrets, fastApi, cards, mcpRefs, pluginRefs, pluginsChanged, observePluginChange, confirm, startBrowser, controlStore, scoped, modes, commands, dialog, t, locale };
}
