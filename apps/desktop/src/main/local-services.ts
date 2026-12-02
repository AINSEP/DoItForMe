import { TRASH_CHANNELS } from '../contracts/trash.ts';
import { CHAT_CHANNELS } from '../contracts/bridge.ts';
import { createTrashService, type TrashService } from './trash/service.ts';
import { bindLibraryTrash, bindWorkspaceTrash } from './trash/bindings.ts';
import { bindChatTrash } from './trash/chat.ts';
import { readTrashRetention, registerTrashIpc, startTrashPurge } from './trash/ipc.ts';
import { APP_DATA_CHANNELS } from '../contracts/app-data.ts';
import { COMMAND_CHANNELS } from '../contracts/commands.ts';
import { createDesktopCommands, registerCommandIpc, type DesktopRegistry } from './commands/service.ts';
import { registerNavigation } from './commands/navigation.ts';
import { registerPluginCatalog } from './commands/plugins.ts';
import { registerTaskEdit } from './commands/edits.ts';
/** Composition root shared by Electron and the loopback web host. */
import type { BrowserWindow, IpcMain, IpcMainInvokeEvent, Shell } from 'electron';
import { API_KEY_CHANNELS } from '../contracts/api-keys.ts';
import { bindApiKeys } from './api-keys.ts';
import { registerApiKeysIpc } from './api-keys-ipc.ts';
import { randomUUID } from 'node:crypto';
import { createNodePdf, readPdfViewerAsset } from '@difm/pdf/node';
import { notificationsChangedChannel } from '../contracts/notifications.ts';
import { startDesktopMessaging } from './messaging-wiring.ts';
import { bindIncomingChat } from './messaging-chat.ts';
import { bindMessageTools } from './messaging-tools.ts';
import { bindDesktopConfirmation } from './external-mcp-confirmation.ts';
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
import { bindTrackerImport } from './tasks/tracker.ts';
import { registerTaskIpc } from './tasks/ipc.ts';
import { registerAppVersionIpc } from './app-version-ipc.ts';
import { createPluginLayers } from './plugins/layers.ts';
import { bindPluginTaskData } from './plugins/task-contributions.ts';
import { createPluginRegistry } from './plugins/registry.ts';
import { createPluginPackages } from './plugins/packages.ts';
import type { bindLocalPluginMcp } from './plugins/local-mcp.ts';
import { registerViewsIpc } from './views/ipc.ts';
import { bindViewResolution } from './views/resolve.ts';
import { createViewStore } from './views/store.ts';
import { viewChannels } from '../contracts/views.ts';
import { bindPluginToolRead, buildInvokePluginTool } from './plugins/invoke-tool.ts';
import { PLUGIN_CHANNELS } from '../contracts/plugins.ts';
import { registerPluginIpc } from './plugins/ipc.ts';
import { registerAppDataIpc } from './app-data-ipc.ts';
import { createAppValues } from './app-values.ts';
import { openDesktopDatabase } from './desktop-database.ts';
import { createChatReferences } from './chat-references.ts';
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
import { createChatAgUiApprovals } from './chat-ag-ui-approvals.ts';
import { assertChatSender, ChatAgUi, registerChatIpc } from './chat-ipc.ts';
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
import { bindScheduledEngine } from './scheduler/engine.ts';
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

function startTaskPlugins({ db, userData, bundledDir, publishChange, trash }: Pick<ServicePorts, 'userData' | 'bundledDir' | 'publishChange'> & { db: ReturnType<typeof openDesktopDatabase>['db']; trash: TrashService }) {
  const registry = createPluginRegistry({ db });
  const tasks = createTaskService({ db, pluginState: (input) => input.id === desktopTaskPluginId ? desktopTaskState : registry.get(input), changed: () => publishChange({ channel: TASK_CHANNELS.changed }) });
  tasks.types.register({ pluginId: desktopTaskPluginId, definitions: [todoDefinition] });
  const packages = createPluginPackages({ db, userData, registry, trash, changed: () => publishChange({ channel: PLUGIN_CHANNELS.changed }), layers: createPluginLayers({ db, trash, changed: () => publishChange({ channel: PLUGIN_CHANNELS.changed }) }),
    bundledDir,
    taskData: bindPluginTaskData({ db, tasks, registry, trash }),
  });
  return { tasks, packages };
}

