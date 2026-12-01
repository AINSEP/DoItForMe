/**
 * @file Electron main entry: one window and app-owned IPC and chat lifecycle.
 *
 * This is only the composition root. Behavior lives in the modules it wires, which take their
 * Electron dependencies as arguments.
 */
import path from 'node:path';
import { app, BrowserWindow, ipcMain, type Event, type IpcMainInvokeEvent } from 'electron';
import { CHAT_CHANNELS, type DesktopAgentSummary } from '../contracts/bridge.ts';
import { registerAppVersionIpc } from './app-version-ipc.ts';
import { openAppDatabase } from './app-database.ts';
import { createExternalMcp } from './external-mcp.ts';
import { bindMcpConnection } from './external-mcp-connection.ts';
import { registerExternalMcpIpc } from './external-mcp-ipc.ts';
import { createExternalMcpStore } from './external-mcp-store.ts';
import { assertChatSender, registerChatIpc } from './chat-ipc.ts';
import { createConversations, createDesktopChat, type DesktopChat } from './desktop-chat-main.ts';
import { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';
import { createAgentSelectionStore } from './desktop-agent-selection.ts';
import { startDesktopInventory } from './desktop-inventory-cache.ts';
import { isTrustedFrameUrl, resolveRendererTarget } from './renderer-target.ts';
import { createMainWindow } from './window.ts';

const distDir = path.resolve(import.meta.dirname, '..');
const target = resolveRendererTarget({
  isPackaged: app.isPackaged,
  devUrl: process.env['DIFM_RENDERER_URL'],
  indexFile: path.join(distDir, 'renderer', 'index.html'),
});
const isTrustedFrame = ({ frameUrl }: { frameUrl: string }): boolean => isTrustedFrameUrl({ target, frameUrl });
let mainWindow: BrowserWindow | undefined;

function openMainWindow(): void {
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
    void drainServices().then(() => ready).then((chat) => chat.close()).catch((error: unknown) => {
      console.error('[difm] Chat shutdown failed', error);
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

function startDesktopServices(): void {
  const userData = app.getPath('userData');
  const readyRuntime = createDesktopAgentRuntime({ baseEnv: process.env });
  const inventory = startDesktopInventory({
    userData, scan: async (input) => (await readyRuntime).scanAgents(input), publish: (agents) => publishInventory({ agents }),
  });
  const conversations = createConversations({ userData });
  const appVersion = app.getVersion();
  const db = openAppDatabase({ userData });
  const mcp = createExternalMcp({ store: createExternalMcpStore({ db }), connect: bindMcpConnection({ appVersion }) });
  const ready = createDesktopChat({ userData, appVersion, readyRuntime, conversations, mcp });
  const sender = { ownContents: () => mainWindow?.webContents, isTrustedFrame };
  const assertSender = ({ event }: { event: IpcMainInvokeEvent }) => assertChatSender({ event, ports: sender });
  registerExternalMcpIpc({ ipcMain, mcp, assertSender });
  void ready.catch((error: unknown) => console.error('[difm] Chat initialization failed', error));
  registerChatIpc({
    ipcMain, ready, conversations, listAgents: inventory.listAgents, selection: createAgentSelectionStore({ userData }),
    ...sender,
  });
  closeChatOnQuit({ ready, drainServices: async () => {
    await Promise.all([inventory.drain(), mcp.close()]);
    db.close();
  } });
}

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
