import { APP_DATA_CHANNELS } from '../contracts/app-data.ts';
import { COMMAND_CHANNELS } from '../contracts/commands.ts';
import { createDesktopCommands, registerCommandIpc, type DesktopRegistry } from './commands/service.ts';
import { registerAction } from './commands/actions.ts';
import { registerNavigation } from './commands/navigation.ts';
import { registerPluginCatalog } from './commands/plugins.ts';
import { registerTaskEdit } from './commands/edits.ts';
/** Composition root shared by Electron and the loopback web host. */
import { fastApiId } from '../contracts/fast-api.ts';
import { skillsChangedChannel } from '../contracts/skills.ts';
import { loadFastApiKeys, type FastApiKeys } from './fast-api-keys.ts';
import { buildLearnedSkillTool } from './plugins/learned-skill-tool.ts';
import { createSkillLearningStore } from './plugins/skill-learning-store.ts';
import { bindSkillLearning } from './plugins/skill-learning.ts';
import { registerSkillLearningIpc } from './plugins/skill-learning-ipc.ts';
import type { BrowserWindow, IpcMain, IpcMainInvokeEvent, Shell } from 'electron';
import { API_KEY_CHANNELS } from '../contracts/api-keys.ts';
import { bindApiKeys } from './api-keys.ts';
import { registerApiKeysIpc } from './api-keys-ipc.ts';
import { migrateScheduler } from '@difm/scheduler/sqlite';
import { randomUUID } from 'node:crypto';
import { activityChannel, activityQuery } from '../contracts/activity.ts';
import { redactError, redactSecrets } from '../contracts/redaction.ts';
import { createToolActivity } from './tool-activity.ts';
import { createNodePdf, readPdfViewerAsset } from '@difm/pdf/node';
import { notificationsChangedChannel } from '../contracts/notifications.ts';
import { startDesktopMessaging } from './messaging-wiring.ts';
import { phoneRunsChanged } from '../contracts/phone-runs.ts';
import { bindPhoneArtifacts } from './phone-artifacts.ts';
import { registerPhoneRunIpc } from './phone-run-ipc.ts';
import { createPhoneRunStore } from './phone-run-store.ts';
import { bindIncomingChat } from './messaging-chat.ts';
import { bindPhoneChat, phoneResultLink } from './phone-chat.ts';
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
import type { bindBackgroundResidency } from './background-residency.ts';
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
import { startBrowserCompanion, type BrowserCompanion } from './browser-tab/wiring.ts';


type ServicePorts = {
  userData: string; appVersion: string; bundledDir: string; browserUrl?: string; browserAssetsDir: string; unshareableOrigin?: string;
  env: NodeJS.ProcessEnv; runtimeEnv: NodeJS.ProcessEnv; platform: NodeJS.Platform;
  ipcMain: Pick<IpcMain, 'handle'>;
  sender: Pick<Parameters<typeof assertChatSender>[0]['ports'], 'ownContents' | 'isTrustedFrame'>;
  dialog: Parameters<typeof registerDesktopLibrary>[0]['dialog'];
  window: () => BrowserWindow | undefined;
  shell: Pick<Shell, 'openExternal'>;
  word: Parameters<typeof wireDesktopNotes>[0]['word'];
  protocol: Parameters<typeof registerDesktopLibrary>[0]['protocol'];
  notification: NotificationHost;
  background?: ReturnType<typeof bindBackgroundResidency>['attach'];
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
  const packages = createPluginPackages({ db, userData, registry, layers: createPluginLayers({ db }),
    bundledDir, skills,
    taskData: bindPluginTaskData({ db, tasks, registry }),
  });
  return { tasks, packages, skills };
}

