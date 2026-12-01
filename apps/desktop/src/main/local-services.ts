import { PLUGIN_CHANNELS } from '../contracts/plugins.ts';
import { APP_DATA_CHANNELS } from '../contracts/app-data.ts';
import { COMMAND_CHANNELS } from '../contracts/commands.ts';
import { createDesktopCommands, registerCommandIpc, type DesktopRegistry } from './commands/service.ts';
import { registerNavigation } from './commands/navigation.ts';
import { registerPluginCatalog } from './commands/plugins.ts';
import { registerTaskEdit } from './commands/edits.ts';
/** Composition root shared by Electron and the loopback web host. */
import type { BrowserWindow, IpcMain, IpcMainInvokeEvent, Shell } from 'electron';
import { randomUUID } from 'node:crypto';
import { createNodePdf, readPdfViewerAsset } from '@difm/pdf/node';
import { notificationsChangedChannel } from '../contracts/notifications.ts';
import { startDesktopMessaging } from './messaging-wiring.ts';
import { createDesktopNotifications, registerNotificationIpc, type NotificationHost } from './notifications-wiring.ts';
import { type DesktopAgentSummary } from '../contracts/bridge.ts';
import { chatFileChannels } from '../contracts/chat-files.ts';
import { PDF_CHANNELS } from '../contracts/pdf.ts';
import { TASK_CHANNELS } from '../contracts/tasks.ts';
import { NOTES_CHANNELS } from '../contracts/notes.ts';
import { wireDesktopNotes } from './notes-wiring.ts';
import { desktopTaskPluginId, desktopTaskState, todoDefinition } from './action-items/todo.ts';
import { MEMORY_CHANNELS } from '../contracts/memory.ts';
import { wireDesktopMemory } from './memory-wiring.ts';
import { createTaskService } from './tasks/service.ts';
import { registerTaskRunnerIpc } from './task-runner-wiring.ts';
import { registerTaskIpc } from './tasks/ipc.ts';
import { registerAppVersionIpc } from './app-version-ipc.ts';
import { createPluginLayers } from './plugins/layers.ts';
import { bindPluginTaskData } from './plugins/task-contributions.ts';
import { createPluginRegistry } from './plugins/registry.ts';
import { createPluginPackages } from './plugins/packages.ts';
import { registerPluginIpc } from './plugins/ipc.ts';
import { registerAppDataIpc } from './app-data-ipc.ts';
import { createAppValues } from './app-values.ts';
import { openDesktopDatabase } from './desktop-database.ts';
import { createChatFiles } from './chat-files.ts';
import { createChatDatabase } from './chat-database.ts';
import { createChatRunStore } from './chat-runs.ts';
import { bindDesktopMcp } from './desktop-mcp-wiring.ts';
import { omitDesktopVaultKey } from './desktop-vault-wiring.ts';
import { registerExternalMcpIpc } from './external-mcp-ipc.ts';
import { createDesktopSecrets } from './secrets.ts';
import { registerSecretsIpc } from './secrets-ipc.ts';
import { createSecretCards } from './secret-cards.ts';
import { bindPluginSecretRefs } from './secret-refs.ts';
import { bindMcpCredentials, createExternalMcpStore } from './external-mcp-store.ts';
import { assertChatSender, registerChatIpc } from './chat-ipc.ts';
import { createDesktopChat, type DesktopChat } from './desktop-chat-main.ts';
import { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';
import { createAgentSelectionStore } from './desktop-agent-selection.ts';
import { startDesktopInventory } from './desktop-inventory-cache.ts';
import { LIBRARY_CHANNELS } from '../contracts/library.ts';
import { startDesktopLibrary, registerDesktopLibrary } from './library-wiring.ts';
import { bindWordReader } from './notes/adapters/word.ts';
import { registerSheetsIpc } from './sheets/ipc.ts';
import { registerPdfIpc } from './pdf/ipc.ts';
import { bindPdfDialogs } from './pdf/dialogs.ts';
import { scheduleChangedChannel } from '../contracts/schedules.ts';
import { createDesktopSchedules, registerScheduleIpc } from './scheduler-wiring.ts';
import { bindScheduleTools } from './scheduler/tools.ts';


type ServicePorts = {
  userData: string; appVersion: string; bundledDir: string;
  env: NodeJS.ProcessEnv; runtimeEnv: NodeJS.ProcessEnv; platform: NodeJS.Platform;
  ipcMain: Pick<IpcMain, 'handle'>;
  sender: Pick<Parameters<typeof assertChatSender>[0]['ports'], 'ownContents' | 'isTrustedFrame'>;
  dialog: Parameters<typeof registerDesktopLibrary>[0]['dialog'];
  window: () => BrowserWindow | undefined;
  shell: Pick<Shell, 'openExternal'>;
  word: Parameters<typeof wireDesktopNotes>[0]['word'];
  protocol: Parameters<typeof registerDesktopLibrary>[0]['protocol'];
  notification: NotificationHost;
  focus: () => void;
  publishChange: (input: { channel: string }) => void;
  publishInventory: (input: { agents: DesktopAgentSummary[] }) => void;
  fetch: typeof globalThis.fetch;
  logger: Pick<Console, 'error'>;
};

function startTaskPlugins({ db, userData, bundledDir, publishChange }: Pick<ServicePorts, 'userData' | 'bundledDir' | 'publishChange'> & { db: ReturnType<typeof openDesktopDatabase>['db'] }) {
  const registry = createPluginRegistry({ db });
  const tasks = createTaskService({ db, pluginState: (input) => input.id === desktopTaskPluginId ? desktopTaskState : registry.get(input), changed: () => publishChange({ channel: TASK_CHANNELS.changed }) });
  tasks.types.register({ pluginId: desktopTaskPluginId, definitions: [todoDefinition] });
  const packages = createPluginPackages({ db, userData, registry, layers: createPluginLayers({ db }),
    bundledDir,
    taskData: bindPluginTaskData({ db, tasks, registry }),
  });
  return { tasks, packages };
}

function createDesktopIntegrations({ env, ...ports }: ServicePorts) {
  const { userData, appVersion, dialog, shell, window, fetch } = ports;
  const { db, file } = openDesktopDatabase({ userData, name: 'app.db' });
  const { tasks, packages } = startTaskPlugins({ db, ...ports });
  const secrets = createDesktopSecrets({ db, file, userData, env });
  const mcpStore = createExternalMcpStore({ db });
  const mcpRefs = bindMcpCredentials({ db });
  const pluginRefs = bindPluginSecretRefs({ db });
  const cards = createSecretCards();
  const mcp = bindDesktopMcp({ db, userData, appVersion, packages, dialog, window, shell, env, fetch,
    credentials: { refs: mcpRefs, secrets }, store: mcpStore });
  return { db, file, tasks, packages, mcp, secrets, cards, mcpRefs, pluginRefs };
}

function openChatHistory({ userData }: { userData: string }) {
  const chats = createChatDatabase({ userData });
  const { conversations } = chats;
  const runs = createChatRunStore({ db: chats.db, saveMessage: conversations.saveMessage, setSessionId: chats.sessions.setSessionId });
  const historyReady = chats.eventLog.then(async (eventLog) => {
    if (chats.migrationError) throw chats.migrationError;
    await runs.recover({ eventLog });
    return eventLog;
  });
  return { chats, conversations, runs, historyReady };
}

function wireDesktopNotifications({ db, tasks, assertSender, registry, ...ports }: ServicePorts & {
  registry: DesktopRegistry; db: ReturnType<typeof openDesktopDatabase>['db']; tasks: ReturnType<typeof createTaskService>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { userData, ipcMain, publishChange, focus, notification } = ports;
  const messaging = startDesktopMessaging({ db, userData, tasks, ipcMain, assertSender, registry });
  const notifications = createDesktopNotifications({ db, extra: messaging.notifications, focus,
    changed: () => publishChange({ channel: notificationsChangedChannel }), ...notification });
  registerNotificationIpc({ ipcMain, notifications, assertSender, registry });
  return { messaging, notifications };
}

function registerChatLink({ ipcMain, shell, assertSender }: Pick<ServicePorts, 'ipcMain' | 'shell'> & {
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  ipcMain.handle(chatFileChannels.openPublicLink, async (event, input: { url?: unknown } | null) => {
    assertSender({ event });
    if (typeof input?.url !== 'string' || input.url.length > 2048 || !URL.canParse(input.url)) throw new Error('Invalid link.');
    const url = new URL(input.url);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid link.');
    await shell.openExternal(url.href);
  });
}

function bindCommands({ db, tasks, packages, mcp, publishChange }: Pick<ReturnType<typeof createDesktopIntegrations>, 'db' | 'tasks' | 'packages' | 'mcp'> & Pick<ServicePorts, 'publishChange'>) {
  const commands = createDesktopCommands({ db, changed: () => publishChange({ channel: COMMAND_CHANNELS.changed }) });
  const { registry } = commands;
  registerTaskEdit({ registry, tasks });
  registerNavigation({ commands, tasks });
  const pluginsChanged = () => {
    publishChange({ channel: TASK_CHANNELS.changed });
    publishChange({ channel: PLUGIN_CHANNELS.changed });
  };
  registerPluginCatalog({ registry, packages, mcp, changed: pluginsChanged });
  return { commands, registry, pluginsChanged };
}

export async function startServices(ports: ServicePorts) {
  const { userData, appVersion, publishChange, publishInventory, dialog, window, word, ipcMain, protocol, sender, runtimeEnv, logger } = ports;
  registerAppVersionIpc({ ipcMain, app: { getVersion: () => appVersion }, isTrustedFrame: sender.isTrustedFrame });
  const publishLibraryChange = () => {
    publishChange({ channel: LIBRARY_CHANNELS.changed });
    publishChange({ channel: PDF_CHANNELS.changed });
  };
  const { db, file, tasks, packages, mcp, secrets, cards, mcpRefs, pluginRefs } = createDesktopIntegrations(ports);
  const library = await startDesktopLibrary({ db, file, userData, changed: publishLibraryChange, readWord: bindWordReader({ process: word }) });
  const values = createAppValues({ db });
  const { commands, registry, pluginsChanged } = bindCommands({ db, tasks, packages, mcp, publishChange });
  const readyRuntime = createDesktopAgentRuntime({ baseEnv: omitDesktopVaultKey({ env: runtimeEnv }) });
  const inventory = startDesktopInventory({
    userData, values, scan: async (input) => (await readyRuntime).scanAgents(input), publish: (agents) => publishInventory({ agents }),
  });
  const { chats, conversations, runs, historyReady } = openChatHistory({ userData });
  const pdf = { api: createNodePdf(), library: library.pdf };
  const memory = wireDesktopMemory({ db, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: MEMORY_CHANNELS.changed }) });
  const notes = wireDesktopNotes({ db, file, pdf, packages, tasks, dialog, word, window, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: NOTES_CHANNELS.changed }) });
  const schedules = createDesktopSchedules({ db, chats, historyReady, tasks, protectedChat: runs.protectedChat, changed: () => publishChange({ channel: scheduleChangedChannel }) });
  const ready = createDesktopChat({ registry, userData, appVersion, readyRuntime, conversations, eventLog: historyReady, mcp, packages, tasks, pdf, memory, notes, library,
    credentialTools: { cards, secrets, pluginRefs }, extraTools: bindScheduleTools({ schedules }),
  });
  const assertSender = ({ event }: { event: IpcMainInvokeEvent }) => assertChatSender({ event, ports: sender });
  registerCommandIpc({ commands, ipcMain, assertSender });
  const chatFiles = createChatFiles({ ...library, conversations, userData });
  chatFiles.register({ ipcMain, assertSender });
  registerChatLink({ ...ports, assertSender });
  const { messaging, notifications } = wireDesktopNotifications({ ...ports, db, tasks, assertSender, registry });
  registerExternalMcpIpc({ ipcMain, mcp, assertSender, registry });
  registerSecretsIpc({ ipcMain, assertSender, secrets, cards, mcpRefs, pluginRefs, mcp, registry });
  registerAppDataIpc({ db, ipcMain, assertSender, values, registry, changed: () => publishChange({ channel: APP_DATA_CHANNELS.changed }) });
  const selection = createAgentSelectionStore({ userData, values });
  const drainTasks = registerTaskRunnerIpc({ ipcMain, tasks, packages, ready, registry, selected: selection.read, assertSender });
  registerTaskIpc({ ipcMain, tasks, assertSender, registry });
  memory.registerIpc({ ipcMain, assertSender, registry });
  notes.registerIpc({ ipcMain, assertSender, registry });
  const libraryIpc = registerDesktopLibrary({ ...library, ipcMain, assertSender, registry, tasks, dialog, protocol, getWindow: window, env: runtimeEnv, platform: ports.platform });
  registerSheetsIpc({ ipcMain, assertSender, registry, sheets: library.sheets, library: library.library });
  registerScheduleIpc({ ipcMain, schedules, assertSender, registry });
  registerPdfIpc({ ipcMain, assertSender, registry, ...pdf, loadAsset: readPdfViewerAsset, ...bindPdfDialogs({ dialog, window }) });
  registerPluginIpc({ ipcMain, packages, mcp, assertSender, registry, changed: pluginsChanged });
  void ready.catch((error: unknown) => logger.error('[difm] Chat initialization failed', error));
  registerChatIpc({
    ipcMain, ready, registry, conversations, runs, historyReady, listAgents: inventory.listAgents, selection, files: chatFiles,
    ...sender,
  });
  const close = bindServiceShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications, messaging, logger });
  return { close: () => { commands.close(); return close(); } };
}

function bindServiceShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications, messaging, logger }: {
  ready: Promise<DesktopChat>; db: ReturnType<typeof openDesktopDatabase>['db']; chats: ReturnType<typeof createChatDatabase>;
  inventory: ReturnType<typeof startDesktopInventory>; mcp: ReturnType<typeof bindDesktopMcp>; runs: ReturnType<typeof createChatRunStore>;
  packages: ReturnType<typeof createPluginPackages>; libraryIpc: ReturnType<typeof registerDesktopLibrary>;
  drainTasks: () => Promise<void>; schedules: ReturnType<typeof createDesktopSchedules>;
  notifications: ReturnType<typeof createDesktopNotifications>; messaging: ReturnType<typeof startDesktopMessaging>; logger: ServicePorts['logger'];
}) {
  return async () => {
    messaging.stop();
    const schedulesClosed = schedules.close();
    const notificationsClosed = notifications.close();
    await ready.then((chat) => chat.close()).catch((error: unknown) => logger.error('[difm] Chat shutdown failed', error));
    await Promise.all([inventory.drain(), mcp.close(), runs.drain(), packages.ready, libraryIpc.close(), drainTasks(), schedulesClosed, notificationsClosed, messaging.drain()]);
    messaging.close();
    db.close();
    chats.db.close();
  };
}
