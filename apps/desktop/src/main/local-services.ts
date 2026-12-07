import type { EvalBrowser } from '../contracts/ainsep-browser.ts';
import { approvalChannels, chatApprovalHref } from '../contracts/chat-approval.ts';
import { createChatApprovalCards, type ChatApprovalCards } from './chat-approval-cards.ts';
import { registerPageControls } from './commands/page-controls.ts';
import { bindPageEntities } from './commands/page-entities.ts';
import { bindCalendarProvider, registerCalendar, type CalendarProvider } from '../features/calendar/main/index.ts';
import { calendarChanged } from '../features/calendar/contracts/index.ts';
import { z } from 'zod';
import { agentSelectionChanged } from '../features/tasks-run/contracts/index.ts';
import { wireMeetingRecording } from '../features/meeting/main/index.ts';
import { recordingChannels, recordingSource } from '../features/meeting/contracts/index.ts';
import { bindEmbeddedEditors, type EmbeddedSources } from './views/embedded.ts';
import { createRecords } from './records/store.ts';
import { TRASH_CHANNELS } from '../contracts/trash.ts';
import { CHAT_CHANNELS } from '../contracts/bridge.ts';
import { liveRecord, createTrashService, type TrashService } from './trash/service.ts';
import { bindLibraryTrash, bindWorkspaceTrash } from './trash/bindings.ts';
import { bindChatTrash } from './trash/chat.ts';
import { readTrashRetention, registerTrashIpc, startTrashPurge } from './trash/ipc.ts';
import { APP_DATA_CHANNELS } from '../contracts/app-data.ts';
import { wireComputerUse } from './computer-use/wiring.ts';
import type { ComputerControls } from './computer-use/session.ts';
import { legacyInput, officeExportAction, rendererInvocation } from '../features/command-gate/main/index.ts';
import { createOfficeSession } from '../features/office-session/main/index.ts';
import { COMMAND_CHANNELS } from '../contracts/commands.ts';
import { createDesktopCommands, registerCommandIpc, userCall, command, type DesktopCommands, type DesktopRegistry } from './commands/service.ts';
import { registerAction } from './commands/actions.ts';
import { DIFM_PANELS, HOME_PANEL_ID } from '../renderer/nav/panels.ts';
import { createNavModel } from '../renderer/nav/nav-model.ts';
import { workspacePanels } from '../renderer/nav/workspace-panels.ts';
import { registerNavigation } from './commands/navigation.ts';
import { registerPluginCatalog } from './commands/plugins.ts';
import { registerTaskEdit } from './commands/edits.ts';
/** Composition root shared by Electron and the loopback web host. */
import { fastApiId } from '../contracts/fast-api.ts';
import { skillsChangedChannel } from '../contracts/skills.ts';
import { loadFastApiKeys, type FastApiKeys } from './fast-api-keys.ts';
import { buildLearnedSkillTool, registerLearnedSkillList } from './plugins/learned-skill-tool.ts';
import { registerSkillCreate } from './plugins/skill-create-command.ts';
import { createSkillLearningStore } from './plugins/skill-learning-store.ts';
import { bindSkillLearning } from './plugins/skill-learning.ts';
import { registerSkillLearningIpc } from './plugins/skill-learning-ipc.ts';
import type { BrowserWindow, IpcMain, IpcMainInvokeEvent, Shell } from 'electron';
import { API_KEY_CHANNELS } from '../contracts/api-keys.ts';
import { bindApiKeys } from './api-keys.ts';
import { bindCredentialRequests } from './plugins/credential-tool.ts';
import { registerApiKeysIpc } from './api-keys-ipc.ts';
import { migrateScheduler } from '@difm/scheduler/sqlite';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { activityChannel } from '../contracts/activity.ts';
import { registerActivityHistory } from '../features/activity-undo/main/index.ts';
import { redactError, redactSecrets } from '../contracts/redaction.ts';
import { bindTaskQuery, bindViewTaskQuery, registerViewInspection } from '../features/page-check/main/index.ts';
import { createToolActivity } from './tool-activity.ts';
import type { DatabaseSync } from 'node:sqlite';
import { createNodePdf, readPdfViewerAsset } from '@difm/pdf/node';
import { notificationsChangedChannel } from '../contracts/notifications.ts';
import { audioChannels } from '../contracts/audio.ts';
import { wireAudio } from './audio.ts';
import { startDesktopMessaging } from './messaging-wiring.ts';
import { phoneRunsChanged } from '../contracts/phone-runs.ts';
import { bindPhoneArtifacts } from './phone-artifacts.ts';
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
import { registerStickyCommands } from './stickies/commands.ts';
import { wireDesktopNotes, type DesktopNotesWiring } from './notes-wiring.ts';
import { desktopTaskPluginId, desktopTaskState, todoDefinition } from './action-items/todo.ts';
import { MEMORY_CHANNELS } from '../contracts/memory.ts';
import { wireDesktopMemory } from './memory-wiring.ts';
import { createTaskService, type TaskService } from './tasks/service.ts';
import { registerActionItemCommands, registerAgentPickerCommands, registerPhoneRunIpc, registerTaskDraftCommands, registerTaskNavigation, registerTaskReferences, registerTaskRunnerIpc } from '../features/tasks-run/main/index.ts';
import { bindTrackerImport, readTrackerFile } from './tasks/tracker.ts';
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
import { bindPluginPageRuntime, registerPluginPageAccess, supportedPageCommands } from './views/plugin-page-runtime.ts';
import { bindContributionCatalog } from './views/contribution-catalog.ts';
import { bindTemplates } from './views/templates.ts';
import { bindDesktopWidgetFrames } from './views/widget-frame.ts';
import { bindWidgets, validateWidgets } from './views/widgets.ts';
import { registerViewsIpc } from './views/ipc.ts';
import { bindPageBundles } from './views/page-bundles.ts';
import { bindViewResolution, grantedRead } from './views/resolve.ts';
import { createViewStore } from './views/store.ts';
import { deckChannels } from '../contracts/slides.ts';
import { bindSlideAssets } from './slides/assets.ts';
import { registerDecksIpc } from './slides/ipc.ts';
import { wireDesign } from './design/ipc.ts';
import { bindLibraryFileActions, type LibraryDialogs } from './library/files.ts';
import { readLibraryText } from './library/text.ts';

