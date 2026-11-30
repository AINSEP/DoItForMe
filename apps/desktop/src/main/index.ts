/**
 * @file Electron main entry: one window and app-owned IPC and chat lifecycle.
 *
 * This is only the composition root. Behavior lives in the modules it wires, which take their
 * Electron dependencies as arguments.
 */
import path from 'node:path';
import { app, BrowserWindow, ipcMain, type Event } from 'electron';
import { registerAppVersionIpc } from './app-version-ipc.ts';
import { registerChatIpc } from './chat-ipc.ts';
import { createDesktopChat, type DesktopChat } from './desktop-chat-main.ts';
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

function closeChatOnQuit({ ready }: { ready: Promise<DesktopChat> }): void {
  let closing = false;
  const drain = (event: Event) => {
    event.preventDefault();
    if (closing) return;
    closing = true;
    void ready.then((chat) => chat.close()).catch((error: unknown) => {
      console.error('[difm] Chat shutdown failed', error);
    }).finally(() => {
      app.removeListener('before-quit', drain);
      app.quit();
    });
  };
  app.on('before-quit', drain);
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
    const ready = createDesktopChat({ userData: app.getPath('userData'), appVersion: app.getVersion() });
    void ready.catch((error: unknown) => console.error('[difm] Chat initialization failed', error));
    registerChatIpc({ ipcMain, ready, ownContents: () => mainWindow?.webContents, isTrustedFrame });
    closeChatOnQuit({ ready });
    openMainWindow();
  });
}
