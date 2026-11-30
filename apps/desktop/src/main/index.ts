/**
 * @file Electron main entry: one window, one IPC handler, standard cross-platform lifecycle.
 *
 * This is only the composition root. Behavior lives in the modules it wires, which take their
 * Electron dependencies as arguments.
 */
import path from 'node:path';
import { app, BrowserWindow, ipcMain } from 'electron';
import { registerAppVersionIpc } from './app-version-ipc.ts';
import { isTrustedFrameUrl, resolveRendererTarget } from './renderer-target.ts';
import { createMainWindow } from './window.ts';

const distDir = path.resolve(import.meta.dirname, '..');
const target = resolveRendererTarget({
  isPackaged: app.isPackaged,
  devUrl: process.env['DIFM_RENDERER_URL'],
  indexFile: path.join(distDir, 'renderer', 'index.html'),
});
const isTrustedFrame = ({ frameUrl }: { frameUrl: string }): boolean => isTrustedFrameUrl({ target, frameUrl });

function openMainWindow(): void {
  createMainWindow({ BrowserWindow, preloadPath: path.join(distDir, 'preload', 'preload.cjs'), target, isTrustedFrame });
}

function focusExistingWindow(): void {
  const [window] = BrowserWindow.getAllWindows();
  if (!window) return openMainWindow();
  if (window.isMinimized()) window.restore();
  window.focus();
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
    openMainWindow();
  });
}