function createDesktopIntegrations({ env, approve, ...ports }: ServicePorts & { approve: ChatAgUi['approve'] }) {
  const { userData, appVersion, dialog, shell, window, fetch } = ports;
  registerAppVersionIpc({ ipcMain: ports.ipcMain, app: { getVersion: () => appVersion }, isTrustedFrame: ports.sender.isTrustedFrame });
  const { db, file } = openDesktopDatabase({ userData, name: 'app.db' });
  const values = createAppValues({ db });
  const trashChanged = () => ports.publishChange({ channel: TRASH_CHANNELS.changed });
  const trash = createTrashService({ db, changed: trashChanged, retention: () => readTrashRetention(values) });
  const { tasks, packages } = startTaskPlugins({ db, ...ports, trash });
  const secrets = createDesktopSecrets({ db, file, userData, env, trash });
  const mcpStore = createExternalMcpStore({ db, trash });
  const mcpRefs = bindMcpCredentials({ db });
  const pluginRefs = bindPluginSecretRefs({ db });
  const cards = createSecretCards();
  const mcp = bindDesktopMcp({ db, userData, appVersion, packages, dialog, window, shell, env, fetch,
    credentials: { refs: mcpRefs, secrets }, pluginRefs, store: mcpStore, approve });
  const pluginsChanged = () => {
    ports.publishChange({ channel: TASK_CHANNELS.changed });
    ports.publishChange({ channel: PLUGIN_CHANNELS.changed });
  };
  const confirm = bindDesktopConfirmation({ dialog, window, approve });
  return { db, file, values, trash, trashChanged, tasks, packages, mcp, secrets, cards, mcpRefs, pluginRefs, pluginsChanged, confirm };
}

function openChatHistory({ userData, packages }: Parameters<typeof createChatDatabase>[0]) {
  const chats = createChatDatabase({ userData, packages });
  const { conversations } = chats;
  const runs = createChatRunStore({ db: chats.db, saveMessage: conversations.saveMessage, setSessionId: chats.sessions.setSessionId });
  const historyReady = chats.eventLog.then(async (eventLog) => {
    if (chats.migrationError) throw chats.migrationError;
    await runs.recover({ eventLog });
    return eventLog;
  });
  return { chats, conversations, runs, historyReady };
}

