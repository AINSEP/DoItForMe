import { CommandRefusal } from '@difm/commands';
import { appUpdateState, type AppUpdateState } from '@difm/contracts/renderer-command';
import {
  createDesktopUpdater, createElectronUpdaterAdapter, presenceDirPath, updaterSkipReason,
  type ElectronUpdater,
} from '@jini-ai/desktop-host/electron/updates';
import { createAutoUpdateController } from '@jini-ai/desktop-host/shell/auto-update-controller';
import { z } from 'zod';
import { command, type DesktopRegistry } from './commands/service.ts';

type NativeUpdater = ElectronUpdater & {
  on(event: 'checking-for-update' | 'update-not-available' | 'update-cancelled', listener: () => void): unknown;
  on(event: 'update-available', listener: (info: { version: string }) => void): unknown;
};
type UpdateHost = {
  isPackaged: boolean;
  windowsStore: boolean;
  platform: NodeJS.Platform;
  userData: string;
  quitIdle: () => boolean;
  quit: (afterDrain: () => boolean) => void;
  changed: () => void;
  loadNativeUpdater?: () => Promise<NativeUpdater>;
};

const unavailable: AppUpdateState = { status: 'unavailable', version: null };

// Mirror native events for readers. Only Jini decides when to check, download or restart.
function observe(updater: NativeUpdater, publish: (state: AppUpdateState) => void) {
  updater.on('checking-for-update', () => publish({ status: 'checking', version: null }));
  updater.on('update-not-available', () => publish({ status: 'idle', version: null }));
  updater.on('update-available', ({ version }) => publish({ status: 'downloading', version }));
  updater.on('update-downloaded', ({ version }) => publish({ status: 'ready', version }));
  updater.on('update-cancelled', () => publish({ status: 'idle', version: null }));
  updater.on('error', () => publish({ status: 'error', version: null }));
}

export function desktopUpdates(host: UpdateHost) {
  let snapshot = unavailable;
  const publish = (state: AppUpdateState) => { snapshot = state; host.changed(); };
  const lifecycle = createDesktopUpdater<NativeUpdater>({ ports: {
    automaticUpdates: () => true, saveAutomaticUpdates: () => {},
    skipReason: () => updaterSkipReason({
      environment: { isPackaged: host.isPackaged, platform: host.platform, windowsStore: host.windowsStore, disabledByEnv: false, selftest: false },
      supportedPlatforms: ['darwin', 'win32'],
      reasons: { notPackaged: 'development', windowsStore: 'store', unsupportedPlatform: ({ platform }) => platform, disabled: 'disabled', selftest: 'test' },
    }),
    loadNativeUpdater: host.loadNativeUpdater ?? (async () => (await import('electron-updater')).default.autoUpdater),
    quitIdle: host.quitIdle,
    // Settings and chat request restarts explicitly. A download never opens a prompt.
    promptUpdateReady: async () => false,
    reporter: { skipped: () => {}, startFailed: () => publish({ status: 'error', version: null }) },
    createController: ({ updater, promptUpdateReady }) => {
      const controller = createAutoUpdateController({
        updater: createElectronUpdaterAdapter({ updater }), promptUpdateReady,
        platform: host.platform, pid: process.pid, now: Date.now,
        presenceDir: presenceDirPath({ userDataDir: host.userData, directoryName: 'update-presence' }),
        explainOthersOpen: () => { throw new CommandRefusal('BUSY', 'Close the other copies before restarting.'); },
        quit: () => host.quit(lifecycle.finalQuitHeldForUpdate),
        log: ({ message }) => console.info(message),
      });
      // The controller enables Windows quit installs at construction. Keep ordinary exits inert.
      updater.autoInstallOnAppQuit = false;
      observe(updater, publish);
      publish({ status: 'idle', version: null });
      return controller;
    },
  } });
  return {
    start: lifecycle.startInBackground, willQuit: lifecycle.willQuit,
    state: () => snapshot,
    install: () => {
      if (!lifecycle.readyVersion()) return false;
      lifecycle.state.controller?.requestRestart();
      return true;
    },
  };
}

export type DesktopUpdates = Pick<ReturnType<typeof desktopUpdates>, 'state' | 'install'>;

export function registerUpdateCommands(registry: DesktopRegistry, updates?: DesktopUpdates) {
  const input = z.strictObject({});
  const state = () => updates?.state() ?? unavailable;
  registry.register(command({
    id: 'app.updateState', risk: 'read', input, output: appUpdateState,
    description: `Read the local desktop update status and target version.
Use when: the person asks if a desktop update has downloaded or is ready to install.
Don't use when: checking for newer public releases. Use app.checkUpdates.
Arguments: None (empty object {}).
Returns: status (unavailable, idle, checking, downloading, ready or error) and version (string or null).
Side effects: None.
Fails when: unknown arguments are passed (INPUT).
Keywords: desktop update download status, ready to install. Example requests: "Is the desktop update ready to install?" "Show the desktop update download status."`,
    apply: async () => state(),
  }));
  registry.register(command({
    id: 'app.installUpdate', risk: 'local-reversible', input, output: z.strictObject({ requested: z.boolean() }),
    description: `Install the downloaded desktop update and restart.
Use when: only when the person asks to restart and update. Check app.updateState first.
Don't use when: checking for new releases. Use app.checkUpdates.
Arguments: None (empty object {}).
Returns: requested is true if restart was requested, false if no update is ready.
Side effects: Requests shutdown, installation and relaunch. Other open copies can block restart.
Fails when: unknown arguments are passed (INPUT).
Keywords: install downloaded desktop update, restart, relaunch. Example requests: "Restart to install the downloaded desktop update." "Install the desktop update and relaunch."`,
    apply: async () => ({ requested: updates?.install() ?? false }),
  }));
}
