import { pathToFileURL } from 'node:url';
import { installAppWindowNavigationPolicy, installGuestWindowOpenPolicy, installRendererNavigationPolicy } from '@jini-ai/desktop-host/electron/navigation-policy';
import { externalLink, openExternalSafe } from '../contracts/external-link.ts';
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
  readonly openExternal: (url: string) => Promise<void>;
  readonly icon?: string;
}

/** Keeps navigation inside the shell and hands browser URLs to the OS. */
function guardContents({ window, target, openExternal, log }: Pick<MainWindowPorts, 'target' | 'openExternal'> & {
  window: BrowserWindowInstance; log: WindowLogger;
}): void {
  const contents = window.webContents;
  const handOff = ({ url: raw }: { url: string }) => {
    const url = externalLink(raw);
    if (!url) return;
    console.info('[difm] Opening browser link', url.origin);
    void openExternalSafe(raw, openExternal).catch(() => log.error('[difm] Could not open browser link', url.origin));
  };
  if (target.kind === 'url') installAppWindowNavigationPolicy({ contents, appOrigin: target.url, openExternal: handOff });
  else installRendererNavigationPolicy({ contents, rendererFileUrl: pathToFileURL(target.file).href, openExternal: handOff });
  installGuestWindowOpenPolicy({ contents, isSupervisedGuestUrl: () => false, openExternal: handOff });
  contents.on('did-fail-load', (_event, code, description, url) => log.error(`[difm] load failed ${code} ${description} ${url}`));
  contents.on('render-process-gone', (_event, details) => log.error(`[difm] renderer gone: ${details.reason}`));
  contents.on('console-message', (event) => {
    if (event.level === 'error') log.error(`[difm renderer] ${event.message}`);
  });
}

/** Opens the window and loads the renderer target. */
export function createMainWindow(
  { BrowserWindow, preloadPath, target, openExternal, icon }: MainWindowPorts,
  { log = console }: { log?: WindowLogger } = {},
): BrowserWindowInstance {
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 560,
    title: 'Do It For Me',
    ...(icon ? { icon } : {}),
    show: false,
    webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  guardContents({ window, target, openExternal, log });
  window.once('ready-to-show', () => window.show());
  const load = target.kind === 'url' ? window.loadURL(target.url) : window.loadFile(target.file);
  load.catch((error: unknown) => log.error('[difm] failed to load renderer', error));
  return window;
}