async function createDesktopIntegrations({ env, approve, ...ports }: ServicePorts & { approve: ChatAgUi['approve'] }) {
  const { userData, appVersion, dialog, shell, window, fetch } = ports;
  registerAppVersionIpc({ ipcMain: ports.ipcMain, app: { getVersion: () => appVersion }, isTrustedFrame: ports.sender.isTrustedFrame });
  const { db, file } = openDesktopDatabase({ userData, name: 'app.db' });
  const { tasks, packages, skills } = startTaskPlugins({ db, ...ports });
  const secrets = createDesktopSecrets({ db, file, userData, env });
  await secrets.loadRedactionSecrets();
  const fastApi = await loadFastApiKeys({ db, bundledDir: ports.bundledDir, secrets });
  const mcpStore = createExternalMcpStore({ db });
  const mcpRefs = bindMcpCredentials({ db });
  const pluginRefs = bindPluginSecretRefs({ db });
  const cards = createSecretCards();
  const mcp = bindDesktopMcp({ db, userData, appVersion, packages, dialog, window, shell, env, fetch,
    credentials: { refs: mcpRefs, secrets }, pluginRefs, store: mcpStore, approve });
  let browser: BrowserCompanion;
  const pluginsChanged = () => {
    browser?.pluginChanged();
    ports.publishChange({ channel: TASK_CHANNELS.changed });
    ports.publishChange({ channel: PLUGIN_CHANNELS.changed });
  };
  const confirm = bindDesktopConfirmation({ dialog, window, approve });
  const startBrowser = async () => {
    browser = await startBrowserCompanion({ ...ports, assetsDir: ports.browserAssetsDir, packages });
    return browser;
  };
  return { db, file, tasks, packages, skills, mcp, secrets, fastApi, cards, mcpRefs, pluginRefs, pluginsChanged, confirm, startBrowser };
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
    changed: () => { publishChange({ channel: notificationsChangedChannel }); publishChange({ channel: scheduleChangedChannel }); }, ...notification });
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

function bindCommands({ db, tasks, packages, mcp, pluginsChanged, publishChange, approve }: Pick<Awaited<ReturnType<typeof createDesktopIntegrations>>,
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

function wireViews({ db, publishChange, ipcMain, sender, shell, mcp, tasks, registry, pluginTools }: Pick<ServicePorts, 'publishChange' | 'ipcMain' | 'sender' | 'shell'> &
  Pick<Awaited<ReturnType<typeof createDesktopIntegrations>>, 'db' | 'mcp' | 'tasks'> & { registry: DesktopRegistry; pluginTools: Parameters<typeof bindPluginToolRead>[0] }) {
  const store = createViewStore({ db, changed: () => publishChange({ channel: viewChannels.changed }) });
  const resolve = bindViewResolution({ store, tasks, mcp, pluginRead: bindPluginToolRead(pluginTools) });
  registerViewsIpc({ registry, store, resolve, shell, ipcMain, assertSender: ({ event }) => assertChatSender({ event, ports: sender }) });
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
  messaging, publishChange, tasks, tracker, memory, notes, fastApi, keysChanged }: Pick<Awaited<ReturnType<typeof createDesktopIntegrations>>,
    'db' | 'packages' | 'mcp' | 'secrets' | 'cards' | 'mcpRefs' | 'pluginRefs' | 'tasks' | 'fastApi'> &
  Pick<ServicePorts, 'ipcMain' | 'publishChange'> & {
    registry: DesktopRegistry; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
    messaging: ReturnType<typeof startDesktopMessaging>; tracker: ReturnType<typeof bindTrackerImport>;
    memory: ReturnType<typeof wireDesktopMemory>; notes: ReturnType<typeof wireDesktopNotes>; keysChanged: () => void;
  }) {
  const keys = bindApiKeys({ db, packages, mcp, secrets, pluginRefs, messaging, fastApi });
  registerApiKeysIpc({ registry, ipcMain, assertSender, request: async (input) => {
    const result = await keys(input);
    if (input.action === 'save' || input.action === 'remove') keysChanged();
    return result;
  },
    open: () => publishChange({ channel: API_KEY_CHANNELS.open }) });
  registerExternalMcpIpc({ registry, ipcMain, mcp, assertSender });
  registerSecretsIpc({ registry, ipcMain, assertSender, secrets, cards, mcpRefs, pluginRefs, mcp, fastApi, keysChanged });
  registerTaskIpc({ registry, ipcMain, tasks, tracker, assertSender });
  memory.registerIpc({ registry, ipcMain, assertSender });
  notes.registerIpc({ registry, ipcMain, assertSender });
}