function wireDesktopNotifications({ db, messaging, assertSender, registry, ...ports }: ServicePorts & {
  registry: DesktopRegistry; db: ReturnType<typeof openDesktopDatabase>['db']; messaging: ReturnType<typeof startDesktopMessaging>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { ipcMain, publishChange, focus, notification } = ports;
  const notifications = createDesktopNotifications({ db, extra: messaging.notifications, focus,
    changed: () => publishChange({ channel: notificationsChangedChannel }), ...notification });
  registerNotificationIpc({ ipcMain, notifications, assertSender, registry });
  return notifications;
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

function bindCommands({ db, tasks, packages, mcp, pluginsChanged, publishChange, approve }: Pick<ReturnType<typeof createDesktopIntegrations>,
  'db' | 'tasks' | 'packages' | 'mcp' | 'pluginsChanged'> & Pick<ServicePorts, 'publishChange'> & { approve: ChatAgUi['approve'] }) {
  const commands = createDesktopCommands({ db, approve, changed: () => publishChange({ channel: COMMAND_CHANNELS.changed }) });
  const { registry } = commands;
  registerTaskEdit({ registry, tasks });
  registerNavigation({ commands, tasks });
  registerPluginCatalog({ registry, packages, mcp, changed: pluginsChanged });
  return { commands, registry };
}

function wireChat(ports: ConstructorParameters<typeof ChatAgUi>[0]['ports']) {
  const chat = new ChatAgUi({ ports, approvals: createChatAgUiApprovals() });
  registerChatIpc(ports, chat);
  return chat;
}

function libraryChange({ publishChange }: Pick<ServicePorts, 'publishChange'>) {
  return () => {
    publishChange({ channel: LIBRARY_CHANNELS.changed });
    publishChange({ channel: PDF_CHANNELS.changed });
  };
}

function wireViews({ db, publishChange, ipcMain, sender, shell, mcp, tasks, registry, pluginTools, trash }: Pick<ServicePorts, 'publishChange' | 'ipcMain' | 'sender' | 'shell'> &
  Pick<ReturnType<typeof createDesktopIntegrations>, 'db' | 'mcp' | 'tasks' | 'trash'> & { registry: DesktopRegistry; pluginTools: Parameters<typeof bindPluginToolRead>[0] }) {
  const store = createViewStore({ db, changed: () => publishChange({ channel: viewChannels.changed }) });
  const resolve = bindViewResolution({ store, tasks, mcp, pluginRead: bindPluginToolRead(pluginTools) });
  registerViewsIpc({ registry, store, resolve, shell, ipcMain, trash, assertSender: ({ event }) => assertChatSender({ event, ports: sender }) });
  return store;
}

function wireChatFiles({ library, conversations, references, userData, ipcMain, assertSender, shell }: Parameters<typeof registerChatLink>[0] & { library: Awaited<ReturnType<typeof startDesktopLibrary>>;
  conversations: ReturnType<typeof createChatDatabase>['conversations']; references: ReturnType<typeof createChatReferences>; userData: string }) {
  const files = createChatFiles({ ...library, conversations, userData });
  files.register({ ipcMain, assertSender });
  references.register({ ipcMain, assertSender });
  registerChatLink({ ipcMain, shell, assertSender });
  return files;
}

function registerWorkspaceIpc({ registry, ipcMain, assertSender, db, packages, mcp, secrets, cards, mcpRefs, pluginRefs,
  messaging, publishChange, tasks, tracker, memory, notes, trash }: Pick<ReturnType<typeof createDesktopIntegrations>,
    'db' | 'packages' | 'mcp' | 'secrets' | 'cards' | 'mcpRefs' | 'pluginRefs' | 'tasks' | 'trash'> &
  Pick<ServicePorts, 'ipcMain' | 'publishChange'> & {
    registry: DesktopRegistry; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
    messaging: ReturnType<typeof startDesktopMessaging>; tracker: ReturnType<typeof bindTrackerImport>;
    memory: ReturnType<typeof wireDesktopMemory>; notes: ReturnType<typeof wireDesktopNotes>;
  }) {
  registerApiKeysIpc({ registry, ipcMain, assertSender, request: bindApiKeys({ db, packages, mcp, secrets, pluginRefs, messaging }),
    open: () => publishChange({ channel: API_KEY_CHANNELS.open }) });
  registerExternalMcpIpc({ registry, ipcMain, mcp, assertSender, trash });
  registerSecretsIpc({ registry, ipcMain, assertSender, secrets, cards, mcpRefs, pluginRefs, mcp });
  registerTaskIpc({ registry, ipcMain, tasks, tracker, assertSender, trash });
  memory.registerIpc({ registry, ipcMain, assertSender });
  notes.registerIpc({ registry, ipcMain, assertSender });
}

function wireAgentRuntime({ userData, runtimeEnv, values, publishInventory }:
  Pick<ServicePorts, 'userData' | 'runtimeEnv' | 'publishInventory'> & { values: ReturnType<typeof createAppValues> }) {
  const readyRuntime = createDesktopAgentRuntime({ baseEnv: omitDesktopVaultKey({ env: runtimeEnv }) });
  const inventory = startDesktopInventory({
    userData, values, scan: async (input) => (await readyRuntime).scanAgents(input), publish: (agents) => publishInventory({ agents }),
  });
  return { readyRuntime, inventory };
}

type PluginPackagesForCleanup = Pick<ReturnType<typeof createPluginPackages>, 'cleanup'>;

function wireTrashCollections({ db, trash, library, chats, runs, publishChange, packages, mcp, logger }: {
  db: ReturnType<typeof openDesktopDatabase>['db']; trash: TrashService; library: Awaited<ReturnType<typeof startDesktopLibrary>>;
  chats: ReturnType<typeof createChatDatabase>; runs: ReturnType<typeof createChatRunStore>; publishChange: ServicePorts['publishChange'];
  packages: PluginPackagesForCleanup; mcp: ReturnType<typeof bindDesktopMcp>; logger: ServicePorts['logger'];
}) {
  bindWorkspaceTrash({ db, trash, refresh: {
    notes: () => publishChange({ channel: NOTES_CHANNELS.changed }),
    tasks: () => publishChange({ channel: TASK_CHANNELS.changed }),
    views: () => publishChange({ channel: viewChannels.changed }),
  } });
  bindChatTrash({ db: chats.db, trash, protectedChat: runs.protectedChat,
    changed: () => { publishChange({ channel: CHAT_CHANNELS.historyChanged }); publishChange({ channel: scheduleChangedChannel }); } });
  const cleanupLibrary = bindLibraryTrash({ db, trash, library: library.library, changed: libraryChange({ publishChange }) });
  let pending = Promise.resolve();
  return () => {
    pending = pending.then(async () => {
      const results = await Promise.allSettled([cleanupLibrary(), packages.cleanup((input) => mcp.reconcilePlugin({ ...input, servers: [] }))]);
      for (const result of results) if (result.status === 'rejected') logger.error('[difm] Trash file cleanup will retry', result.reason);
    });
    return pending;
  };
}

function wireTrashMaintenance(ports: Parameters<typeof registerTrashIpc>[0] & { logger: ServicePorts['logger']; historyReady: Promise<unknown> }) {
  registerTrashIpc(ports);
  return startTrashPurge(ports);
}

export async function startServices(ports: ServicePorts) {
  const { userData, appVersion, publishChange, dialog, window, word, ipcMain, protocol, sender, runtimeEnv, logger } = ports;
  let chat: ChatAgUi | undefined;
  const { db, file, values, trash, trashChanged, tasks, packages, mcp, secrets, cards, mcpRefs, pluginRefs, pluginsChanged, confirm } =
    createDesktopIntegrations({ ...ports, approve: (request) => chat?.approve(request) });
  const library = await startDesktopLibrary({ db, file, userData, changed: libraryChange({ publishChange }), readWord: bindWordReader({ process: word }) });
  const { commands, registry } = bindCommands({ db, tasks, packages, mcp, pluginsChanged, publishChange, approve: (request) => chat?.approve(request) });
  const pluginTools = { packages, call: mcp.callPlugin, credentials: { secrets, pluginRefs } };
  const views = wireViews({ ...ports, db, tasks, mcp, registry, pluginTools, trash });
  const { readyRuntime, inventory } = wireAgentRuntime({ ...ports, values });
  const { chats, conversations, runs, historyReady } = openChatHistory({ userData, packages });
  const pdf = { api: createNodePdf(), library: library.pdf };
  const memory = wireDesktopMemory({ db, trash, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: MEMORY_CHANNELS.changed }) });
  const notes = wireDesktopNotes({ db, file, trash, library, pdf, packages, tasks, dialog, word, window, confirm, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: NOTES_CHANNELS.changed }) });
  const cleanup = wireTrashCollections({ db, trash, library, chats, runs, publishChange, packages, mcp, logger });
  await packages.ready;
  const selection = createAgentSelectionStore({ userData, values });
  const assertSender = ({ event }: { event: IpcMainInvokeEvent }) => assertChatSender({ event, ports: sender });
  registerCommandIpc({ commands, ipcMain, assertSender });
  const incoming = bindIncomingChat({ conversations, selection, chat: () => ready });
  const messaging = startDesktopMessaging({ registry, db, userData, tasks, ipcMain, assertSender, packages, call: mcp.callPlugin, receive: incoming.receive });
  const schedules = createDesktopSchedules({ db, chats, historyReady, tasks, protectedChat: runs.protectedChat,
    trash, packages, call: mcp.callPlugin, engines: inventory.available, runEngine: bindScheduledEngine({ chat: () => ready }),
    changed: () => publishChange({ channel: scheduleChangedChannel }) });
  const ready: Promise<DesktopChat> = createDesktopChat({ registry, userData, appVersion, readyRuntime, conversations, eventLog: historyReady, mcp, packages, tasks, pdf, memory, notes, library, views,
    credentialTools: { cards, secrets, pluginRefs }, extraTools: [...bindScheduleTools({ schedules }), buildInvokePluginTool(pluginTools)],
    messageTools: ({ externalWritesAllowed }) => bindMessageTools({ messaging, confirm, externalWritesAllowed }),
  });
  const references = createChatReferences({ db: chats.db, library: library.library, notes: notes.notes });
  const chatFiles = wireChatFiles({ ...ports, library, conversations, references, assertSender });
  const notifications = wireDesktopNotifications({ ...ports, db, messaging, assertSender, registry });
  registerAppDataIpc({ db, ipcMain, assertSender, values, registry, changed: () => publishChange({ channel: APP_DATA_CHANNELS.changed }) });
  const drainTasks = registerTaskRunnerIpc({ registry, ipcMain, tasks, packages, ready, selected: selection.read, assertSender });
  const tracker = bindTrackerImport({ tasks, packages, call: mcp.callPlugin });
  registerWorkspaceIpc({ registry, ipcMain, assertSender, db, packages, mcp, secrets, cards, mcpRefs, pluginRefs,
    messaging, publishChange, tasks, tracker, memory, notes, trash });
  const libraryIpc = registerDesktopLibrary({ registry, trash, ...library, ipcMain, assertSender, tasks, dialog, protocol, getWindow: window, env: runtimeEnv, platform: ports.platform });
  registerSheetsIpc({ ipcMain, assertSender, registry, sheets: library.sheets, library: library.library });
  registerScheduleIpc({ registry, ipcMain, schedules, assertSender });
  registerPdfIpc({ registry, ipcMain, assertSender, ...pdf, loadAsset: readPdfViewerAsset, ...bindPdfDialogs({ dialog, window }) });
  registerPluginIpc({ registry, ipcMain, packages, mcp, assertSender, changed: pluginsChanged });
  void ready.catch((error: unknown) => logger.error('[difm] Chat initialization failed', error));
  chat = wireChat({
    ipcMain, ready, registry, conversations, runs, historyReady, trash, listAgents: inventory.listAgents, modelsReady: inventory.modelsReady, selection, files: chatFiles, references,
    ...sender,
  });
  const close = bindServiceShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications, messaging, incoming, stopTracker: tracker.stop, logger });
  const stopTrash = wireTrashMaintenance({ registry, ipcMain, assertSender, trash, values, changed: trashChanged, cleanup, logger, historyReady });
  return { chat, close: async () => { commands.close(); await stopTrash(); await cleanup(); await close(); } };
}

function bindServiceShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications, messaging, incoming, stopTracker, logger }: {
  ready: Promise<DesktopChat>; db: ReturnType<typeof openDesktopDatabase>['db']; chats: ReturnType<typeof createChatDatabase>;
  inventory: ReturnType<typeof startDesktopInventory>; mcp: ReturnType<typeof bindDesktopMcp>; runs: ReturnType<typeof createChatRunStore>;
  packages: ReturnType<typeof createPluginPackages>; libraryIpc: ReturnType<typeof registerDesktopLibrary>;
  drainTasks: () => Promise<void>; schedules: ReturnType<typeof createDesktopSchedules>;
  notifications: ReturnType<typeof createDesktopNotifications>; messaging: ReturnType<typeof startDesktopMessaging>; stopTracker: () => void; logger: ServicePorts['logger'];
  incoming: ReturnType<typeof bindIncomingChat>;
}) {
  return async () => {
    stopTracker();
    messaging.stop();
    incoming.stop();
    const schedulesClosed = schedules.close();
    const notificationsClosed = notifications.close();
    await ready.then((chat) => chat.close()).catch((error: unknown) => logger.error('[difm] Chat shutdown failed', error));
    await Promise.all([inventory.drain(), mcp.close(), runs.drain(), packages.ready, libraryIpc.close(), drainTasks(), schedulesClosed, notificationsClosed, messaging.drain(), incoming.drain()]);
    messaging.close();
    db.close();
    chats.db.close();
  };
}
