import { CommandRefusal, revisionBinding } from '@difm/commands';
import { appUpdateState, type AppUpdateState } from '@difm/contracts/renderer-command';
import {
  createDesktopUpdater, createElectronUpdaterAdapter, presenceDirPath, updaterSkipReason,
  type ElectronUpdater,
} from '@jini-ai/desktop-host/electron/updates';
import { createAutoUpdateController } from '@jini-ai/desktop-host/shell/auto-update-controller';
import type { AppUpdater } from 'electron-updater';
import { z } from 'zod';
import { command, type DesktopRegistry } from './commands/service.ts';

type NativeUpdater = ElectronUpdater & Pick<AppUpdater, 'on'>;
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
    description: 'Read the automatic desktop update status and target version. Pass {}. Use app.checkUpdates for a fresh release check. This reads local state without downloading or restarting.',
    apply: async () => state(),
  }));
  registry.register(command({
    id: 'app.installUpdate', risk: 'external', input, output: z.strictObject({ requested: z.boolean() }),
    description: 'Install the downloaded desktop update and restart. Pass {} only when the person asks to restart and update. Check app.updateState first. Returns requested=false when no update is ready. Other open copies can block restart.',
    approvalBinding: revisionBinding('1', 'app.installUpdate', input, () => state().version ?? 'none'),
    approvalCopy: { title: 'Restart to update?', summary: 'Close Do It For Me, install the downloaded update and reopen it.', actionVerb: 'Restart and update' },
    apply: async () => ({ requested: updates?.install() ?? false }),
  }));
}
