/** Composition root shared by Electron and the loopback web host. */
import { fastApiId } from '../contracts/fast-api.ts';
import { skillsChangedChannel } from '../contracts/skills.ts';
import { loadFastApiKeys } from './fast-api-keys.ts';
import { buildLearnedSkillTool } from './plugins/learned-skill-tool.ts';
import { createSkillLearningStore } from './plugins/skill-learning-store.ts';
import { bindSkillLearning } from './plugins/skill-learning.ts';
import { registerSkillLearningIpc } from './plugins/skill-learning-ipc.ts';
import type { BrowserWindow, IpcMain, IpcMainInvokeEvent, Shell } from 'electron';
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
import { buildPluginToggleTool } from './plugins/toggle-tool.ts';
import { bindTogglePlugin, registerPluginIpc } from './plugins/ipc.ts';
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

function startTaskPlugins({ db, userData, bundledDir, publishChange }: Pick<ServicePorts, 'userData' | 'bundledDir' | 'publishChange'> & { db: ReturnType<typeof openDesktopDatabase>['db'] }) {
  const registry = createPluginRegistry({ db });
  const tasks = createTaskService({ db, pluginState: (input) => input.id === desktopTaskPluginId ? desktopTaskState : registry.get(input), changed: () => publishChange({ channel: TASK_CHANNELS.changed }) });
  tasks.types.register({ pluginId: desktopTaskPluginId, definitions: [todoDefinition] });
  const skills = createSkillLearningStore({ db, userData, changed: () => publishChange({ channel: skillsChangedChannel }) });
  const packages = createPluginPackages({ userData, registry, layers: createPluginLayers({ db }),
    bundledDir, skills,
    taskData: bindPluginTaskData({ db, tasks, registry }),
  });
  return { tasks, packages, skills };
}