import { registerTrashTable } from './trash/sql.ts';
import { filesGuidance, filesKeywords, wireFiles } from '../features/files/main/index.ts';
import { createDeckStore } from './slides/store.ts';
import { viewChannels } from '../contracts/views.ts';
import { bindPluginToolRead, requirePluginReadTool } from './plugins/invoke-tool.ts';
import { registerTranscriptionCommands } from './library/transcription.ts';
import { createPluginControlStore, type PluginControlStore } from './plugins/control-store.ts';
import { bindScopedControls, type ScopedControls } from './plugins/scoped-controls.ts';
import { PLUGIN_CHANNELS } from '../contracts/plugins.ts';
import { registerSkillImports } from './skills/commands.ts';
import { registerSkillAccess } from './skills/access.ts';
import { registerPluginIpc } from './plugins/ipc.ts';
import { bindPluginAudit, bindPostWrite, showPostWriteWarning } from './plugins/post-write.ts';
import { backupChannels } from '../contracts/workspace-backup.ts';
import { registerBackupIpc } from './backups/ipc.ts';
import { startWorkspaceBackups } from './backups/service.ts';
import { registerSetupIpc } from './workspace-setup.ts';
import { registerAppDataIpc } from './app-data-ipc.ts';
import type { bindBackgroundResidency } from './background-residency.ts';
import { bindLocalizedDialogs, nativeLocale, nativeText } from './localized-dialog.ts';
import { createAppValues } from './app-values.ts';
import { registerDashboard } from './dashboard.ts';
import { openDesktopDatabase } from './desktop-database.ts';
import { createChatReferences } from './chat-references.ts';
import { createChatFiles } from './chat-files.ts';
import { createChatDatabase } from './chat-database.ts';
import { createChatRunStore } from './chat-runs.ts';
import { bindDesktopMcp } from './desktop-mcp-wiring.ts';
import { omitDesktopVaultKey } from './desktop-vault-wiring.ts';
import { registerExternalMcpIpc } from './external-mcp-ipc.ts';
import { createDesktopSecrets } from './secrets.ts';
import { loginsChanged } from '../contracts/logins.ts';
import { registerLoginCommands } from './login-commands.ts';
import { registerSecretsIpc } from './secrets-ipc.ts';
import { createSecretCards } from './secret-cards.ts';
import { bindPluginSecretRefs } from './secret-refs.ts';
import { bindMcpCredentials, createExternalMcpStore } from './external-mcp-store.ts';
import { createChatAgUiApprovals } from './chat-ag-ui-approvals.ts';
import { createDesktopAutoPlugins } from './plugins/auto-plugin-runs.ts';
import { bindPluginSetup, type PluginSetup } from './plugins/setup-status.ts';
import { assertChatSender, ChatAgUi, registerChatIpc } from './chat-ipc.ts';
import { allowExternalWrites, createDesktopChat, type DesktopChat } from './desktop-chat-main.ts';
import { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';
import { registerGeminiToolCommands } from './commands/gemini-tools.ts';
import { createAgentSelectionStore, readAgentSelection } from './desktop-agent-selection.ts';
import { startDesktopInventory } from './desktop-inventory-cache.ts';
import { transcriptSource, libraryReference, LIBRARY_CHANNELS } from '../contracts/library.ts';
import { bindScanVision } from './ocr/vision.ts';
import { startDesktopLibrary, registerDesktopLibrary, type DesktopLibrary } from './library-wiring.ts';
import { bindWordReader } from './notes/adapters/word.ts';
import { registerSheetsIpc } from './sheets/ipc.ts';
import { createPdfSigning } from './pdf/signing.ts';
import { registerPdfIpc } from './pdf/ipc.ts';
import { bindPdfDialogs, readPickedPdf } from './pdf/dialogs.ts';
import { scheduleChangedChannel } from '../contracts/schedules.ts';
import { createDesktopSchedules, registerScheduleIpc } from './scheduler-wiring.ts';
import { scheduleBackgroundCommand, type SchedulePower } from '../features/schedules/main/index.ts';
import { bindScheduledEngine } from './scheduler/engine.ts';
import { bindScheduleTools } from './scheduler/tools.ts';
import { createActionModes, wireActionModeIpc } from './action-modes/wiring.ts';
import { startBrowserCompanion, type BrowserCompanion } from './browser-tab/wiring.ts';


type ServicePorts = {
  evalBrowser?: EvalBrowser;
  calendarProvider?: CalendarProvider;
  feedReader?: Parameters<typeof createDesktopSchedules>[0]['feedReader'];
  computerProvider?: Parameters<typeof wireComputerUse>[0]['providerOverride'];
  transcriptionFixture?: Parameters<typeof registerTranscriptionCommands>[0]['fixture'];
  observeEvalEvent?: Parameters<typeof createDesktopChat>[0]['observeEvalEvent'];
  userData: string; appVersion: string; bundledDir: string; browserUrl?: string; unshareableOrigin?: string;
  env: NodeJS.ProcessEnv; runtimeEnv: NodeJS.ProcessEnv; platform: NodeJS.Platform;
  ipcMain: Pick<IpcMain, 'handle'>;
  sender: Pick<Parameters<typeof assertChatSender>[0]['ports'], 'ownContents' | 'isTrustedFrame'>;
  commandNavigationTarget?: Parameters<typeof createDesktopCommands>[0]['navigationTarget'];
  dialog: Parameters<typeof registerDesktopLibrary>[0]['dialog'];
  systemLocale?: () => string;
  window: () => BrowserWindow | undefined;
  stickyDesktop?: boolean;
  shell: Pick<Shell, 'openExternal'>;
  word: Parameters<typeof wireDesktopNotes>[0]['word'];
  browserWidgets?: boolean;
  protocol: Parameters<typeof registerDesktopLibrary>[0]['protocol'];
  notification: NotificationHost;
  background?: ReturnType<typeof bindBackgroundResidency>['attach'];
  schedulePower?: SchedulePower;
  focus: () => void;
  computerControls?: ComputerControls;
  publishChange: (input: { channel: string }) => void;
  publishInventory: (input: { agents: DesktopAgentSummary[] }) => void;
  fetch: typeof globalThis.fetch;
  logger: Pick<Console, 'error'>;
};

function startTaskPlugins({ db, userData, bundledDir, publishChange, trash, evalBrowser }: Pick<ServicePorts, 'userData' | 'bundledDir' | 'publishChange' | 'evalBrowser'> & { db: ReturnType<typeof openDesktopDatabase>['db']; trash: TrashService }) {
  const registry = createPluginRegistry({ db });
  const tasks = createTaskService({ db, pluginState: (input) => input.id === desktopTaskPluginId ? desktopTaskState : registry.get(input), changed: () => publishChange({ channel: TASK_CHANNELS.changed }) });
  tasks.types.register({ pluginId: desktopTaskPluginId, definitions: [todoDefinition] });
  const skills = createSkillLearningStore({ db, userData, changed: () => publishChange({ channel: skillsChangedChannel }) });
  const packages = createPluginPackages({ db, userData, registry, trash, changed: () => publishChange({ channel: PLUGIN_CHANNELS.changed }), layers: createPluginLayers({ db, trash, changed: () => publishChange({ channel: PLUGIN_CHANNELS.changed }) }),
    bundledDir, skills,
    disabledPlugins: evalBrowser ? ['browser-tab', ...(!evalBrowser.ainsep ? ['ainsep'] : [])] : undefined,
    taskData: bindPluginTaskData({ db, tasks, registry, trash }),
  });
  return { tasks, packages, skills };
}

async function createDesktopIntegrations({ env, approve, ...ports }: ServicePorts & { approve: ChatAgUi['approve'] }) {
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
  const commands = createDesktopCommands({ db, approve, navigationTarget: ports.commandNavigationTarget,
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

function openChatHistory({ userData, packages }: Parameters<typeof createChatDatabase>[0]) {
  const chats = createChatDatabase({ userData, packages });
  const { conversations } = chats;
  const runs = createChatRunStore({ db: chats.db, saveMessage: conversations.saveMessage, ...chats.sessions });
  const historyReady = chats.eventLog.then(async (eventLog) => {
    if (chats.migrationError) throw chats.migrationError;
    await runs.recover({ eventLog });
    return eventLog;
  });
  return { chats, conversations, runs, historyReady };
}

function wireDesktopNotifications({ db, messaging, assertSender, registry, t, ...ports }: ServicePorts & {
  registry: DesktopRegistry; db: ReturnType<typeof openDesktopDatabase>['db']; messaging: ReturnType<typeof startDesktopMessaging>;
  t?: ReturnType<typeof nativeText>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { ipcMain, publishChange, focus, notification } = ports;
  const host = 'native' in notification ? { native: { ...notification.native, t } } : notification;
  const notifications = createDesktopNotifications({ db, extra: messaging.notifications, focus,
    changed: () => { publishChange({ channel: notificationsChangedChannel }); publishChange({ channel: scheduleChangedChannel }); }, ...host });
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

function bindCommands({ commands, tasks }: Pick<Awaited<ReturnType<typeof createDesktopIntegrations>>, 'commands' | 'tasks'>) {
  const { registry } = commands;
  registerPageControls(registry);
  registerTaskEdit({ registry, tasks });
  return { commands, registry };
}

function wireChat(ports: ConstructorParameters<typeof ChatAgUi>[0]['ports'], cards: ChatApprovalCards) {
  const chat = new ChatAgUi({ ports, approvals: createChatAgUiApprovals(), cards });
  registerChatIpc(ports, chat);
  return chat;
}

function libraryChange({ publishChange }: Pick<ServicePorts, 'publishChange'>) {
  return () => {
    publishChange({ channel: LIBRARY_CHANNELS.changed });
    publishChange({ channel: PDF_CHANNELS.changed });
  };
}

function wireViews({ db, publishChange, ipcMain, sender, shell, mcp, tasks, packages, protocol, browserWidgets, image, sources, registry, pluginTools, trash }: Pick<ServicePorts, 'publishChange' | 'ipcMain' | 'sender' | 'shell' | 'protocol' | 'browserWidgets'> &
  Pick<Awaited<ReturnType<typeof createDesktopIntegrations>>, 'db' | 'mcp' | 'tasks' | 'packages' | 'trash'> & { image: (reference: string) => boolean; sources: EmbeddedSources; registry: DesktopRegistry; pluginTools: Parameters<typeof bindPluginToolRead>[0] }) {
  const grants = bindPageGrants(db);
  const catalog = bindContributionCatalog(packages, { allows: grants.allows, commands: supportedPageCommands });
  const changed = () => queueMicrotask(() => publishChange({ channel: viewChannels.changed }));
  const records = createRecords(db, changed);
  const store = createViewStore({ db, trash, changed,
    validateWidgets: (draft) => validateWidgets(catalog, draft) });
  const templates = bindTemplates(catalog, store, records);
  const widgets = bindWidgets(catalog, store);
  const effects = bindPageEffects(db, bindSimulatedProvider(db));
  const pages = bindPluginPageRuntime({ catalog, grants, effects, store, changed });
  registerPluginPageAccess(registry, pages);
  const widgetFrame = (token: string) => pages.has(token) ? pages.frame(token) : widgets.frame(token);
  if (!browserWidgets) bindDesktopWidgetFrames(protocol, widgetFrame);
  const resolve = bindViewResolution({ store, records, widgets, mcp, pluginRead: bindPluginToolRead(pluginTools),
    queryTasks: bindViewTaskQuery(bindTaskQuery(tasks)), calendarToday: () => registry.invoke('calendar.today', {}, userCall()) });
  registerViewInspection({ registry, ready: catalog.ready, get: store.get, current: store.current, resolve,
    redactText: (input) => redactSecrets({ input }) });
  const bundles = bindPageBundles({ store, records, catalog, image, connector: (source) => {
    try {
      if (source.target === 'plugin') requirePluginReadTool(packages, source.id, source.tool);
      else grantedRead(mcp, source);
      return true;
    } catch { return false; }
  } });
  const editors = bindEmbeddedEditors({ ...sources, db, store, changed });
  const officeSession = createOfficeSession();
  registry.register(command({ ...officeExportAction({
    read: editors.exportFile,
    check: ({ id, node }, chatId) => {
      if (!node) {
        if (editors.officeItem(id).trashed) throw new Error('Choose an active Office item.');
        return;
      }
      const { view, conversationId } = store.get({ id });
      if (!view.saved && conversationId !== chatId) throw new Error('This page is unavailable in this chat.');
    },
    save: async ({ name, bytes }, chatId, validate) => {
      const item = await sources.library.save({ name, source: 'office-export', validate,
        link: { kind: 'chat', targetId: chatId },
        stage: ({ name }) => sources.files.stageBytes({ name, bytes }),
      });
      return { name: item.name, reference: `LIB:${item.id}`, page: `#/library/${item.id}` };
    },
  }), output: z.unknown(), outputSchema: {} }));
  registerViewsIpc({ registry, editors, officeSession, pages, effects, bundles, store, records, catalog, templates, widgets, resolve, shell, ipcMain,
    library: sources.library, files: sources.files, assertSender: ({ event }) => assertChatSender({ event, ports: sender }) });
  return { store, records, catalog, templates, editors, officeSession, widgetFrame, refreshPageAccess: pages.revokeUnavailable };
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

async function wireWorkspaceManagement(ports: ServicePorts, assertSender: (input: { event: IpcMainInvokeEvent }) => void,
  registry: DesktopRegistry, values: ReturnType<typeof createAppValues>, readyRuntime: ReturnType<typeof createDesktopAgentRuntime>) {
  registerSetupIpc({ registry, ipcMain: ports.ipcMain, assertSender, values, engines: async () => (await readyRuntime).setupEngines() });
  const backups = await startWorkspaceBackups({ ...ports, changed: () => ports.publishChange({ channel: backupChannels.changed }) });
  registerBackupIpc({ ...ports, registry, backups, assertSender, getWindow: ports.window });
  return backups.close;
}

function wireDecks({ db, publishChange, ipcMain, assertSender, library, registry, commands }: Pick<ServicePorts, 'publishChange' | 'ipcMain'> & {
  db: ReturnType<typeof openDesktopDatabase>['db']; registry: DesktopRegistry; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  library: Awaited<ReturnType<typeof startDesktopLibrary>>; commands: DesktopCommands;
}) {
  const store = createDeckStore({ db, changed: () => publishChange({ channel: deckChannels.changed }) });
  const assets = bindSlideAssets(library);
  registerDecksIpc({ db, ipcMain, assertSender, store, assets, registry, library, navigate: (page) => { commands.navigate({ page }); } });
}

function registerWorkspaceIpc({ registry, commands, ipcMain, assertSender, mcp, secrets, cards, mcpRefs, pluginRefs,
  apiKeys, publishChange, tasks, tracker, memory, notes, fastApi, keysChanged, controlStore, scoped, trash }: Pick<Awaited<ReturnType<typeof createDesktopIntegrations>>,
    'db' | 'packages' | 'mcp' | 'secrets' | 'cards' | 'mcpRefs' | 'pluginRefs' | 'tasks' | 'fastApi' | 'controlStore' | 'scoped' | 'trash'> &
  Pick<ServicePorts, 'ipcMain' | 'publishChange'> & {
    registry: DesktopRegistry; commands: DesktopCommands; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
    apiKeys: ReturnType<typeof bindApiKeys>; messaging: ReturnType<typeof startDesktopMessaging>; tracker: ReturnType<typeof bindTrackerImport>;
    memory: ReturnType<typeof wireDesktopMemory>; notes: ReturnType<typeof wireDesktopNotes>; keysChanged: () => void;
  }) {
  registerApiKeysIpc({ registry, ipcMain, assertSender, request: Object.assign(async (input: Parameters<typeof apiKeys>[0], actor: Parameters<typeof apiKeys>[1]) => {
    const result = await apiKeys(input, actor);
    if (input.action !== 'list') keysChanged();
    return result;
  }, apiKeys),
    open: () => publishChange({ channel: API_KEY_CHANNELS.open }) });
  registerExternalMcpIpc({ registry, ipcMain, mcp, assertSender, trash });
  registerSecretsIpc({ registry, ipcMain, assertSender, secrets, cards, mcpRefs, pluginRefs, mcp, fastApi, keysChanged, controlStore, scoped });
  registerTaskIpc({ registry, ipcMain, tasks, tracker, assertSender, trash, queryTasks: bindTaskQuery(tasks) });
  memory.registerIpc({ registry, ipcMain, assertSender });
  notes.registerIpc({ registry, ipcMain, assertSender, navigate: (page) => { commands.navigate({ page }); } });
}

function registerWorkspaceSurfaces(ports: Parameters<typeof registerWorkspaceIpc>[0] &
  Pick<ServicePorts, 'dialog' | 'window' | 'protocol' | 'runtimeEnv' | 'platform'> & {
    library: Awaited<ReturnType<typeof startDesktopLibrary>>;
    commands: ReturnType<typeof bindCommands>['commands'];
    schedules: ReturnType<typeof createDesktopSchedules>;
    pdf: ReturnType<typeof wirePdf>;
    pluginsChanged: () => void;
    pluginSetup: PluginSetup;
  }) {
  const { registry, commands, ipcMain, assertSender, library, tasks, dialog, protocol, window, runtimeEnv, schedules, pdf, packages, mcp, pluginsChanged, scoped } = ports;
  registerWorkspaceIpc(ports);
  wireDecks({ db: ports.db, publishChange: ports.publishChange, ipcMain, assertSender, library, registry, commands: ports.commands });
  wireDesign({ ipcMain, assertSender, db: ports.db, trash: ports.trash, publishChange: ports.publishChange, registry, library,
    assets: bindSlideAssets(library), navigate: (page) => { commands.navigate({ page }); } });
  const libraryIpc = registerDesktopLibrary({ registry, trash: ports.trash, ...library, ipcMain, assertSender, tasks, dialog, protocol, getWindow: window, env: runtimeEnv, platform: ports.platform });
  registerSheetsIpc({ registry, ipcMain, assertSender, sheets: library.sheets, library: library.library });
  registerScheduleIpc({ commands: ports.commands, ipcMain, schedules, assertSender });
  registerPdfIpc({ registry, ipcMain, assertSender, ...pdf, loadAsset: readPdfViewerAsset, ...bindPdfDialogs({ dialog, window }),
    readPdf: readPickedPdf, items: library.library, changed: () => ports.publishChange({ channel: PDF_CHANNELS.viewChanged }), navigate: (page) => { commands.navigate({ page }); } });
  wirePluginCommands({ registry, ipcMain, packages, mcp, assertSender, changed: pluginsChanged, scoped, setup: ports.pluginSetup });
  return libraryIpc;
}

function wireAgentRuntime({ userData, runtimeEnv, values, publishInventory, fastApi, bundledDir }:
  Pick<ServicePorts, 'userData' | 'runtimeEnv' | 'publishInventory' | 'bundledDir'> & { values: ReturnType<typeof createAppValues>; fastApi: FastApiKeys }) {
  const readyRuntime = createDesktopAgentRuntime({ baseEnv: omitDesktopVaultKey({ env: runtimeEnv }), bundledDir, userData });
  const inventory = startDesktopInventory({
    userData, values, scan: async (input) => (await readyRuntime).scanAgents(input), publish: (agents) => publishInventory({ agents }), additional: fastApi.engine,
  });
  return { readyRuntime, inventory };
}

function wirePdf({ db, library, publishChange }: { db: DatabaseSync; library: DesktopLibrary['pdf']; publishChange: ServicePorts['publishChange'] }) {
  const api = createNodePdf();
  return { api, library, signing: createPdfSigning({ db, library, api, changed: () => publishChange({ channel: PDF_CHANNELS.changed }) }) };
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

function wirePluginCommands(ports: Parameters<typeof registerPluginIpc>[0]) {
  registerPluginIpc(ports);
  registerSkillImports(ports);
}

function bindWorkspaceCredentials(ports: Parameters<typeof bindApiKeys>[0] & {
  cards: ReturnType<typeof createSecretCards>; registry: DesktopRegistry; pluginsChanged: () => void; scoped: ScopedControls;
  controlStore: PluginControlStore; computer: () => string | undefined;
}) {
  const apiKeys = bindApiKeys(ports);
  const pluginSetup = bindPluginSetup({ ...ports, keys: apiKeys.pluginRows });
  registerPluginCatalog({ ...ports, setup: pluginSetup, changed: ports.pluginsChanged });
  return { apiKeys, pluginSetup, credentialRequests: bindCredentialRequests({ cards: ports.cards, apiKeys }) };
}

function wirePhoneRuns({ ports, db, library, history, selection, chat, assertSender, registry, navigate }: {
  ports: ServicePorts; db: ReturnType<typeof createChatDatabase>['db']; library: Awaited<ReturnType<typeof startDesktopLibrary>>;
  history: ReturnType<typeof openChatHistory>['historyReady']; selection: ReturnType<typeof createAgentSelectionStore>;
  chat: () => Promise<DesktopChat>; assertSender: (input: { event: IpcMainInvokeEvent }) => void; registry: DesktopRegistry; navigate: (href: string) => void;
}) {
  const store = createPhoneRunStore({ db, changed: () => ports.publishChange({ channel: phoneRunsChanged }) });
  const phoneArtifacts = bindPhoneArtifacts({ ...library, store });
  const link = phoneResultLink({ configured: ports.env['DIFM_PHONE_RESULT_URL'], browser: ports.browserUrl });
  const phone = bindPhoneChat({ store, selection, chat, history, artifacts: phoneArtifacts, link });
  registerPhoneRunIpc({ registry, ipcMain: ports.ipcMain, assertSender, store, incoming: phone, navigate });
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
  registerSkillCreate({ registry, skills: ports.skills, changed });
  registerLearnedSkillList(registry, ports.skills);
  return learning;
}

function wireActivity({ db, registry, ipcMain, assertSender }: {
  db: ReturnType<typeof openDesktopDatabase>['db']; registry: DesktopRegistry; ipcMain: ServicePorts['ipcMain'];
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const activity = createToolActivity(db);
  registerActivityHistory({ registry, list: activity.list, listForChat: activity.listForChat,
    redactTool: (name) => /^[\w.-]{1,160}$/u.test(name) ? redactSecrets({ input: name }, { redactPii: true }) : '[redacted tool name]' });
  ipcMain.handle(activityChannel, (event, input: unknown) => {
    assertSender({ event });
    return registry.invoke('activity.list', input, userCall());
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
    publishChange({ channel: PLUGIN_CHANNELS.changed });
  };
}

/** Security guidance reviews successful writes and returns its advisory with the command result. */
function wirePostWrite({ db, registry, packages, call }: Pick<Awaited<ReturnType<typeof createDesktopIntegrations>>, 'db' | 'packages'> & {
  registry: DesktopRegistry; call: Parameters<typeof bindPostWrite>[0]['call'];
}) {
  const postWrite = bindPostWrite({ packages, call, audit: bindPluginAudit(db) });
  registry.observeResults(async ({ id, input, caller, output }) => {
    if (registry.describe(id)?.risk === 'secret') return output;
    const warning = await postWrite({ operation: id, input, runId: caller.turn, signal: caller.signal });
    if (!warning) return output;
    await showPostWriteWarning(caller.tool?.options?.emitSurface, warning);
    return output && typeof output === 'object' && !Array.isArray(output) ? { ...output, warning } : { result: output, warning };
  });
  return postWrite;
}

async function prepareWorkspace({ ports, integrations, library, commands, registry, values, selection }: {
  ports: ServicePorts; integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>;
  library: Awaited<ReturnType<typeof startDesktopLibrary>>; commands: ReturnType<typeof bindCommands>['commands']; registry: DesktopRegistry;
  values: ReturnType<typeof createAppValues>; selection: ReturnType<typeof createAgentSelectionStore>;
}) {
  const { db, file, tasks, packages, mcp, secrets, fastApi, pluginRefs, scoped, trash } = integrations;
  const { userData, word, window, ipcMain, sender, publishChange } = ports;
  const { dialog } = integrations;
  registerSkillAccess({ registry, packages, workDir: path.join(userData, 'chat-work') });
  const pluginTools = { packages, call: mcp.callPlugin, credentials: { secrets, pluginRefs }, scoped, router: integrations.modes.router };
  const postWrite = wirePostWrite({ db, registry, packages, call: mcp.callPlugin });
  const { readyRuntime, inventory } = wireAgentRuntime({ ...ports, values, fastApi });
  registerGeminiToolCommands({ registry, tools: async () => (await readyRuntime).geminiTools, evaluation: Boolean(ports.evalBrowser) });
  const { chats, conversations, runs, historyReady } = openChatHistory({ userData, packages });
  const pdf = wirePdf({ db, library: library.pdf, publishChange });
  const memory = wireDesktopMemory({ db, trash, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: MEMORY_CHANNELS.changed }) });
  const notes = wireDesktopNotes({ db, file, trash, library, pdf, packages, tasks, dialog, word, window, now: Date.now, newId: randomUUID, stickyDesktop: ports.stickyDesktop,
    changed: () => publishChange({ channel: NOTES_CHANNELS.changed }) });
  const views = wireViews({ ...ports, db, tasks, packages, mcp, registry, pluginTools, trash, image: sharedImages(library.library), sources: { ...library, notes: notes.service } });
  const cleanup = wireTrashCollections({ db, trash, library, chats, runs, publishChange, packages, mcp, logger: ports.logger });
  await packages.ready;
  const assertSender = ({ event }: { event: IpcMainInvokeEvent }) => assertChatSender({ event, ports: sender });
  registerCommandIpc({ commands, ipcMain, assertSender, invoke: rendererInvocation((id, input) => registry.invoke(id, input, userCall())) });
  const activity = wireActivity({ db, registry, ipcMain, assertSender });
  const browser = await integrations.startBrowser();
  if (ports.evalBrowser && (packages.enabled({ id: 'ainsep' }) !== Boolean(ports.evalBrowser.ainsep) ||
    browser.chromeIntegration('claude') || browser.enabled())) throw new Error('Eval browser isolation did not start.');
  const computer = await wireComputerControl({ ports, integrations, registry, assertSender, readyRuntime });
  const closeLogins = registerLoginCommands({
    ipcMain, assertSender, registry, vault: secrets.logins, cards: integrations.cards, unshareableOrigin: ports.unshareableOrigin,
    changed: () => publishChange({ channel: loginsChanged }),
    target: async ({ usernameRef, passwordRef, submitRef, computer: target }, chatId, signal) => target
      ? computer.loginTarget?.(target, chatId, signal)
      : browser.loginTarget(chatId, { usernameRef, passwordRef, submitRef }),
  });
  const { modes } = integrations;
  modes.attach({ stop: (mode) => {
    if (mode === 'computer') computer.stop();
    if (mode === 'browser-tab') browser.stop();
  }, computer: computer.granted });
  wireActionModeIpc({ registry, modes, ipcMain, assertSender, runLink: runs.link });
  return { pluginTools, postWrite, views, readyRuntime, inventory, chats, conversations, runs, historyReady, pdf, memory, notes,
    assertSender, activity, browser, cleanup, computer, closeLogins };
}

function wireChannelRuns({ ports, integrations, values, conversations, ...phonePorts }: Parameters<typeof wirePhoneRuns>[0] & {
  integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>; values: ReturnType<typeof createAppValues>;
  conversations: ReturnType<typeof openChatHistory>['conversations'];
}) {
  const { userData, ipcMain, publishChange } = ports;
  const { db, tasks, packages, mcp, secrets, pluginRefs } = integrations;
  const { selection, chat, assertSender, registry } = phonePorts;
  const incoming = bindIncomingChat({ conversations, selection, chat });
  const { phone, phoneArtifacts } = wirePhoneRuns({ ports, ...phonePorts });
  const audio = wireAudio({ registry, db, values, ipcMain, assertSender, packages, call: mcp.callPlugin, refs: pluginRefs, secrets,
    changed: () => { publishChange({ channel: audioChannels.changed }); publishChange({ channel: PLUGIN_CHANNELS.changed }); } });
  const messaging = startDesktopMessaging({ registry, db, userData, tasks, ipcMain, assertSender, packages, call: mcp.callPlugin, audio,
    receive: incoming.receive, phone, usePhoneTasks: () => selection.read()?.agentId !== fastApiId,
    changed: () => publishChange({ channel: PLUGIN_CHANNELS.changed }) });
  return { incoming, phone, phoneArtifacts, audio, messaging };
}

/** The computer-use provider plugin: owner app grants, native Stop controls and the provider's MCP server. */
async function wireComputerControl({ ports, integrations, registry, assertSender, readyRuntime }: {
  ports: ServicePorts; integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>; registry: DesktopRegistry;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void; readyRuntime: ReturnType<typeof createDesktopAgentRuntime>;
}) {
  const { db, packages, observePluginChange, modes } = integrations;
  const computer = await wireComputerUse({ db, packages, registry, assertSender, userData: ports.userData, ipcMain: ports.ipcMain,
    publishChange: ports.publishChange, env: ports.runtimeEnv, modes, readPath: async () => (await readyRuntime).readPath(), controls: ports.computerControls, providerOverride: ports.computerProvider });
  observePluginChange(computer.refresh);
  return computer;
}

function wireFilesPage({ commands, views, library, trash, fileActions, ...ports }: Omit<Parameters<typeof wireFiles>[0], 'navigate' | 'office' | 'library' | 'files' | 'readText' | 'trash' | 'visibility' | 'download' | 'importPaths'> & {
  commands: DesktopCommands; views: ReturnType<typeof wireViews>; library: DesktopLibrary; trash: TrashService;
  fileActions: ReturnType<typeof bindLibraryFileActions>;
}) {
  wireFiles({ ...ports, library: library.library, files: library.files,
    download: (id) => fileActions.export({ id }), importPaths: (filePaths) => fileActions.drop({ filePaths }),
    readText: (item) => readLibraryText({ item, files: library.files, readWord: library.readWord, maxChars: 20_000 }),
    visibility: { boards: liveRecord('designBoard', 'b.id'), pages: liveRecord('view', 'editable_views.id') },
    trash: { move: trash.move, visibleSql: liveRecord('fileFolder', 'file_folders.id'),
      register: (options) => registerTrashTable(trash, 'fileFolder', ports.db, 'file_folders', {
        ...options, title: 'name', kind: "'Folder'",
      }) },
    navigate: (page, caller) => {
      if (caller.chatScope?.openPage) caller.chatScope.openPage(page);
      else commands.navigate({ page });
    }, office: { request: views.editors.officeRequest, item: views.editors.officeItem } });
}

function wireAppData({ commands, tasks, views, library, trash, dialogs, calendar, ...ports }: Omit<Parameters<typeof registerAppDataIpc>[0], 'views' | 'sidebarGroups'> & {
  commands: DesktopCommands; tasks: TaskService; views: ReturnType<typeof wireViews>; library: DesktopLibrary; trash: TrashService;
  dialogs: LibraryDialogs; calendar: ReturnType<typeof registerCalendar>;
}) {
  const fileActions = bindLibraryFileActions({ ...library, tasks, ...dialogs });
  wireFilesPage({ ...ports, library, trash, commands, views, fileActions });
  const panels = () => workspacePanels(DIFM_PANELS, tasks.types.list(), { saved: views.store.list(), plugins: views.catalog.panels() });
  registerNavigation({ commands, panels, lookupEntity: bindPageEntities({ registry: commands.registry, calendar, views }) });
  registerAppDataIpc({ ...ports, views: views.store,
    sidebarGroups: () => createNavModel({ panels: panels(), defaultPanelId: HOME_PANEL_ID }).groups });
}

function bindAutoPlugins({ db, packages, values, publishChange }: {
  db: ReturnType<typeof openDesktopDatabase>['db']; packages: ReturnType<typeof createPluginPackages>;
  values: ReturnType<typeof createAppValues>; publishChange: ServicePorts['publishChange'];
}) {
  return createDesktopAutoPlugins({ db, packages, readMode: () => values.read({ key: 'agentPlugins' }),
    writeMode: (mode) => { values.setAll({ entries: [['agentPlugins', mode]] }); publishChange({ channel: APP_DATA_CHANNELS.changed }); } });
}

function wireWorkspaceCommands({ ports, assertSender, commands, integrations, schedules, pluginTools, library }: {
  ports: ServicePorts; assertSender: Parameters<typeof registerCalendar>[0]['assertSender']; commands: DesktopCommands;
  integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>;
  schedules: ReturnType<typeof createDesktopSchedules>; pluginTools: Parameters<typeof bindPluginToolRead>[0];
  library: Awaited<ReturnType<typeof startDesktopLibrary>>;
}) {
  const { mcp, tasks } = integrations;
  registerTranscriptionCommands({ registry: commands.registry, ...library, ...pluginTools, fixture: ports.transcriptionFixture });
  const propose = bindPluginToolRead(pluginTools);
  return registerCalendar({ registry: commands.registry, ipcMain: ports.ipcMain, assertSender, user: userCall,
    show: (href, caller) => {
      const page = (href ?? '#/calendar').slice(2);
      if (caller.chatScope?.openPage) caller.chatScope.openPage(page);
      else commands.navigate({ page });
    },
    changed: () => ports.publishChange({ channel: calendarChanged }),
    local: { tasks: () => tasks.list({}), schedules: schedules.list },
    mayWrite: (caller) => caller.actor === 'user' || (caller.chatScope?.externalWritesAllowed === true && allowExternalWrites({ tasks })),
    provider: ports.calendarProvider ?? bindCalendarProvider({ mcp,
      propose: (args, signal) => propose({ id: 'google-calendar', tool: 'calendar.propose_event', arguments: args }, signal),
    }),
  });
}

function wireTasks({ registry, ipcMain, publishChange, assertSender, tasks, packages, mcp, ready, selection, inventory, library, notes, navigate, fastApi }:
  Pick<Awaited<ReturnType<typeof createDesktopIntegrations>>, 'tasks' | 'packages' | 'mcp' | 'fastApi'> &
  Pick<ServicePorts, 'ipcMain' | 'publishChange'> & {
    registry: DesktopRegistry; assertSender: (input: { event: IpcMainInvokeEvent }) => void; ready: Promise<DesktopChat>;
    selection: ReturnType<typeof createAgentSelectionStore>; inventory: ReturnType<typeof startDesktopInventory>;
    library: Awaited<ReturnType<typeof startDesktopLibrary>>; notes: ReturnType<typeof wireDesktopNotes>; navigate: (href: string) => void;
  }) {
  registerTaskNavigation({ ipcMain, assertSender, registry, tasks, navigate });
  registerTaskDraftCommands({ registry, tasks });
  registerActionItemCommands({ registry, ...notes.actionItems });
  const drainTasks = registerTaskRunnerIpc({ registry, ipcMain, tasks, packages, ready, available: inventory.available, selected: selection.readCli, validateSelection: (input) => readAgentSelection({ input }), assertSender });
  const tracker = bindTrackerImport({ tasks, packages, call: mcp.callPlugin });
  registerTaskReferences({ registry, tasks, tracker, readTracker: (reference, caller) => readTrackerFile(library, reference, caller) });
  registerAgentPickerCommands({ registry, listAgents: inventory.listAgents, ...selection, validate: (input) => readAgentSelection({ input }),
    fastModelAvailable: fastApi.supports, changed: () => publishChange({ channel: agentSelectionChanged }) });
  return { tracker, drainTasks };
}

function startSchedules(options: Parameters<typeof createDesktopSchedules>[0], { registry, t, schedulePower }: {
  registry: DesktopRegistry; t: ((message: string) => string) | undefined; schedulePower?: SchedulePower;
}) {
  const schedules = createDesktopSchedules(options);
  registerAction(registry, scheduleBackgroundCommand({
    read: () => schedules.readBackground?.(), save: schedules.saveBackground, t,
  }));
  const disconnect = schedulePower?.(schedules);
  return { ...schedules, close: () => { disconnect?.(); return schedules.close(); } };
}

function wireRecording({ ipcMain, publishChange, registry, commands, assertSender, library, notes, chats, trash }:
  Pick<ServicePorts, 'ipcMain' | 'publishChange'> & {
    registry: DesktopRegistry; commands: DesktopCommands; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
    library: Awaited<ReturnType<typeof startDesktopLibrary>>; notes: ReturnType<typeof wireDesktopNotes>;
    chats: ReturnType<typeof openChatHistory>['chats']; trash: TrashService;
  }) {
  const references = createChatReferences({ registry, db: chats.db, library: library.library, notes: notes.notes });
  const recording = wireMeetingRecording({ ipcMain, registry, assertSender,
    userCall: (libraryChatId) => libraryChatId ? { ...userCall(), chatScope: { externalWritesAllowed: false, libraryChatId } } : userCall(),
    changed: () => publishChange({ channel: recordingChannels.changed }),
    save: async ({ name, bytes, mime, chatId }) => {
      const item = await library.library.save({ name, source: recordingSource,
        ...(chatId ? { link: { kind: 'chat', targetId: chatId } } : {}),
        stage: async ({ name }) => {
          const staged = await library.files.stageBytes({ name, bytes });
          return { ...staged, info: { ...staged.info, mime, kind: 'other' } };
        },
      });
      return { name: item.name, reference: libraryReference(item), path: `#/library/${item.id}` };
    },
    exists: (file) => Boolean(library.library.get({ id: file.reference.slice(4) })),
    trash: (file, caller) => { trash.move('library', [file.reference.slice(4)], caller); },
    get: (reference, transcriptOnly) => {
      const item = library.library.get({ id: reference.slice(4) });
      if (!item || (item.source !== transcriptSource && (transcriptOnly || item.source !== recordingSource))) {
        throw new Error('This recording or transcript is unavailable.');
      }
      return { name: item.name, reference, path: `#/library/${item.id}` };
    },
    open: ({ path }) => { commands.navigate({ page: path.slice(2) }); },
    grant: references.add,
  });
  return { references, recording };
}

function bindChatApproval({ publishChange, logger }: Pick<ServicePorts, 'publishChange' | 'logger'>) {
  let chat: ChatAgUi | undefined;
  let scopeOf: DesktopChat['scopeOf'] | undefined;
  const request: ChatAgUi['approve'] = (request) => {
    const ask = request.daemonRunId && scopeOf?.({ runId: request.daemonRunId })?.approveInChat;
    if (ask) return request.proposal ? ask(request.proposal) : Promise.resolve(false);
    return chat?.approve(request);
  };
  return {
    request,
    bindChat: (ports: Parameters<typeof wireChat>[0], { locale, t, commands }: Pick<Awaited<ReturnType<typeof createDesktopIntegrations>>, 'locale' | 't' | 'commands'>) => {
      void ports.ready.then((service) => { scopeOf = service.scopeOf; })
        .catch((error: unknown) => logger.error('[difm] Chat initialization failed', redactError(error)));
      chat = wireChat(ports, createChatApprovalCards({ locale, t, changed: () => {
        // A command can open a workspace page before requesting approval. Reveal its existing chat card in the dock.
        if (chat?.pendingApproval()) commands.setAssistant({ type: 'open' });
        publishChange({ channel: approvalChannels.changed });
      } }));
      return chat;
    },
  };
}

export async function startServices(input: ServicePorts) {
  const ports = { ...input, ipcMain: redactedIpc(input.ipcMain) };
  const { userData, appVersion, publishChange, word, ipcMain, sender, logger } = ports;
  const approval = bindChatApproval(ports);
  const integrations = await createDesktopIntegrations({ ...ports, approve: approval.request });
  const { db, file, values, trash, trashChanged, tasks, packages, skills, mcp, secrets, fastApi, cards, mcpRefs, pluginRefs, pluginsChanged, confirm, controlStore, scoped } = integrations;
  const selection = createAgentSelectionStore({ userData, values });
  const library = await startDesktopLibrary({ db, file, userData, changed: libraryChange({ publishChange }),
    readWord: bindWordReader({ process: word }), vision: bindScanVision({ current: selection.read, chat: () => ready, userData }) });
  const { commands, registry } = bindCommands(integrations);
  const navigate = (href: string) => { commands.navigate({ page: href.slice(2) }); };
  const { pluginTools, postWrite, views, readyRuntime, inventory, chats, conversations, runs, historyReady, pdf, memory, notes,
    assertSender, activity, browser, cleanup, computer, closeLogins } = await prepareWorkspace({ ports, integrations, library, commands, registry, values, selection });
  const { incoming, phone, phoneArtifacts, audio, messaging } = wireChannelRuns({ ports, integrations, values, conversations, db: chats.db,
    library, history: historyReady, selection, chat: () => ready, assertSender, registry, navigate });
  const { apiKeys, credentialRequests, pluginSetup } = bindWorkspaceCredentials({ ...integrations, registry, messaging, computer: computer.setupIssue });
  migrateScheduler({ db });
  const notifications = wireDesktopNotifications({ ...ports, db, messaging, assertSender, registry, t: integrations.t });
  const schedules = startSchedules({ db, chats, historyReady, tasks, skills, createDocument: views.editors.createDocument, protectedChat: runs.protectedChat,
    trash, packages, call: mcp.callPlugin, notifications, feedReader: ports.feedReader, deliveryTargets: messaging.deliveryTargets, background: ports.background?.(values), engines: inventory.available, runEngine: bindScheduledEngine({ chat: () => ready }),
    changed: () => publishChange({ channel: scheduleChangedChannel }) }, { registry, t: integrations.t, schedulePower: ports.schedulePower });
  const calendar = wireWorkspaceCommands({ ports, assertSender, commands, integrations, schedules, pluginTools, library });
  const { references, recording } = wireRecording({ ...ports, registry, commands, assertSender, library, notes, chats, trash });
  const stickyDesktop = wireStickyDesktop(registry, notes.stickies, integrations.locale);
  const ready: Promise<DesktopChat> = createDesktopChat({ registry, legacyInput, userData, appVersion, readyRuntime, conversations, eventLog: historyReady, mcp, packages, tasks, pdf, memory, notes, library, observeEvalEvent: ports.observeEvalEvent, evalBrowser: ports.evalBrowser,
    views: { ...views, openPage: (route: string) => commands.navigate({ page: route.slice(2) }), openOffice: (route: string) => commands.navigate({ page: route.slice(2) }) },
    activity, fastApi, skills, phoneArtifacts, browser, postWrite, featureGuidance: { prompt: filesGuidance, keywords: filesKeywords }, autoPlugins: bindAutoPlugins({ db, packages, values, publishChange }),
    credentialTools: { cards, secrets, request: credentialRequests.tool },
    pluginTools: { ...pluginTools, requestCredential: credentialRequests.tool.handler },
    extraTools: [buildLearnedSkillTool({ skills }), ...bindScheduleTools({ schedules })],
    messageTools: ({ externalWritesAllowed }) => bindMessageTools({ messaging, confirm, externalWritesAllowed }),
  });
  const chatFiles = wireChatFiles({ ...ports, library, conversations, references, assertSender });
  wireAppData({ db, ipcMain, assertSender, values, registry, views, publishChange, commands, tasks, library, trash, calendar, dialogs: { dialog: integrations.dialog, getWindow: ports.window } });
  const closeBackups = await wireWorkspaceManagement({ ...ports, dialog: integrations.dialog }, assertSender, registry, values, readyRuntime);
  const { tracker, drainTasks } = wireTasks({ ...ports, registry, assertSender, tasks, packages, mcp, ready, selection, inventory, library, notes, navigate, fastApi });
  const pluginsUpdated = () => { pluginsChanged(); views.refreshPageAccess(); publishChange({ channel: viewChannels.changed }); };
  const libraryIpc = registerWorkspaceSurfaces({ ...ports, dialog: integrations.dialog, db, registry, commands, assertSender, packages, mcp, secrets,
    cards, mcpRefs, pluginRefs, messaging, apiKeys, trash, tasks, tracker, memory, notes, library, schedules, pdf, pluginsChanged: pluginsUpdated, pluginSetup, fastApi, controlStore, scoped,
    keysChanged: bindKeyChange({ selection, fastApi, inventory, publishChange }) });
  const learning = wireSkillLearning({ ipcMain, assertSender, registry, skills, packages, conversations, runs,
    eventLog: historyReady, chat: () => ready, publishChange, pluginsChanged: pluginsUpdated });
  const chat = approval.bindChat({ credentialRequests, openApproval: (notice) => navigate(chatApprovalHref(notice)),
    ipcMain, ready, registry, conversations, runs, historyReady, trash, search: chats.search, listAgents: inventory.listAgents, selection, fastModelAvailable: fastApi.supports, files: chatFiles, references,
    ...sender,
  }, integrations);
  registerDashboard({ commands, db, chatDb: chats.db, tasks, notifications, calendar, actionItems: notes.actionItems, pendingChat: () => chat.pendingApprovalSummary() });
  const close = bindServiceShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications, messaging, incoming, phone, learning, browser, audio, stopTracker: tracker.stop, logger, closeBackups });
  const stopTrash = wireTrashMaintenance({ registry, ipcMain, assertSender, trash, values, changed: trashChanged, cleanup, logger, historyReady });
  return { chat, stickyDesktop, widgetFrame: views.widgetFrame, close: async () => { recording.close(); commands.close(); closeLogins(); await computer.close(); await integrations.modes.close(); await stopTrash(); await cleanup(); await close(); } };
}

function wireStickyDesktop(registry: DesktopRegistry, store: DesktopNotesWiring['stickies'], locale: () => string) {
  return { store, locale, unpin: registerStickyCommands({ registry, stickies: store }),
    edit: (input: unknown) => registry.invoke('stickies.update', input, userCall()) };
}

function bindServiceShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications, messaging, incoming, phone, learning, browser, audio, stopTracker, logger, closeBackups }: {
  ready: Promise<DesktopChat>; db: ReturnType<typeof openDesktopDatabase>['db']; chats: ReturnType<typeof createChatDatabase>;
  inventory: ReturnType<typeof startDesktopInventory>; mcp: ReturnType<typeof bindDesktopMcp>; runs: ReturnType<typeof createChatRunStore>;
  packages: ReturnType<typeof createPluginPackages>; libraryIpc: ReturnType<typeof registerDesktopLibrary>;
  drainTasks: () => Promise<void>; schedules: ReturnType<typeof createDesktopSchedules>;
  notifications: ReturnType<typeof createDesktopNotifications>; messaging: ReturnType<typeof startDesktopMessaging>; stopTracker: () => void; logger: ServicePorts['logger'];
  incoming: ReturnType<typeof bindIncomingChat>; phone: ReturnType<typeof bindPhoneChat>; browser: BrowserCompanion; learning: ReturnType<typeof bindSkillLearning>;
  audio: ReturnType<typeof wireAudio>; closeBackups: () => Promise<void>;
}) {
  return async () => {
    await closeBackups();
    stopTracker();
    messaging.stop();
    incoming.stop();
    phone.stop();
    audio.stop();
    const browserClosed = browser?.close();
    const schedulesClosed = schedules.close();
    const notificationsClosed = notifications.close();
    await ready.then((chat) => chat.close()).catch((error: unknown) => logger.error('[difm] Chat shutdown failed', redactError(error)));
    await Promise.all([inventory.drain(), mcp.close(), runs.drain(), packages.ready, phone.drain().then(libraryIpc.close), drainTasks(), schedulesClosed, notificationsClosed, browserClosed, messaging.drain(), incoming.drain(), learning.drain(), audio.drain()]);
    messaging.close();
    db.close();
    chats.db.close();
  };
}
