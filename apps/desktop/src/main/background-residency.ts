import { Menu, nativeImage, Tray, type App } from 'electron';
import type { BackgroundPreferences } from '../contracts/schedules.ts';
import type { AppValues } from './app-values.ts';
import { bindBackgroundLogin } from './background-login.ts';

const preference = 'schedules.keepRunning';

function trayIcon() {
  const pixels = Buffer.alloc(16 * 16 * 4);
  const monochrome = process.platform === 'darwin';
  const rows = [
    '............', '############', '#..........#', '#..........#', '#........#.#', '#.......#..#',
    '#......#...#', '#.#...#....#', '#..#.#.....#', '#...#......#', '#..........#', '############',
  ];
  const color = monochrome ? [0, 0, 0, 255] : [220, 141, 67, 255];
  rows.forEach((row, y) => [...row].forEach((pixel, x) => {
    if (pixel === '#') pixels.set(color, ((y + 2) * 16 + x + 2) * 4);
  }));
  const icon = nativeImage.createFromBitmap(pixels, { width: 16, height: 16 });
  icon.setTemplateImage(monochrome);
  return icon;
}

export function bindBackgroundResidency({ app, standardProfile, focus }: { app: App; standardProfile: boolean; focus: () => void }) {
  let tray: Tray | undefined;
  const login = bindBackgroundLogin({ app, standardProfile });
  const setTray = (enabled: boolean) => {
    if (!enabled) { tray?.destroy(); tray = undefined; return; }
    if (tray) return;
    const next = new Tray(trayIcon());
    try {
      next.setToolTip('Do It For Me');
      next.setContextMenu(Menu.buildFromTemplate([
        { label: 'Open Do It For Me', click: focus },
        { label: 'Quit Do It For Me', click: () => app.quit() },
      ]));
      next.on('click', focus);
      tray = next;
    } catch (error) { next.destroy(); throw error; }
  };

  return {
    isResident: () => Boolean(tray),
    startHidden: () => Boolean(tray && login?.startedAtLogin()),
    attach: (values: AppValues) => {
      try { setTray(values.read({ key: preference }) === true); }
      catch { console.error('[difm] Could not open the schedule tray.'); }
      const read = (): BackgroundPreferences => ({ keepRunning: Boolean(tray), startAtLogin: login?.read() ?? false, loginSupported: Boolean(login) });
      return { read, save: ({ keepRunning, startAtLogin }: Pick<BackgroundPreferences, 'keepRunning' | 'startAtLogin'>) => {
        if (!login && startAtLogin) throw new Error('Start at login is available for installed desktop builds using the default profile.');
        const previous = read();
        const loginChanged = startAtLogin !== previous.startAtLogin;
        setTray(keepRunning);
        try {
          if (loginChanged) login?.save(startAtLogin);
          values.set({ key: preference, value: keepRunning });
        } catch {
          if (loginChanged) login?.save(previous.startAtLogin);
          setTray(previous.keepRunning);
          throw new Error('Could not save the background settings.');
        }
      } };
    },
  };
}