function registerWorkspaceSurfaces(ports: Parameters<typeof registerWorkspaceIpc>[0] &
  Pick<ServicePorts, 'dialog' | 'window' | 'protocol' | 'runtimeEnv' | 'platform'> & {
    library: Awaited<ReturnType<typeof startDesktopLibrary>>;
    schedules: ReturnType<typeof createDesktopSchedules>;
    pdf: { api: ReturnType<typeof createNodePdf>; library: Awaited<ReturnType<typeof startDesktopLibrary>>['pdf'] };
    pluginsChanged: () => void;
  }) {
  const { registry, ipcMain, assertSender, library, tasks, dialog, protocol, window, runtimeEnv, schedules, pdf, packages, mcp, pluginsChanged } = ports;
  registerWorkspaceIpc(ports);
  const libraryIpc = registerDesktopLibrary({ registry, ...library, ipcMain, assertSender, tasks, dialog, protocol, getWindow: window, env: runtimeEnv, platform: ports.platform });
  registerSheetsIpc({ registry, ipcMain, assertSender, sheets: library.sheets, library: library.library });
  registerScheduleIpc({ registry, ipcMain, schedules, assertSender });
  registerPdfIpc({ registry, ipcMain, assertSender, ...pdf, loadAsset: readPdfViewerAsset, ...bindPdfDialogs({ dialog, window }) });
  registerPluginIpc({ registry, ipcMain, packages, mcp, assertSender, changed: pluginsChanged });
  return libraryIpc;
}

function wireAgentRuntime({ userData, runtimeEnv, values, publishInventory, fastApi }:
  Pick<ServicePorts, 'userData' | 'runtimeEnv' | 'publishInventory'> & { values: ReturnType<typeof createAppValues>; fastApi: FastApiKeys }) {
  const readyRuntime = createDesktopAgentRuntime({ baseEnv: omitDesktopVaultKey({ env: runtimeEnv }) });
  const inventory = startDesktopInventory({
    userData, values, scan: async (input) => (await readyRuntime).scanAgents(input), publish: (agents) => publishInventory({ agents }), additional: fastApi.engine,
  });
  return { readyRuntime, inventory };
}

function wirePhoneRuns({ ports, db, library, history, selection, chat, assertSender, registry }: {
  ports: ServicePorts; db: ReturnType<typeof createChatDatabase>['db']; library: Awaited<ReturnType<typeof startDesktopLibrary>>;
  history: ReturnType<typeof openChatHistory>['historyReady']; selection: ReturnType<typeof createAgentSelectionStore>;
  chat: () => Promise<DesktopChat>; assertSender: (input: { event: IpcMainInvokeEvent }) => void; registry: DesktopRegistry;
}) {
  const store = createPhoneRunStore({ db, changed: () => ports.publishChange({ channel: phoneRunsChanged }) });
  const phoneArtifacts = bindPhoneArtifacts({ ...library, store });
  const link = phoneResultLink({ configured: ports.env['DIFM_PHONE_RESULT_URL'], browser: ports.browserUrl });
  const phone = bindPhoneChat({ store, selection, chat, history, artifacts: phoneArtifacts, link });
  registerPhoneRunIpc({ registry, ipcMain: ports.ipcMain, assertSender, store, incoming: phone });
  return { phone, phoneArtifacts };
}

function wireSkillLearning({ ipcMain, assertSender, registry, publishChange, pluginsChanged, ...ports }:
  Omit<Parameters<typeof registerSkillLearningIpc>[0], 'changed' | 'learning'> &
  Omit<Parameters<typeof bindSkillLearning>[0], 'changed'> & {
    publishChange: ServicePorts['publishChange']; pluginsChanged: () => void;
  }) {
  const changed = () => publishChange({ channel: skillsChangedChannel });
  const learning = bindSkillLearning({ ...ports, changed });
  registerSkillLearningIpc({ registry, ipcMain, assertSender, skills: ports.skills, learning,
    changed: () => { changed(); pluginsChanged(); } });
  return learning;
}

