import { bindEmbeddedEditors, type EmbeddedSources } from './views/embedded.ts';
import { createRecords } from './records/store.ts';
import { COMMAND_CHANNELS } from '../contracts/commands.ts';
import { createDesktopCommands, registerCommandIpc, type DesktopRegistry } from './commands/service.ts';
import { registerNavigation } from './commands/navigation.ts';
import { registerPluginCatalog } from './commands/plugins.ts';
import { registerTaskEdit } from './commands/edits.ts';
/** Composition root shared by Electron and the loopback web host. */
import type { BrowserWindow, IpcMain, IpcMainInvokeEvent, Shell } from 'electron';
import { API_KEY_CHANNELS } from '../contracts/api-keys.ts';
import { bindApiKeys } from './api-keys.ts';
import { bindCredentialRequests } from './plugins/credential-tool.ts';
import { registerApiKeysIpc } from './api-keys-ipc.ts';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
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
import { bindPageEffects } from './views/effects.ts';
import { bindSimulatedProvider } from './views/fake-provider.ts';
import { bindPageGrants } from './views/page-grants.ts';
import { bindPluginPageRuntime, supportedPageCommands } from './views/plugin-page-runtime.ts';
import { bindContributionCatalog } from './views/contribution-catalog.ts';
import { bindTemplates } from './views/templates.ts';
import { bindDesktopWidgetFrames } from './views/widget-frame.ts';
import { bindWidgets, validateWidgets } from './views/widgets.ts';
import { registerViewsIpc } from './views/ipc.ts';
import { bindPageBundles } from './views/page-bundles.ts';
import { bindViewResolution, grantedRead } from './views/resolve.ts';
import { createViewStore } from './views/store.ts';
import { viewChannels } from '../contracts/views.ts';
import { bindPluginToolRead, buildInvokePluginTool, requirePluginReadTool } from './plugins/invoke-tool.ts';
import { PLUGIN_CHANNELS } from '../contracts/plugins.ts';
import { registerSkillImports } from './skills/commands.ts';
import { registerSkillAccess } from './skills/access.ts';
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
  browserWidgets?: boolean;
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

