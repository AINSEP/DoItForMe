import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { App } from 'electron';

const loginFlag = '--difm-login';

function desktopEntryArgument(value: string) {
  const quoted = value.replaceAll('%', '%%').replace(/["`$\\]/gu, '\\$&');
  return '"' + quoted.replaceAll('\\', '\\\\') + '"';
}

function bindLinuxLogin({ app }: { app: App }) {
  const directory = path.join(app.getPath('appData'), 'autostart');
  const item = path.join(directory, 'ai.difm.desktop.desktop');
  return {
    read: () => existsSync(item),
    save: (enabled: boolean) => {
      if (!enabled) { rmSync(item, { force: true }); return; }
      const executable = process.env['APPIMAGE'] || process.execPath;
      if (!path.isAbsolute(executable) || /[\r\n\u0000]/u.test(executable)) throw new Error('The app launcher path is unavailable.');
      mkdirSync(directory, { recursive: true });
      const temporary = item + '.' + process.pid + '.tmp';
      const entry = '[Desktop Entry]\nType=Application\nName=Do It For Me\nExec=' + desktopEntryArgument(executable) + ' ' + loginFlag + '\n';
      try {
        writeFileSync(temporary, entry, { mode: 0o600, flag: 'wx' });
        renameSync(temporary, item);
      } finally {
        rmSync(temporary, { force: true });
      }
    },
    startedAtLogin: () => process.argv.includes(loginFlag),
  };
}

export function bindBackgroundLogin({ app, standardProfile }: { app: App; standardProfile: boolean }) {
  if (!app.isPackaged || !standardProfile) return;
  if (process.platform === 'linux') return bindLinuxLogin({ app });
  if (process.platform !== 'win32' && process.platform !== 'darwin') return;
  const options = process.platform === 'win32' ? { path: process.execPath, args: [loginFlag] } : {};
  return {
    read: () => {
      const settings = app.getLoginItemSettings(options);
      return settings.openAtLogin || settings.status === 'requires-approval';
    },
    save: (enabled: boolean) => app.setLoginItemSettings({ ...options, openAtLogin: enabled }),
    startedAtLogin: () => process.argv.includes(loginFlag) || Boolean(process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin),
  };
}