function wireActivity({ db, registry, ipcMain, assertSender }: {
  db: ReturnType<typeof openDesktopDatabase>['db']; registry: DesktopRegistry; ipcMain: ServicePorts['ipcMain'];
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const activity = createToolActivity(db);
  const listActivity = registerAction(registry, { id: 'activity.list', input: activityQuery, risk: 'read', uiOnly: true,
    description: 'List command attempts and tool gaps.', apply: activity.list });
  ipcMain.handle(activityChannel, (event, input: unknown) => {
    assertSender({ event });
    return listActivity(activityQuery.parse(input));
  });
  return activity;
}

function redactedIpc(ipcMain: ServicePorts['ipcMain']): ServicePorts['ipcMain'] {
  return { handle: (channel, handler) => ipcMain.handle(channel, async (event, ...args) => {
    try { return await handler(event, ...args); }
    catch (error) {
      throw new Error(redactSecrets({ input: error instanceof Error ? error.message : 'The local DIFM request failed.' }));
    }
  }) };
}

function bindKeyChange({ selection, fastApi, inventory, publishChange }: {
  selection: ReturnType<typeof createAgentSelectionStore>; fastApi: FastApiKeys;
  inventory: ReturnType<typeof startDesktopInventory>; publishChange: ServicePorts['publishChange'];
}) {
  return () => {
    const selected = selection.read();
    const cli = selection.readCli();
    if (selected?.agentId === fastApiId && !fastApi.supports(selected.model) && cli) selection.save({ selection: cli });
    inventory.publish();
    publishChange({ channel: scheduleChangedChannel });
  };
}

async function prepareWorkspace({ ports, integrations, library, commands, registry }: {
  ports: ServicePorts; integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>;
  library: Awaited<ReturnType<typeof startDesktopLibrary>>; commands: ReturnType<typeof bindCommands>['commands']; registry: DesktopRegistry;
}) {
  const { db, file, tasks, packages, mcp, secrets, fastApi, pluginRefs, confirm } = integrations;
  const { userData, dialog, word, window, ipcMain, sender, publishChange } = ports;
  const values = createAppValues({ db });
  const pluginTools = { packages, call: mcp.callPlugin, credentials: { secrets, pluginRefs } };
  const views = wireViews({ ...ports, db, tasks, mcp, registry, pluginTools });
  const { readyRuntime, inventory } = wireAgentRuntime({ ...ports, values, fastApi });
  const { chats, conversations, runs, historyReady } = openChatHistory({ userData, packages });
  const pdf = { api: createNodePdf(), library: library.pdf };
  const memory = wireDesktopMemory({ db, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: MEMORY_CHANNELS.changed }) });
  const notes = wireDesktopNotes({ db, file, library, pdf, packages, tasks, dialog, word, window, confirm, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: NOTES_CHANNELS.changed }) });
  await packages.ready;

  const selection = createAgentSelectionStore({ userData, values });
  const assertSender = ({ event }: { event: IpcMainInvokeEvent }) => assertChatSender({ event, ports: sender });
  registerCommandIpc({ commands, ipcMain, assertSender });
  const activity = wireActivity({ db, registry, ipcMain, assertSender });
  return { values, pluginTools, views, readyRuntime, inventory, chats, conversations, runs, historyReady, pdf, memory, notes,
    selection, assertSender, activity };
}

