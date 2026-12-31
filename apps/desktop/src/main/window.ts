import { pathToFileURL } from 'node:url';
import { installAppWindowNavigationPolicy, installGuestWindowOpenPolicy, installRendererNavigationPolicy } from '@jini-ai/desktop-host/electron/navigation-policy';
import { externalLink, openExternalSafe } from '../contracts/external-link.ts';
/** @file Creates the single DIFM window with a locked-down renderer. */
import type { BrowserWindow as BrowserWindowInstance, BrowserWindowConstructorOptions, Event, IpcMain, IpcMainEvent } from 'electron';
import { UNLOAD_SETTLED_CHANNEL } from '../contracts/bridge.ts';
import type { Diagnostics } from './composition/diagnostics/index.ts';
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
  readonly record?: Diagnostics['record'];
}

type WindowDrainPort = Pick<BrowserWindowInstance, 'close' | 'isDestroyed'> & {
  on: (name: 'close', listener: (event: Event) => void) => unknown;
  removeListener: (name: 'close', listener: (event: Event) => void) => unknown;
};

/** Keep the renderer alive until the capture owner finishes saving a recording. */
export function bindWindowDrain(window: WindowDrainPort,
  prepareClose: () => Promise<unknown> | undefined, record?: Diagnostics['record']) {
  let waiting = false;
  const onClose = (event: Event) => {
    const drain = waiting ? undefined : prepareClose();
    if (waiting || drain) event.preventDefault();
    if (!drain) return;
    waiting = true;
    void drain.then(() => {
      window.removeListener('close', onClose);
      if (!window.isDestroyed()) window.close();
    }).catch((error: unknown) => {
      waiting = false;
      record?.({ operation: 'desktop.window_close', error });
    });
  };
  window.on('close', onClose);
}

type HeldWindowPort = Pick<BrowserWindowInstance, 'close' | 'on' | 'once'> & {
  webContents: Pick<BrowserWindowInstance['webContents'], 'reload'>;
};

export interface HeldUnload {
  /** Told when the page kept its window because something was not saved. */
  readonly onRefused: (listener: () => void) => () => void;
}

/**
 * The renderer holds a close and a reload alike while it saves. Only main knows which one it was asked for, so
 * it finishes that one. Bind after `bindWindowDrain`, whose held close has not reached the page.
 */
export function bindHeldUnload(window: HeldWindowPort, ipcMain: Pick<IpcMain, 'on' | 'removeListener'>): HeldUnload {
  let closing = false;
  const refusals = new Set<() => void>();
  const settled = (event: IpcMainEvent, input: { saved?: unknown }) => {
    if (event.sender !== window.webContents as unknown) return;
    const close = closing;
    closing = false;
    if (input?.saved !== true) for (const refuse of refusals) refuse();
    else if (close) window.close();
    else window.webContents.reload();
  };
  window.on('close', (event) => { closing ||= !event.defaultPrevented; });
  ipcMain.on(UNLOAD_SETTLED_CHANNEL, settled);
  window.once('closed', () => { ipcMain.removeListener(UNLOAD_SETTLED_CHANNEL, settled); });
  return { onRefused: (listener) => {
    refusals.add(listener);
    return () => { refusals.delete(listener); };
  } };
}

type ClosingWindow = Pick<BrowserWindowInstance, 'close' | 'isDestroyed' | 'once'>;
export type CloseOutcome = 'closed' | 'refused' | 'timeout';

/**
 * The renderer saves what is being typed before its window closes, so quitting closes the window while the
 * services that save it still run. A save that never answers is given up on after `waitMs`.
 */
export function closeBeforeQuit(window: ClosingWindow | undefined,
  { waitMs = 12_000, unload }: { waitMs?: number; unload?: HeldUnload | undefined } = {}): Promise<CloseOutcome> {
  if (!window || window.isDestroyed()) return Promise.resolve('closed');
  return new Promise((resolve) => {
    let unsubscribe: (() => void) | undefined;
    const finish = (outcome: CloseOutcome) => { clearTimeout(timer); unsubscribe?.(); resolve(outcome); };
    const timer = setTimeout(() => finish('timeout'), waitMs);
    unsubscribe = unload?.onRefused(() => finish('refused'));
    window.once('closed', () => finish('closed'));
    window.close();
  });
}

/** The `before-quit` listener: `stop` runs once the window has closed, or has twice not answered. */
export function holdQuit({ window, unload, stop, waitMs }: {
  window: () => ClosingWindow | undefined; unload: () => HeldUnload | undefined; stop: (afterDrain?: () => boolean) => unknown; waitMs?: number;
}) {
  let closing = false;
  let timedOut = false;
  return (event?: Pick<Event, 'preventDefault'>, afterDrain?: () => boolean) => {
    event?.preventDefault();
    if (closing) return;
    closing = true;
    void closeBeforeQuit(window(), { unload: unload(), ...(waitMs === undefined ? {} : { waitMs }) }).then((outcome) => {
      if (outcome === 'closed' || (outcome === 'timeout' && timedOut)) return stop(afterDrain);
      // A refused save stays on screen; the page itself lets the next quit through. Only silence is counted.
      timedOut = outcome === 'timeout';
      closing = false;
    });
  };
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
}

/** Opens the window and loads the renderer target. */
export function createMainWindow(
  { BrowserWindow, preloadPath, target, openExternal, icon, record }: MainWindowPorts,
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
  void load.catch((error: unknown) => record?.({ operation: 'desktop.renderer.load', error }));
  return window;
}
