/** @file Creates the single DIFM window with a locked-down renderer. */
import type { BrowserWindow as BrowserWindowInstance, BrowserWindowConstructorOptions } from 'electron';
import type { RendererTarget } from './renderer-target.ts';

/** Minimal logger port; `console` satisfies it. */
export interface WindowLogger {
  readonly error: (...args: unknown[]) => void;
}

export interface MainWindowPorts {
  readonly BrowserWindow: new (options: BrowserWindowConstructorOptions) => BrowserWindowInstance;
  readonly preloadPath: string;
  readonly target: RendererTarget;
  readonly isTrustedFrame: (args: { frameUrl: string }) => boolean;
}

/** Blocks navigation away from the shell and every popup; logs renderer failures. */
function guardContents({ window, isTrustedFrame, log }: {
  window: BrowserWindowInstance; isTrustedFrame: MainWindowPorts['isTrustedFrame']; log: WindowLogger;
}): void {
  const contents = window.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event) => {
    if (!isTrustedFrame({ frameUrl: event.url })) event.preventDefault();
  });
  contents.on('did-fail-load', (_event, code, description, url) => log.error(`[difm] load failed ${code} ${description} ${url}`));
  contents.on('render-process-gone', (_event, details) => log.error(`[difm] renderer gone: ${details.reason}`));
  contents.on('console-message', (event) => {
    if (event.level === 'error') log.error(`[difm renderer] ${event.message}`);
  });
}

/** Opens the window and loads the renderer target. */
export function createMainWindow(
  { BrowserWindow, preloadPath, target, isTrustedFrame }: MainWindowPorts,
  { log = console }: { log?: WindowLogger } = {},
): BrowserWindowInstance {
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 560,
    title: 'Do It For Me',
    show: false,
    webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  guardContents({ window, isTrustedFrame, log });
  window.once('ready-to-show', () => window.show());
  const load = target.kind === 'url' ? window.loadURL(target.url) : window.loadFile(target.file);
  load.catch((error: unknown) => log.error('[difm] failed to load renderer', error));
  return window;
}
