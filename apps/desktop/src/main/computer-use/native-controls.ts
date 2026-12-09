import type { Diagnostics } from '../composition/diagnostics/index.ts';
import { priorFailure } from '../composition/diagnostics/dispatcher.ts';
import path from 'node:path';
import { BrowserWindow, dialog, globalShortcut, ipcMain, powerMonitor, screen, type Display } from 'electron';
import { computerUseChannels } from '../../contracts/computer-use.ts';
import type { ComputerControls } from '../composition/bridges/extensions-adapters.ts';

const accelerator = 'CommandOrControl+Shift+Alt+Esc';
const title = 'AI is controlling your computer';

function bannerPage(hotkey: string) {
  const html = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${title}</title><style>
body{margin:0;background:#20121a;color:#fff;font:16px system-ui,sans-serif;box-sizing:border-box}
main{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:8px 10px 8px 16px;border:2px solid #ff8a9e;height:42px}
small{display:block;color:#f2c7d1;font-size:12px;margin-top:2px}
button{padding:9px 20px;font:700 17px system-ui,sans-serif;border:0;border-radius:6px;background:#ffb5c2;color:#290a11;cursor:pointer}
button:focus-visible{outline:2px solid #fff;outline-offset:2px}
</style><main><div><strong>${title}</strong><small>${hotkey}</small></div><button id="stop" type="button">Stop</button></main></html>`;
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

function createBanner(display: Display, hotkey: string, stop: () => void) {
  const width = Math.min(438, display.workArea.width);
  const x = display.workArea.x + Math.floor((display.workArea.width - width) / 2);
  const banner = new BrowserWindow({ x, y: display.workArea.y, width, height: 64, show: false, frame: false,
    resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true,
    backgroundColor: '#20121a', webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false,
      preload: path.resolve(import.meta.dirname, '../../preload/control-banner.cjs') } });
  banner.setAlwaysOnTop(true, 'screen-saver');
  if (process.platform === 'darwin') banner.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  banner.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  banner.webContents.on('will-navigate', (event) => event.preventDefault());
  banner.webContents.once('render-process-gone', stop);
  banner.once('unresponsive', stop);
  banner.once('hide', stop);
  banner.once('closed', stop);
  return { banner, ready: banner.loadURL(bannerPage(hotkey)) };
}

async function showBanners(hotkey: string, { stop, dispatch }: { stop: () => void; dispatch: Diagnostics['dispatch'] }) {
  if (!globalShortcut.register(accelerator, stop)) throw new Error('The global Stop shortcut is already in use.');
  let active = true;
  const banners: BrowserWindow[] = [];
  const requestStop = () => { if (active) stop(); };
  const onStop: Parameters<typeof ipcMain.on>[1] = (event) => {
    void dispatch('ipc.computer_use.stop_banner', () => {
      if (banners.some((banner) => !banner.isDestroyed() && event.sender === banner.webContents &&
          event.senderFrame === banner.webContents.mainFrame)) requestStop();
    }).catch((error: unknown) => {
      // There is no response channel. The dispatcher has recorded the failure before rejecting.
      if (!priorFailure(error)) throw error;
    });
  };
  const close = () => {
    if (!active) return;
    active = false;
    globalShortcut.unregister(accelerator);
    ipcMain.removeListener(computerUseChannels.stopBanner, onStop);
    powerMonitor.removeListener('lock-screen', requestStop);
    powerMonitor.removeListener('suspend', requestStop);
    screen.removeListener('display-added', requestStop);
    screen.removeListener('display-removed', requestStop);
    screen.removeListener('display-metrics-changed', requestStop);
    for (const banner of banners) if (!banner.isDestroyed()) banner.destroy();
  };
  try {
    ipcMain.on(computerUseChannels.stopBanner, onStop);
    powerMonitor.on('lock-screen', requestStop);
    powerMonitor.on('suspend', requestStop);
    screen.on('display-added', requestStop);
    screen.on('display-removed', requestStop);
    screen.on('display-metrics-changed', requestStop);
    const ready = screen.getAllDisplays().map((display) => {
      const { banner, ready } = createBanner(display, hotkey, requestStop);
      banners.push(banner);
      return ready;
    });
    await Promise.all(ready);
    if (!banners.length) throw new Error('No desktop display is available.');
    for (const banner of banners) banner.showInactive();
    if (banners.some((banner) => !banner.isVisible())) throw new Error('The Stop banner could not be shown.');
    return close;
  } catch (error) {
    close();
    throw error;
  }
}

export function nativeComputerControls(mainWindow: () => BrowserWindow | undefined, dispatch: Diagnostics['dispatch']): ComputerControls | undefined {
  if (process.platform !== 'darwin' && process.platform !== 'win32') return;
  const hotkey = process.platform === 'darwin' ? '⌘⇧⌥ Esc' : 'Ctrl+Shift+Alt+Esc';
  return {
    hotkey,
    show: async ({ stop }) => {
      const owner = mainWindow();
      if (!owner || owner.isDestroyed()) throw new Error('Open the main Do It For Me window to start control.');
      owner.once('closed', stop);
      try {
        const close = await showBanners(hotkey, { stop, dispatch });
        return () => { owner.removeListener('closed', stop); close(); };
      } catch (error) { owner.removeListener('closed', stop); throw error; }
    },
    approveClipboard: async (signal, ask) => {
      if (ask) return ask({
        signal, timeoutMs: 30_000,
        descriptor: { id: 'computer.readClipboard', metadata: { title: 'Share clipboard text?',
          summary: 'Share the current system clipboard text with the assistant?', actionVerb: 'Share once' } },
        details: [{ label: 'Review', value: 'The system clipboard may contain text copied from another app. Check its contents before sharing.', translateValue: true }],
      });
      const owner = mainWindow();
      if (!owner || owner.isDestroyed()) return false;
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
      if (deadline.aborted) return false;
      const { response } = await dialog.showMessageBox(owner, {
        type: 'question', title: 'Share clipboard text?', message: 'Share the current system clipboard text with the assistant?',
        detail: 'The system clipboard may contain text copied from another app. Check its contents before sharing.',
        buttons: ['Cancel', 'Share once'], defaultId: 0, cancelId: 0, signal: deadline,
      });
      return response === 1 && !deadline.aborted;
    },
  };
}
