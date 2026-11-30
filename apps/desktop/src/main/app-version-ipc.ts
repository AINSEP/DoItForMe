/** @file Answers the renderer's version request, only for our own renderer's main frame. */
import type { App, IpcMain, IpcMainInvokeEvent } from 'electron';
import { APP_VERSION_CHANNEL } from '../contracts/bridge.ts';

/** Ports this handler needs; injected so tests and other hosts can supply their own. */
export interface AppVersionIpcPorts {
  readonly ipcMain: Pick<IpcMain, 'handle'>;
  readonly app: Pick<App, 'getVersion'>;
  /** Whether the frame URL belongs to our renderer (see `isTrustedFrameUrl`). */
  readonly isTrustedFrame: (args: { frameUrl: string }) => boolean;
}

/** Registers the single read-only `getAppVersion` handler. */
export function registerAppVersionIpc({ ipcMain, app, isTrustedFrame }: AppVersionIpcPorts): void {
  ipcMain.handle(APP_VERSION_CHANNEL, (event: IpcMainInvokeEvent) => {
    const frame = event.senderFrame;
    if (!frame || frame.parent !== null || !isTrustedFrame({ frameUrl: frame.url })) {
      throw new Error('Rejected app-version request from an untrusted frame.');
    }
    return app.getVersion();
  });
}