export async function startServices(input: ServicePorts) {
  const ports = { ...input, ipcMain: redactedIpc(input.ipcMain) };
  const { userData, appVersion, publishChange, word, ipcMain, sender, logger } = ports;
  let chat: ChatAgUi | undefined;
  const integrations = await createDesktopIntegrations({ ...ports, approve: (request) => chat?.approve(request) });
  const { db, file, tasks, packages, skills, mcp, secrets, fastApi, cards, mcpRefs, pluginRefs, pluginsChanged, confirm } = integrations;
  const library = await startDesktopLibrary({ db, file, userData, changed: libraryChange({ publishChange }), readWord: bindWordReader({ process: word }) });
  const { commands, registry } = bindCommands({ db, tasks, packages, mcp, pluginsChanged, publishChange, approve: (request) => chat?.approve(request) });
  const { values, pluginTools, views, readyRuntime, inventory, chats, conversations, runs, historyReady, pdf, memory, notes,
    selection, assertSender, activity } = await prepareWorkspace({ ports, integrations, library, commands, registry });
  const browser = await integrations.startBrowser();
  const incoming = bindIncomingChat({ conversations, selection, chat: () => ready });
  const { phone, phoneArtifacts } = wirePhoneRuns({ ports, db: chats.db, library, history: historyReady, selection, chat: () => ready, assertSender, registry });
  const messaging = startDesktopMessaging({ registry, db, userData, tasks, ipcMain, assertSender, packages, call: mcp.callPlugin,
    receive: incoming.receive, phone, usePhoneTasks: () => selection.read()?.agentId !== fastApiId });
  migrateScheduler({ db });
  const notifications = wireDesktopNotifications({ ...ports, db, messaging, assertSender, registry });
  const schedules = createDesktopSchedules({ db, chats, historyReady, tasks, protectedChat: runs.protectedChat,
    packages, call: mcp.callPlugin, notifications, deliveryTargets: messaging.deliveryTargets, background: ports.background?.(values), engines: inventory.available, runEngine: bindScheduledEngine({ chat: () => ready }),
    changed: () => publishChange({ channel: scheduleChangedChannel }) });
  const ready: Promise<DesktopChat> = createDesktopChat({ registry, userData, appVersion, readyRuntime, conversations, eventLog: historyReady, mcp, packages, tasks, pdf, memory, notes, library, views, activity, fastApi, skills, phoneArtifacts, browser,
    credentialTools: { cards, secrets, pluginRefs }, extraTools: [buildLearnedSkillTool({ skills }), ...bindScheduleTools({ schedules }), buildInvokePluginTool(pluginTools)],
    messageTools: ({ externalWritesAllowed }) => bindMessageTools({ messaging, confirm, externalWritesAllowed }),
  });
  const references = createChatReferences({ db: chats.db, library: library.library, notes: notes.notes });
  const chatFiles = wireChatFiles({ ...ports, library, conversations, references, assertSender });
  registerAppDataIpc({ db, ipcMain, assertSender, values, registry, changed: () => publishChange({ channel: APP_DATA_CHANNELS.changed }) });
  const drainTasks = registerTaskRunnerIpc({ registry, ipcMain, tasks, packages, ready, selected: selection.readCli, assertSender });
  const tracker = bindTrackerImport({ tasks, packages, call: mcp.callPlugin });
  const libraryIpc = registerWorkspaceSurfaces({ ...ports, db, registry, assertSender, packages, mcp, secrets,
    cards, mcpRefs, pluginRefs, messaging, tasks, tracker, memory, notes, library, schedules, pdf, pluginsChanged, fastApi,
    keysChanged: bindKeyChange({ selection, fastApi, inventory, publishChange }) });
  const learning = wireSkillLearning({ ipcMain, assertSender, registry, skills, packages, conversations, runs,
    eventLog: historyReady, chat: () => ready, publishChange, pluginsChanged });
  void ready.catch((error: unknown) => logger.error('[difm] Chat initialization failed', redactError(error)));
  chat = wireChat({
    ipcMain, ready, registry, conversations, runs, historyReady, search: chats.search, listAgents: inventory.listAgents, modelsReady: inventory.modelsReady, selection, fastModelAvailable: fastApi.supports, files: chatFiles, references,
    ...sender,
  });
  const close = bindServiceShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications, messaging, incoming, phone, learning, browser, stopTracker: tracker.stop, logger });
  return { chat, close: () => { commands.close(); return close(); } };
}

function bindServiceShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications, messaging, incoming, phone, learning, browser, stopTracker, logger }: {
  ready: Promise<DesktopChat>; db: ReturnType<typeof openDesktopDatabase>['db']; chats: ReturnType<typeof createChatDatabase>;
  inventory: ReturnType<typeof startDesktopInventory>; mcp: ReturnType<typeof bindDesktopMcp>; runs: ReturnType<typeof createChatRunStore>;
  packages: ReturnType<typeof createPluginPackages>; libraryIpc: ReturnType<typeof registerDesktopLibrary>;
  drainTasks: () => Promise<void>; schedules: ReturnType<typeof createDesktopSchedules>;
  notifications: ReturnType<typeof createDesktopNotifications>; messaging: ReturnType<typeof startDesktopMessaging>; stopTracker: () => void; logger: ServicePorts['logger'];
  incoming: ReturnType<typeof bindIncomingChat>; phone: ReturnType<typeof bindPhoneChat>; browser: BrowserCompanion; learning: ReturnType<typeof bindSkillLearning>;
}) {
  return async () => {
    stopTracker();
    messaging.stop();
    incoming.stop();
    phone.stop();
    const browserClosed = browser?.close();
    const schedulesClosed = schedules.close();
    const notificationsClosed = notifications.close();
    await ready.then((chat) => chat.close()).catch((error: unknown) => logger.error('[difm] Chat shutdown failed', redactError(error)));
    await Promise.all([inventory.drain(), mcp.close(), runs.drain(), packages.ready, phone.drain().then(libraryIpc.close), drainTasks(), schedulesClosed, notificationsClosed, browserClosed, messaging.drain(), incoming.drain(), learning.drain()]);
    messaging.close();
    db.close();
    chats.db.close();
  };
}