async function createDesktopIntegrations({ env, ...ports }: ServicePorts) {
  const { userData, appVersion, dialog, shell, window, fetch } = ports;
  registerAppVersionIpc({ ipcMain: ports.ipcMain, app: { getVersion: () => appVersion }, isTrustedFrame: ports.sender.isTrustedFrame });
  const { db, file } = openDesktopDatabase({ userData, name: 'app.db' });
  const { tasks, packages, skills } = startTaskPlugins({ db, ...ports });
  const secrets = createDesktopSecrets({ db, file, userData, env });
  const fastApi = await loadFastApiKeys({ db, bundledDir: ports.bundledDir, secrets });
  const mcpStore = createExternalMcpStore({ db });
  const mcpRefs = bindMcpCredentials({ db });
  const pluginRefs = bindPluginSecretRefs({ db });
  const cards = createSecretCards();
  const mcp = bindDesktopMcp({ db, userData, appVersion, packages, dialog, window, shell, env, fetch,
    credentials: { refs: mcpRefs, secrets }, pluginRefs, store: mcpStore });
  const pluginsChanged = () => {
    ports.publishChange({ channel: TASK_CHANNELS.changed });
    ports.publishChange({ channel: PLUGIN_CHANNELS.changed });
  };
  const confirm = bindDesktopConfirmation({ dialog, window });
  const pluginToggle = buildPluginToggleTool({ packages, toggle: bindTogglePlugin({ packages, mcp, changed: pluginsChanged }), confirm });
  return { db, file, tasks, packages, skills, mcp, secrets, fastApi, cards, mcpRefs, pluginRefs, pluginsChanged, pluginToggle, confirm };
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

function wireDesktopNotifications({ db, messaging, assertSender, ...ports }: ServicePorts & {
  db: ReturnType<typeof openDesktopDatabase>['db']; messaging: ReturnType<typeof startDesktopMessaging>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { ipcMain, publishChange, focus, notification } = ports;
  const notifications = createDesktopNotifications({ db, extra: messaging.notifications, focus,
    changed: () => publishChange({ channel: notificationsChangedChannel }), ...notification });
  registerNotificationIpc({ ipcMain, notifications, assertSender });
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

function libraryChange({ publishChange }: Pick<ServicePorts, 'publishChange'>) {
  return () => {
    publishChange({ channel: LIBRARY_CHANNELS.changed });
    publishChange({ channel: PDF_CHANNELS.changed });
  };
}

function wireViews({ db, publishChange, ipcMain, sender, shell, mcp, tasks, pluginTools }: Pick<ServicePorts, 'publishChange' | 'ipcMain' | 'sender' | 'shell'> &
  Pick<Awaited<ReturnType<typeof createDesktopIntegrations>>, 'db' | 'mcp' | 'tasks'> & { pluginTools: Parameters<typeof bindPluginToolRead>[0] }) {
  const store = createViewStore({ db, changed: () => publishChange({ channel: viewChannels.changed }) });
  const resolve = bindViewResolution({ store, tasks, mcp, pluginRead: bindPluginToolRead(pluginTools) });
  registerViewsIpc({ store, resolve, shell, ipcMain, assertSender: ({ event }) => assertChatSender({ event, ports: sender }) });
  return store;
}

function wireChatFiles({ library, conversations, userData, ipcMain, assertSender, shell }: Parameters<typeof registerChatLink>[0] & { library: Awaited<ReturnType<typeof startDesktopLibrary>>;
  conversations: ReturnType<typeof createChatDatabase>['conversations']; userData: string }) {
  const files = createChatFiles({ ...library, conversations, userData });
  files.register({ ipcMain, assertSender });
  registerChatLink({ ipcMain, shell, assertSender });
  return files;
}

function wireFastApiKeys({ selection, inventory, publishChange, ...ports }: Omit<Parameters<typeof registerSecretsIpc>[0], 'keysChanged'> & {
  selection: ReturnType<typeof createAgentSelectionStore>; inventory: ReturnType<typeof startDesktopInventory>;
  publishChange: ServicePorts['publishChange'];
}) {
  registerSecretsIpc({ ...ports, keysChanged: () => {
    const selected = selection.read();
    if (selected?.agentId === fastApiId && !ports.fastApi.supports(selected.model)) {
      selection.save({ selection: selection.readCli() ?? { agentId: 'codex' } });
    }
    inventory.publish();
    publishChange({ channel: scheduleChangedChannel });
  } });
}

function wireSkillLearning({ ipcMain, assertSender, publishChange, pluginsChanged, ...ports }:
  Omit<Parameters<typeof registerSkillLearningIpc>[0], 'changed' | 'learning'> &
  Omit<Parameters<typeof bindSkillLearning>[0], 'changed'> & {
    publishChange: ServicePorts['publishChange']; pluginsChanged: () => void;
  }) {
  const changed = () => publishChange({ channel: skillsChangedChannel });
  const learning = bindSkillLearning({ ...ports, changed });
  registerSkillLearningIpc({ ipcMain, assertSender, skills: ports.skills, learning,
    changed: () => { changed(); pluginsChanged(); } });
  return learning;
}

export async function startServices(ports: ServicePorts) {
  const { userData, appVersion, publishChange, publishInventory, dialog, window, word, ipcMain, protocol, sender, runtimeEnv, logger } = ports;
  const { db, file, tasks, packages, skills, mcp, secrets, fastApi, cards, mcpRefs, pluginRefs, pluginsChanged, pluginToggle, confirm } = await createDesktopIntegrations(ports);
  const library = await startDesktopLibrary({ db, file, userData, changed: libraryChange({ publishChange }), readWord: bindWordReader({ process: word }) });
  const values = createAppValues({ db });
  const pluginTools = { packages, call: mcp.callPlugin, credentials: { secrets, pluginRefs } };
  const views = wireViews({ ...ports, db, tasks, mcp, pluginTools });
  const readyRuntime = createDesktopAgentRuntime({ baseEnv: omitDesktopVaultKey({ env: runtimeEnv }) });
  const inventory = startDesktopInventory({
    userData, values, scan: async (input) => (await readyRuntime).scanAgents(input), publish: (agents) => publishInventory({ agents }), additional: fastApi.engine,
  });
  const { chats, conversations, runs, historyReady } = openChatHistory({ userData, packages });
  const pdf = { api: createNodePdf(), library: library.pdf };
  const memory = wireDesktopMemory({ db, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: MEMORY_CHANNELS.changed }) });
  const notes = wireDesktopNotes({ db, file, pdf, packages, tasks, dialog, word, window, confirm, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: NOTES_CHANNELS.changed }) });
  await packages.ready;
  const selection = createAgentSelectionStore({ userData, values });
  const assertSender = ({ event }: { event: IpcMainInvokeEvent }) => assertChatSender({ event, ports: sender });
  const incoming = bindIncomingChat({ conversations, selection, chat: () => ready });
  const messaging = startDesktopMessaging({ db, userData, tasks, ipcMain, assertSender, packages, call: mcp.callPlugin, receive: incoming.receive });
  const schedules = createDesktopSchedules({ db, chats, historyReady, tasks, protectedChat: runs.protectedChat,
    packages, call: mcp.callPlugin, engines: inventory.available, runEngine: bindScheduledEngine({ chat: () => ready }),
    changed: () => publishChange({ channel: scheduleChangedChannel }) });
  const ready: Promise<DesktopChat> = createDesktopChat({ userData, skills, fastApi, appVersion, readyRuntime, conversations, eventLog: historyReady, mcp, packages, tasks, pdf, memory, notes, library, views,
    credentialTools: { cards, secrets, pluginRefs }, extraTools: [buildLearnedSkillTool({ skills }), ...bindScheduleTools({ schedules }), buildInvokePluginTool(pluginTools), pluginToggle],
    messageTools: ({ externalWritesAllowed }) => bindMessageTools({ messaging, confirm, externalWritesAllowed }),
  });
  const chatFiles = wireChatFiles({ ...ports, library, conversations, assertSender });
  const notifications = wireDesktopNotifications({ ...ports, db, messaging, assertSender });
  registerExternalMcpIpc({ ipcMain, mcp, assertSender });
  wireFastApiKeys({ ipcMain, assertSender, secrets, cards, mcpRefs, pluginRefs, mcp, fastApi, selection, inventory, publishChange });
  registerAppDataIpc({ db, ipcMain, assertSender, values });
  const drainTasks = registerTaskRunnerIpc({ ipcMain, tasks, packages, ready, selected: selection.readCli, assertSender });
  const tracker = bindTrackerImport({ tasks, packages, call: mcp.callPlugin });
  registerTaskIpc({ ipcMain, tasks, tracker, assertSender });
  memory.registerIpc({ ipcMain, assertSender });
  notes.registerIpc({ ipcMain, assertSender });
  const libraryIpc = registerDesktopLibrary({ ...library, ipcMain, assertSender, tasks, dialog, protocol, getWindow: window, env: runtimeEnv, platform: ports.platform });
  registerSheetsIpc({ ipcMain, assertSender, sheets: library.sheets });
  registerScheduleIpc({ ipcMain, schedules, assertSender });
  registerPdfIpc({ ipcMain, assertSender, ...pdf, loadAsset: readPdfViewerAsset, ...bindPdfDialogs({ dialog, window }) });
  const learning = wireSkillLearning({ ipcMain, assertSender, skills, packages, conversations, runs, eventLog: historyReady, chat: () => ready, publishChange, pluginsChanged });
  registerPluginIpc({ ipcMain, packages, mcp, assertSender, changed: pluginsChanged });
  void ready.catch((error: unknown) => logger.error('[difm] Chat initialization failed', error));
  registerChatIpc({
    ipcMain, ready, conversations, runs, historyReady, listAgents: inventory.listAgents, selection, fastModelAvailable: fastApi.supports, files: chatFiles,
    ...sender,
  });
  return { close: bindServiceShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications, messaging, incoming, learning, stopTracker: tracker.stop, logger }) };
}

function bindServiceShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications, messaging, incoming, learning, stopTracker, logger }: {
  ready: Promise<DesktopChat>; db: ReturnType<typeof openDesktopDatabase>['db']; chats: ReturnType<typeof createChatDatabase>;
  inventory: ReturnType<typeof startDesktopInventory>; mcp: ReturnType<typeof bindDesktopMcp>; runs: ReturnType<typeof createChatRunStore>;
  packages: ReturnType<typeof createPluginPackages>; libraryIpc: ReturnType<typeof registerDesktopLibrary>;
  drainTasks: () => Promise<void>; schedules: ReturnType<typeof createDesktopSchedules>;
  notifications: ReturnType<typeof createDesktopNotifications>; messaging: ReturnType<typeof startDesktopMessaging>; stopTracker: () => void; logger: ServicePorts['logger'];
  incoming: ReturnType<typeof bindIncomingChat>; learning: ReturnType<typeof bindSkillLearning>;
}) {
  return async () => {
    stopTracker();
    messaging.stop();
    incoming.stop();
    const schedulesClosed = schedules.close();
    const notificationsClosed = notifications.close();
    await ready.then((chat) => chat.close()).catch((error: unknown) => logger.error('[difm] Chat shutdown failed', error));
    await Promise.all([inventory.drain(), mcp.close(), runs.drain(), packages.ready, libraryIpc.close(), drainTasks(), schedulesClosed, notificationsClosed, messaging.drain(), incoming.drain(), learning.drain()]);
    messaging.close();
    db.close();
    chats.db.close();
  };
}
