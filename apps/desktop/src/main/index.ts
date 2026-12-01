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
import { app, BrowserWindow, dialog, ipcMain, Notification, type Event, type IpcMainInvokeEvent } from 'electron';
import { notificationsChangedChannel } from '../contracts/notifications.ts';
import { startDesktopMessaging } from './messaging-wiring.ts';
import { createDesktopNotifications, registerNotificationIpc } from './notifications-wiring.ts';
import { CHAT_CHANNELS, type DesktopAgentSummary } from '../contracts/bridge.ts';
import { PDF_CHANNELS } from '../contracts/pdf.ts';
import { TASK_CHANNELS } from '../contracts/tasks.ts';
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
import { createChatDatabase } from './chat-database.ts';
import { createChatRunStore } from './chat-runs.ts';
import { createExternalMcp } from './external-mcp.ts';
import { bindMcpConnection } from './external-mcp-connection.ts';
import { registerExternalMcpIpc } from './external-mcp-ipc.ts';
import { createExternalMcpStore } from './external-mcp-store.ts';
import { assertChatSender, registerChatIpc } from './chat-ipc.ts';
import { createDesktopChat, type DesktopChat } from './desktop-chat-main.ts';
import { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';
import { createAgentSelectionStore } from './desktop-agent-selection.ts';
import { startDesktopInventory } from './desktop-inventory-cache.ts';
import { isTrustedFrameUrl, resolveRendererTarget } from './renderer-target.ts';
import { createMainWindow } from './window.ts';
import { createPdfLibrary } from './pdf/library.ts';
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

function openMainWindow(): void {
  if (mainWindow) return;
  mainWindow = createMainWindow({ BrowserWindow, preloadPath: path.join(distDir, 'preload', 'preload.cjs'), target, isTrustedFrame });
  mainWindow.once('closed', () => { mainWindow = undefined; });
}

function focusExistingWindow(): void {
  const [window] = BrowserWindow.getAllWindows();
  if (!window) return openMainWindow();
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

function startTaskPlugins({ db, userData }: { db: ReturnType<typeof openDesktopDatabase>['db']; userData: string }) {
  const registry = createPluginRegistry({ db });
  const tasks = createTaskService({ db, pluginState: registry.get, changed: () => publishChange({ channel: TASK_CHANNELS.changed }) });
  const packages = createPluginPackages({ userData, registry, layers: createPluginLayers({ db }),
    bundledDir: path.join(app.isPackaged ? process.resourcesPath : distDir, 'agent-plugins'),
    taskData: bindPluginTaskData({ db, tasks, registry }),
  });
  return { tasks, packages };
}

function startDesktopServices(): void {
  const userData = app.getPath('userData');
  const { db } = openDesktopDatabase({ userData, name: 'app.db' });
  const values = createAppValues({ db });
  const readyRuntime = createDesktopAgentRuntime({ baseEnv: process.env });
  const inventory = startDesktopInventory({
    userData, values, scan: async (input) => (await readyRuntime).scanAgents(input), publish: (agents) => publishInventory({ agents }),
  });
  const chats = createChatDatabase({ userData });
  const { conversations } = chats;
  const runs = createChatRunStore({ db: chats.db, saveMessage: conversations.saveMessage, setSessionId: chats.sessions.setSessionId });
  const historyReady = chats.eventLog.then(async (eventLog) => {
    if (chats.migrationError) throw chats.migrationError;
    await runs.recover({ eventLog });
    return eventLog;
  });
  const { tasks, packages } = startTaskPlugins({ db, userData });
  const appVersion = app.getVersion();
  const mcp = createExternalMcp({ store: createExternalMcpStore({ db }), connect: bindMcpConnection({ appVersion }), pluginEnabled: packages.enabled });
  const pdf = { api: createNodePdf(), library: createPdfLibrary({ db, newId: randomUUID, changed: () => publishChange({ channel: PDF_CHANNELS.changed }) }) };
  const schedules = createDesktopSchedules({ db, chats, historyReady, tasks, protectedChat: runs.protectedChat, changed: () => publishChange({ channel: scheduleChangedChannel }) });
  const ready = createDesktopChat({ userData, appVersion, readyRuntime, conversations, eventLog: historyReady, mcp, packages, tasks, pdf, extraTools: bindScheduleTools({ schedules }) });
  const sender = { ownContents: () => mainWindow?.webContents, isTrustedFrame };
  const assertSender = ({ event }: { event: IpcMainInvokeEvent }) => assertChatSender({ event, ports: sender });
  const messaging = startDesktopMessaging({ db, userData, tasks, ipcMain, assertSender });
  const notifications = createDesktopNotifications({ db, extra: messaging.notifications, focus: focusExistingWindow, changed: () => publishChange({ channel: notificationsChangedChannel }),
    native: { Notification, platform: process.platform, setWindowsAppId: ({ id }) => app.setAppUserModelId(id) } });
  registerNotificationIpc({ ipcMain, notifications, assertSender });
  registerExternalMcpIpc({ ipcMain, mcp, assertSender });
  registerAppDataIpc({ db, ipcMain, assertSender, values });
  const selection = createAgentSelectionStore({ userData, values });
  const drainTasks = registerTaskRunnerIpc({ ipcMain, tasks, packages, ready, selected: selection.read, assertSender });
  registerTaskIpc({ ipcMain, tasks, assertSender });
  registerScheduleIpc({ ipcMain, schedules, assertSender });
  registerPdfIpc({ ipcMain, assertSender, ...pdf, loadAsset: readPdfViewerAsset, ...bindPdfDialogs({ dialog, window: () => mainWindow }) });
  registerPluginIpc({ ipcMain, packages, mcp, assertSender, changed: () => publishChange({ channel: TASK_CHANNELS.changed }) });
  void ready.catch((error: unknown) => console.error('[difm] Chat initialization failed', error));
  registerChatIpc({
    ipcMain, ready, conversations, runs, historyReady, listAgents: inventory.listAgents, selection,
    ...sender,
  });
  app.once('before-quit', () => { messaging.stop(); void schedules.close(); void notifications.close(); });
  closeChatOnQuit({ ready, drainServices: async () => {
    await Promise.all([inventory.drain(), mcp.close(), runs.drain(), drainTasks(), schedules.close(), notifications.close(), messaging.drain()]);
    messaging.close();
    db.close();
    chats.db.close();
  } });
}

function useExistingDesktopProfile(): void {
  const appData = app.getPath('appData');
  const legacy = path.join(appData, 'DoItForMe');
  const current = app.getPath('userData');
  if (current === path.join(appData, app.getName()) && !existsSync(current) && existsSync(legacy)) app.setPath('userData', legacy);
}

useExistingDesktopProfile();
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', focusExistingWindow);
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openMainWindow();
  });
  void app.whenReady().then(() => {
    registerAppVersionIpc({ ipcMain, app, isTrustedFrame });
    startDesktopServices();
    openMainWindow();
  });
}
