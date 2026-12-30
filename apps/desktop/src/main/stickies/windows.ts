import { BrowserWindow, screen, type IpcMain, type IpcMainInvokeEvent, type Rectangle } from 'electron';
import { pathToFileURL } from 'node:url';
import type { Stickies } from '@difm/notes-office';
import { stickyEdit, stickyWindowChannels, type StickyBounds, type StickyNote } from '@difm/contracts';
import type { RendererTarget } from '../renderer-target.ts';

const minWidth = 240;
const minHeight = 170;

function visibleBounds(saved: StickyBounds | undefined, count: number): Rectangle {
  const display = saved ? screen.getDisplayMatching(saved) : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const area = display.workArea;
  const width = Math.min(area.width, Math.max(minWidth, saved?.width ?? 310));
  const height = Math.min(area.height, Math.max(minHeight, saved?.height ?? 245));
  const cascade = (count % 6) * 24 + 16;
  const x = saved?.x ?? area.x + area.width - width - cascade;
  const y = saved?.y ?? area.y + cascade;
  return { x: Math.max(area.x, Math.min(x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(y, area.y + area.height - height)), width, height };
}

function sameBounds(a: StickyBounds | undefined, b: StickyBounds | undefined) {
  if (!a || !b) return a === b;
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

type Entry = { window: BrowserWindow; url: string; bounds?: StickyBounds; timer?: ReturnType<typeof setTimeout> };
type RegistryPorts = { store: Stickies; unpin: (input: { id: string }) => Promise<unknown> };
type WindowPorts = RegistryPorts & { target: RendererTarget; preload: string; locale: () => string; report: (error: unknown) => void };
type Entries = Map<string, Entry>;

function createEntry({ target, preload, locale, bounds, count }: Pick<WindowPorts, 'target' | 'preload' | 'locale'> & {
  bounds?: StickyBounds; count: number;
}): Entry {
  const url = new URL(target.kind === 'url' ? target.url : pathToFileURL(target.file));
  url.searchParams.set('sticky-window', '1');
  url.searchParams.set('locale', /^es(?:-|$)/iu.test(locale()) ? 'es' : 'en');
  url.hash = '';
  const window = new BrowserWindow({
    ...visibleBounds(bounds, count), minWidth, minHeight, title: 'Sticky',
    frame: false, alwaysOnTop: true, show: false, resizable: true, skipTaskbar: true, fullscreenable: false,
    webPreferences: { preload, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.on('will-redirect', (event) => event.preventDefault());
  return { window, url: url.href, bounds };
}

function saveBounds(store: Stickies, id: string, entry: Entry) {
  clearTimeout(entry.timer);
  if (entry.window.isDestroyed()) return;
  const bounds = entry.window.getBounds();
  if (sameBounds(bounds, entry.bounds)) return;
  store.saveBounds(id, bounds);
  entry.bounds = bounds;
}

function detach(entries: Entries, store: Stickies, id: string, entry: Entry, report: WindowPorts['report']) {
  try { saveBounds(store, id, entry); } catch (error) { report(error); }
  entries.delete(id);
  if (!entry.window.isDestroyed()) entry.window.destroy();
}

function openEntry(entries: Entries, { id, bounds }: StickyNote, ports: WindowPorts) {
  const entry = createEntry({ ...ports, bounds, count: entries.size });
  const { window } = entry;
  const { store, unpin, report } = ports;
  entries.set(id, entry);
  const save = () => { try { saveBounds(store, id, entry); } catch (error) { report(error); } };
  const remember = () => { clearTimeout(entry.timer); entry.timer = setTimeout(save, 120); };
  window.on('move', remember);
  window.on('resize', remember);
  window.on('close', (event) => { event.preventDefault(); save(); void unpin({ id }).catch(report); });
  window.once('ready-to-show', () => { window.showInactive(); save(); });
  const failed = (error: unknown) => {
    if (entries.get(id) !== entry) return;
    report(error);
    detach(entries, store, id, entry, report);
    void unpin({ id }).catch(report);
  };
  window.webContents.once('render-process-gone', (_event, details) => failed(new Error(details.reason)));
  void window.loadURL(entry.url).catch(failed);
}

function reconcile(entries: Entries, ports: WindowPorts) {
  const pinned = new Map(ports.store.pinned().map((note) => [note.id, note]));
  for (const [id, entry] of entries) {
    const note = pinned.get(id);
    if (!note) { detach(entries, ports.store, id, entry, ports.report); continue; }
    if (note.bounds && !sameBounds(note.bounds, entry.bounds)) {
      entry.bounds = note.bounds;
      entry.window.setBounds(visibleBounds(note.bounds, 0));
    }
    if (!entry.window.webContents.isLoadingMainFrame()) entry.window.webContents.send(stickyWindowChannels.changed);
    pinned.delete(id);
  }
  for (const note of pinned.values()) openEntry(entries, note, ports);
}

function senderEntry(event: IpcMainInvokeEvent, entries: Entries) {
  const frame = event.senderFrame;
  for (const [id, entry] of entries) {
    const { window, url } = entry;
    if (!window.isDestroyed() && event.sender === window.webContents && frame && !frame.detached &&
        frame === window.webContents.mainFrame && frame.url === url) return { id, entry };
  }
  throw new Error('Unknown sticky window.');
}

export function attachStickyWindows(ports: WindowPorts & {
  ipcMain: Pick<IpcMain, 'handle' | 'removeHandler'>;
  edit: (input: unknown) => Promise<unknown>;
}) {
  const { ipcMain } = ports;
  const entries: Entries = new Map();
  let closed = false;
  let refreshQueued = false;
  ipcMain.handle(stickyWindowChannels.read, (event) => ports.store.get(senderEntry(event, entries).id));
  ipcMain.handle(stickyWindowChannels.edit, (event, raw: unknown) => ports.edit({ id: senderEntry(event, entries).id, ...stickyEdit.parse(raw) }));
  ipcMain.handle(stickyWindowChannels.close, (event) => {
    const { id, entry } = senderEntry(event, entries);
    saveBounds(ports.store, id, entry);
    return ports.unpin({ id });
  });

  const refresh = () => {
    if (closed || refreshQueued) return;
    refreshQueued = true;
    queueMicrotask(() => {
      refreshQueued = false;
      if (!closed) try { reconcile(entries, ports); } catch (error) { ports.report(error); }
    });
  };
  refresh();
  return { refresh, close: () => {
    closed = true;
    for (const [id, entry] of entries) detach(entries, ports.store, id, entry, ports.report);
    for (const channel of [stickyWindowChannels.read, stickyWindowChannels.edit, stickyWindowChannels.close]) ipcMain.removeHandler(channel);
  } };
}
