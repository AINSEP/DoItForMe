/**
 * @file Electron main entry: one window and app-owned IPC and chat lifecycle.
 *
 * This is only the composition root. Behavior lives in the modules it wires, which take their
 * Electron dependencies as arguments.
 */
import { randomUUID } from 'node:crypto';
import { createNodePdf, readPdfViewerAsset } from '@difm/pdf/node';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Notification, protocol, shell, utilityProcess, type Event, type IpcMainInvokeEvent } from 'electron';
import { notificationsChangedChannel } from '../contracts/notifications.ts';
import { startDesktopMessaging } from './messaging-wiring.ts';
import { createDesktopNotifications, registerNotificationIpc } from './notifications-wiring.ts';
import { CHAT_CHANNELS, type DesktopAgentSummary } from '../contracts/bridge.ts';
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
import { bindWordReader } from './notes/adapters/word.ts';
import { createChatDatabase } from './chat-database.ts';
import { createChatRunStore } from './chat-runs.ts';
import { bindDesktopMcp } from './desktop-mcp-wiring.ts';
import { omitDesktopVaultKey } from './desktop-vault-wiring.ts';
import { registerExternalMcpIpc } from './external-mcp-ipc.ts';
import { createDesktopSecrets, masterKeyEnv } from './secrets.ts';
import { registerSecretsIpc } from './secrets-ipc.ts';
import { createSecretCards } from './secret-cards.ts';
import { bindPluginSecretRefs } from './secret-refs.ts';
import { bindMcpCredentials, createExternalMcpStore } from './external-mcp-store.ts';
import { assertChatSender, registerChatIpc } from './chat-ipc.ts';
import { createDesktopChat, type DesktopChat } from './desktop-chat-main.ts';
import { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';
import { createAgentSelectionStore } from './desktop-agent-selection.ts';
import { startDesktopInventory } from './desktop-inventory-cache.ts';
import { isTrustedFrameUrl, resolveRendererTarget } from './renderer-target.ts';
import { createMainWindow } from './window.ts';
import { LIBRARY_CHANNELS } from '../contracts/library.ts';
import { startDesktopLibrary, registerDesktopLibrary } from './library-wiring.ts';
import { registerLibraryScheme } from './library/video-protocol.ts';
import { registerSheetsIpc } from './sheets/ipc.ts';
import { registerPdfIpc } from './pdf/ipc.ts';
import { bindPdfDialogs } from './pdf/dialogs.ts';
import { scheduleChangedChannel } from '../contracts/schedules.ts';
import { createDesktopSchedules, registerScheduleIpc } from './scheduler-wiring.ts';
import { bindScheduleTools } from './scheduler/tools.ts';

const distDir = path.resolve(import.meta.dirname, '..');
const target = resolveRendererTarget({
  isPackaged: app.isPackaged,
  devUrl: process.env['DIFM_RENDERER_URL'],
  indexFile: path.join(distDir, 'renderer', 'index.html'),
});
const isTrustedFrame = ({ frameUrl }: { frameUrl: string }): boolean => isTrustedFrameUrl({ target, frameUrl });
let mainWindow: BrowserWindow | undefined;
let desktopServicesReady = false;

function openMainWindow(): void {
  if (mainWindow) return;
  mainWindow = createMainWindow({ BrowserWindow, preloadPath: path.join(distDir, 'preload', 'preload.cjs'), target, isTrustedFrame });
  mainWindow.once('closed', () => { mainWindow = undefined; });
}

function focusExistingWindow(): void {
  const [window] = BrowserWindow.getAllWindows();
  if (!window) {
    if (desktopServicesReady) openMainWindow();
    return;
  }
  if (window.isMinimized()) window.restore();
  window.focus();
}

function closeChatOnQuit({ ready, drainServices }: { ready: Promise<DesktopChat>; drainServices: () => Promise<void> }): void {
  let closing = false;
  const drain = (event: Event) => {
    event.preventDefault();
    if (closing) return;
    closing = true;
    void ready.then((chat) => chat.close()).catch((error: unknown) => {
      console.error('[difm] Chat shutdown failed', error);
    }).then(drainServices).catch((error: unknown) => {
      console.error('[difm] Desktop shutdown failed', error);
    }).finally(() => {
      app.removeListener('before-quit', drain);
      app.quit();
    });
  };
  app.on('before-quit', drain);
}

function publishInventory({ agents }: { agents: DesktopAgentSummary[] }): void {
  const contents = mainWindow?.webContents;
  if (!contents || contents.isDestroyed()) return;
  const frame = contents.mainFrame;
  if (frame && !frame.detached && isTrustedFrame({ frameUrl: frame.url })) contents.send(CHAT_CHANNELS.inventoryChanged, agents);
}

function publishChange({ channel }: { channel: string }): void {
  const contents = mainWindow?.webContents;
  if (!contents || contents.isDestroyed()) return;
  const frame = contents.mainFrame;
  if (frame && !frame.detached && isTrustedFrame({ frameUrl: frame.url })) contents.send(channel);
}

function publishLibraryChange() {
  publishChange({ channel: LIBRARY_CHANNELS.changed });
  publishChange({ channel: PDF_CHANNELS.changed });
}

function startTaskPlugins({ db, userData }: { db: ReturnType<typeof openDesktopDatabase>['db']; userData: string }) {
  const registry = createPluginRegistry({ db });
  const tasks = createTaskService({ db, pluginState: (input) => input.id === desktopTaskPluginId ? desktopTaskState : registry.get(input), changed: () => publishChange({ channel: TASK_CHANNELS.changed }) });
  tasks.types.register({ pluginId: desktopTaskPluginId, definitions: [todoDefinition] });
  const packages = createPluginPackages({ userData, registry, layers: createPluginLayers({ db }),
    bundledDir: path.join(app.isPackaged ? process.resourcesPath : distDir, 'agent-plugins'),
    taskData: bindPluginTaskData({ db, tasks, registry }),
  });
  return { tasks, packages };
}

function createDesktopIntegrations({ userData, appVersion, env }: { userData: string; appVersion: string; env: NodeJS.ProcessEnv }) {
  const { db, file } = openDesktopDatabase({ userData, name: 'app.db' });
  const { tasks, packages } = startTaskPlugins({ db, userData });
  const secrets = createDesktopSecrets({ db, file, userData, env });
  const mcpStore = createExternalMcpStore({ db });
  const mcpRefs = bindMcpCredentials({ db });
  const pluginRefs = bindPluginSecretRefs({ db });
  const cards = createSecretCards();
  const mcp = bindDesktopMcp({ db, userData, appVersion, packages, dialog, window: () => mainWindow, shell, env, fetch,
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

function wireDesktopNotifications({ db, tasks, userData, assertSender }: {
  db: ReturnType<typeof openDesktopDatabase>['db']; tasks: ReturnType<typeof createTaskService>; userData: string;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const messaging = startDesktopMessaging({ db, userData, tasks, ipcMain, assertSender });
  const notifications = createDesktopNotifications({ db, extra: messaging.notifications, focus: focusExistingWindow, changed: () => publishChange({ channel: notificationsChangedChannel }),
    native: { Notification, platform: process.platform, setWindowsAppId: ({ id }) => app.setAppUserModelId(id) } });
  registerNotificationIpc({ ipcMain, notifications, assertSender });
  return { messaging, notifications };
}

function registerChatLink({ assertSender }: { assertSender: (input: { event: IpcMainInvokeEvent }) => void }) {
  ipcMain.handle('difm:chat:open-public-link', async (event, input: { url?: unknown } | null) => {
    assertSender({ event });
    if (typeof input?.url !== 'string' || !URL.canParse(input.url) || input.url.length > 2048) throw new Error('Invalid link.');
    const url = new URL(input.url);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid link.');
    await shell.openExternal(url.href);
  });
}

function wireChatFiles({ assertSender, ...ports }: Parameters<typeof createChatFiles>[0] & {
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  registerChatLink({ assertSender });
  const files = createChatFiles(ports);
  files.register({ ipcMain, assertSender });
  return files;
}

async function startDesktopServices(): Promise<void> {
  const userData = app.getPath('userData');
  const appVersion = app.getVersion();
  const env = { ...process.env };
  delete process.env[masterKeyEnv];
  const { db, file, tasks, packages, mcp, secrets, cards, mcpRefs, pluginRefs } = createDesktopIntegrations({ userData, appVersion, env });
  const library = await startDesktopLibrary({ db, file, userData, changed: publishLibraryChange, readWord: bindWordReader({ process: utilityProcess }) });
  const values = createAppValues({ db });
  const readyRuntime = createDesktopAgentRuntime({ baseEnv: omitDesktopVaultKey({ env: process.env }) });
  const inventory = startDesktopInventory({
    userData, values, scan: async (input) => (await readyRuntime).scanAgents(input), publish: (agents) => publishInventory({ agents }),
  });
  const { chats, conversations, runs, historyReady } = openChatHistory({ userData });
  const pdf = { api: createNodePdf(), library: library.pdf };
  const memory = wireDesktopMemory({ db, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: MEMORY_CHANNELS.changed }) });
  const notes = wireDesktopNotes({ db, file, pdf, packages, tasks, dialog, word: utilityProcess, window: () => mainWindow, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: NOTES_CHANNELS.changed }) });
  const schedules = createDesktopSchedules({ db, chats, historyReady, tasks, protectedChat: runs.protectedChat, changed: () => publishChange({ channel: scheduleChangedChannel }) });
  const ready = createDesktopChat({ userData, appVersion, readyRuntime, conversations, eventLog: historyReady, mcp, packages, tasks, pdf, memory, notes, library,
    credentialTools: { cards, secrets, pluginRefs }, extraTools: bindScheduleTools({ schedules }),
  });
  const sender = { ownContents: () => mainWindow?.webContents, isTrustedFrame };
  const assertSender = ({ event }: { event: IpcMainInvokeEvent }) => assertChatSender({ event, ports: sender });
  const { messaging, notifications } = wireDesktopNotifications({ db, tasks, userData, assertSender });
  registerExternalMcpIpc({ ipcMain, mcp, assertSender });
  registerSecretsIpc({ ipcMain, assertSender, secrets, cards, mcpRefs, pluginRefs, mcp });
  registerAppDataIpc({ db, ipcMain, assertSender, values });
  const selection = createAgentSelectionStore({ userData, values });
  const drainTasks = registerTaskRunnerIpc({ ipcMain, tasks, packages, ready, selected: selection.read, assertSender });
  registerTaskIpc({ ipcMain, tasks, assertSender });
  const chatFiles = wireChatFiles({ ...library, conversations, userData, assertSender });
  memory.registerIpc({ ipcMain, assertSender });
  notes.registerIpc({ ipcMain, assertSender });
  const libraryIpc = registerDesktopLibrary({ ...library, ipcMain, assertSender, tasks, dialog, protocol, getWindow: () => mainWindow, env: process.env, platform: process.platform });
  registerSheetsIpc({ ipcMain, assertSender, sheets: library.sheets });
  registerScheduleIpc({ ipcMain, schedules, assertSender });
  registerPdfIpc({ ipcMain, assertSender, ...pdf, loadAsset: readPdfViewerAsset, ...bindPdfDialogs({ dialog, window: () => mainWindow }) });
  registerPluginIpc({ ipcMain, packages, mcp, assertSender, changed: () => publishChange({ channel: TASK_CHANNELS.changed }) });
  void ready.catch((error: unknown) => console.error('[difm] Chat initialization failed', error));
  registerChatIpc({
    ipcMain, ready, conversations, runs, historyReady, listAgents: inventory.listAgents, selection, files: chatFiles,
    ...sender,
  });
  app.once('before-quit', () => { messaging.stop(); void schedules.close(); void notifications.close(); });
  closeChatOnQuit({ ready, drainServices: async () => {
    await Promise.all([inventory.drain(), mcp.close(), runs.drain(), packages.ready, libraryIpc.close(), drainTasks(), schedules.close(), notifications.close(), messaging.drain()]);
    messaging.close();
    db.close();
    chats.db.close();
  } });
}

function configureDesktopProfile(): void {
  const userDataOverride = (!app.isPackaged && process.env['DIFM_USER_DATA_DIR']) || app.commandLine.getSwitchValue('user-data-dir');
  if (path.isAbsolute(userDataOverride)) {
    app.setPath('userData', userDataOverride);
    app.setPath('sessionData', userDataOverride);
    return;
  }
  const appData = app.getPath('appData');
  const legacy = path.join(appData, 'DoItForMe');
  const current = app.getPath('userData');
  if (current === path.join(appData, app.getName()) && !existsSync(current) && existsSync(legacy)) app.setPath('userData', legacy);
}

registerLibraryScheme({ protocol });
configureDesktopProfile();
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', focusExistingWindow);
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  app.on('activate', () => {
    if (desktopServicesReady && BrowserWindow.getAllWindows().length === 0) openMainWindow();
  });
  void app.whenReady().then(async () => {
    registerAppVersionIpc({ ipcMain, app, isTrustedFrame });
    await startDesktopServices();
    desktopServicesReady = true;
    openMainWindow();
  }).catch((error: unknown) => {
    console.error('[difm] Could not start desktop services', error);
    app.quit();
  });
}