function createDesktopIntegrations({ env, approve, ...ports }: ServicePorts & { approve: ChatAgUi['approve'] }) {
  const { userData, appVersion, dialog, shell, window, fetch } = ports;
  registerAppVersionIpc({ ipcMain: ports.ipcMain, app: { getVersion: () => appVersion }, isTrustedFrame: ports.sender.isTrustedFrame });
  const { db, file } = openDesktopDatabase({ userData, name: 'app.db' });
  const { tasks, packages } = startTaskPlugins({ db, ...ports });
  const secrets = createDesktopSecrets({ db, file, userData, env });
  const mcpStore = createExternalMcpStore({ db });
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
  return { db, file, tasks, packages, mcp, secrets, cards, mcpRefs, pluginRefs, pluginsChanged, confirm };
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

function wireViews({ db, publishChange, ipcMain, sender, shell, mcp, tasks, packages, protocol, browserWidgets, image, sources, registry, pluginTools }: Pick<ServicePorts, 'publishChange' | 'ipcMain' | 'sender' | 'shell' | 'protocol' | 'browserWidgets'> &
  Pick<ReturnType<typeof createDesktopIntegrations>, 'db' | 'mcp' | 'tasks' | 'packages'> & { image: (reference: string) => boolean; sources: EmbeddedSources; registry: DesktopRegistry; pluginTools: Parameters<typeof bindPluginToolRead>[0] }) {
  const grants = bindPageGrants(db);
  const catalog = bindContributionCatalog(packages, { allows: grants.allows, commands: supportedPageCommands });
  const changed = () => queueMicrotask(() => publishChange({ channel: viewChannels.changed }));
  const records = createRecords(db, changed);
  const store = createViewStore({ db, changed,
    validateWidgets: (draft) => validateWidgets(catalog, draft) });
  const templates = bindTemplates(catalog, store, records);
  const widgets = bindWidgets(catalog, store);
  const effects = bindPageEffects(db, bindSimulatedProvider(db));
  const pages = bindPluginPageRuntime({ catalog, grants, effects, store, changed });
  const widgetFrame = (token: string) => pages.has(token) ? pages.frame(token) : widgets.frame(token);
  if (!browserWidgets) bindDesktopWidgetFrames(protocol, widgetFrame);
  const resolve = bindViewResolution({ store, records, widgets, tasks, mcp, pluginRead: bindPluginToolRead(pluginTools) });
  const bundles = bindPageBundles({ store, records, catalog, image, connector: (source) => {
    try {
      if (source.target === 'plugin') requirePluginReadTool(packages, source.id, source.tool);
      else grantedRead(mcp, source);
      return true;
    } catch { return false; }
  } });
  const editors = bindEmbeddedEditors({ ...sources, db, store, changed });
  registerViewsIpc({ registry, editors, pages, effects, bundles, store, records, catalog, templates, widgets, resolve, shell, ipcMain, assertSender: ({ event }) => assertChatSender({ event, ports: sender }) });
  return { store, records, catalog, templates, editors, widgetFrame, refreshPageAccess: pages.revokeUnavailable };
}

function sharedImages(library: Awaited<ReturnType<typeof startDesktopLibrary>>['library']) {
  return (reference: string) => {
    const item = library.get({ id: reference.slice(4) });
    return item?.kind === 'image' && item.shared;
  };
}

function wireChatFiles({ library, conversations, references, userData, ipcMain, assertSender, shell }: Parameters<typeof registerChatLink>[0] & { library: Awaited<ReturnType<typeof startDesktopLibrary>>;
  conversations: ReturnType<typeof createChatDatabase>['conversations']; references: ReturnType<typeof createChatReferences>; userData: string }) {
  const files = createChatFiles({ ...library, conversations, userData });
  files.register({ ipcMain, assertSender });
  references.register({ ipcMain, assertSender });
  registerChatLink({ ipcMain, shell, assertSender });
  return files;
}

function registerWorkspaceIpc({ registry, ipcMain, assertSender, mcp, secrets, cards, mcpRefs, pluginRefs,
  apiKeys, publishChange, tasks, tracker, memory, notes }: Pick<ReturnType<typeof createDesktopIntegrations>,
    'mcp' | 'secrets' | 'cards' | 'mcpRefs' | 'pluginRefs' | 'tasks'> &
  Pick<ServicePorts, 'ipcMain' | 'publishChange'> & {
    registry: DesktopRegistry; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
    apiKeys: ReturnType<typeof bindApiKeys>; tracker: ReturnType<typeof bindTrackerImport>;
    memory: ReturnType<typeof wireDesktopMemory>; notes: ReturnType<typeof wireDesktopNotes>;
  }) {
  registerApiKeysIpc({ registry, ipcMain, assertSender, request: apiKeys,
    open: () => publishChange({ channel: API_KEY_CHANNELS.open }) });
  registerExternalMcpIpc({ registry, ipcMain, mcp, assertSender });
  registerSecretsIpc({ registry, ipcMain, assertSender, secrets, cards, mcpRefs, pluginRefs, mcp });
  registerTaskIpc({ registry, ipcMain, tasks, tracker, assertSender });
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

function wirePluginCommands(ports: Parameters<typeof registerPluginIpc>[0]) {
  registerPluginIpc(ports);
  registerSkillImports(ports);
}

function bindWorkspaceCredentials(ports: Parameters<typeof bindApiKeys>[0] & { cards: ReturnType<typeof createSecretCards> }) {
  const apiKeys = bindApiKeys(ports);
  return { apiKeys, credentialRequests: bindCredentialRequests({ cards: ports.cards, apiKeys }) };
}

export async function startServices(ports: ServicePorts) {
  const { userData, appVersion, publishChange, dialog, window, word, ipcMain, protocol, sender, runtimeEnv, logger } = ports;
  let chat: ChatAgUi | undefined;
  const { db, file, tasks, packages, mcp, secrets, cards, mcpRefs, pluginRefs, pluginsChanged, confirm } =
    createDesktopIntegrations({ ...ports, approve: (request) => chat?.approve(request) });
  const library = await startDesktopLibrary({ db, file, userData, changed: libraryChange({ publishChange }), readWord: bindWordReader({ process: word }) });
  const { commands, registry } = bindCommands({ db, tasks, packages, mcp, pluginsChanged, publishChange, approve: (request) => chat?.approve(request) });
  registerSkillAccess({ registry, packages, workDir: path.join(userData, 'chat-work') });
  const values = createAppValues({ db });
  const pluginTools = { packages, call: mcp.callPlugin, credentials: { secrets, pluginRefs } };
  const { readyRuntime, inventory } = wireAgentRuntime({ ...ports, values });
  const { chats, conversations, runs, historyReady } = openChatHistory({ userData, packages });
  const pdf = { api: createNodePdf(), library: library.pdf };
  const memory = wireDesktopMemory({ db, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: MEMORY_CHANNELS.changed }) });
  const notes = wireDesktopNotes({ db, file, library, pdf, packages, tasks, dialog, word, window, confirm, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: NOTES_CHANNELS.changed }) });
  const views = wireViews({ ...ports, db, tasks, packages, mcp, registry, pluginTools, image: sharedImages(library.library), sources: { ...library, notes: notes.service } });
  await packages.ready;
  const selection = createAgentSelectionStore({ userData, values });
  const assertSender = ({ event }: { event: IpcMainInvokeEvent }) => assertChatSender({ event, ports: sender });
  registerCommandIpc({ commands, ipcMain, assertSender });
  const incoming = bindIncomingChat({ conversations, selection, chat: () => ready });
  const messaging = startDesktopMessaging({ registry, db, userData, tasks, ipcMain, assertSender, packages, call: mcp.callPlugin, receive: incoming.receive });
  const { apiKeys, credentialRequests } = bindWorkspaceCredentials({ db, packages, mcp, secrets, pluginRefs, messaging, cards });
  const schedules = createDesktopSchedules({ db, chats, historyReady, tasks, protectedChat: runs.protectedChat,
    packages, call: mcp.callPlugin, engines: inventory.available, runEngine: bindScheduledEngine({ chat: () => ready }),
    changed: () => publishChange({ channel: scheduleChangedChannel }) });
  const ready: Promise<DesktopChat> = createDesktopChat({ registry, userData, appVersion, readyRuntime, conversations, eventLog: historyReady, mcp, packages, tasks, pdf, memory, notes, library, views: { ...views, openPage: (route: string) => commands.navigate({ page: route.slice(2) }), openOffice: (route: string) => commands.navigate({ page: route.slice(2) }) },
    credentialTools: { cards, secrets, request: credentialRequests.tool },
    extraTools: [...bindScheduleTools({ schedules }), buildInvokePluginTool(pluginTools, credentialRequests.tool.handler)],
    messageTools: ({ externalWritesAllowed }) => bindMessageTools({ messaging, confirm, externalWritesAllowed }),
  });
  const references = createChatReferences({ db: chats.db, library: library.library, notes: notes.notes });
  const chatFiles = wireChatFiles({ ...ports, library, conversations, references, assertSender });
  const notifications = wireDesktopNotifications({ ...ports, db, messaging, assertSender, registry });
  registerAppDataIpc({ db, ipcMain, assertSender, values, registry, views: views.store, publishChange });
  const drainTasks = registerTaskRunnerIpc({ registry, ipcMain, tasks, packages, ready, selected: selection.read, assertSender });
  const tracker = bindTrackerImport({ tasks, packages, call: mcp.callPlugin });
  registerWorkspaceIpc({ registry, ipcMain, assertSender, mcp, secrets, cards, mcpRefs, pluginRefs, apiKeys, publishChange, tasks, tracker, memory, notes });
  const libraryIpc = registerDesktopLibrary({ registry, ...library, ipcMain, assertSender, tasks, dialog, protocol, getWindow: window, env: runtimeEnv, platform: ports.platform });
  registerSheetsIpc({ ipcMain, assertSender, registry, sheets: library.sheets, library: library.library });
  registerScheduleIpc({ registry, ipcMain, schedules, assertSender });
  registerPdfIpc({ registry, ipcMain, assertSender, ...pdf, loadAsset: readPdfViewerAsset, ...bindPdfDialogs({ dialog, window }) });
  wirePluginCommands({ registry, ipcMain, packages, mcp, assertSender, changed: () => { pluginsChanged(); views.refreshPageAccess(); publishChange({ channel: viewChannels.changed }); } });
  void ready.catch((error: unknown) => logger.error('[difm] Chat initialization failed', error));
  chat = wireChat({ credentialRequests, ...sender,
    ipcMain, ready, registry, conversations, runs, historyReady, listAgents: inventory.listAgents, modelsReady: inventory.modelsReady, selection, files: chatFiles, references,
  });
  const close = bindServiceShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications, messaging, incoming, stopTracker: tracker.stop, logger });
  return { chat, widgetFrame: views.widgetFrame, close: () => { commands.close(); return close(); } };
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
