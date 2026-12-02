import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { setupChannels, type SetupEngine } from '../contracts/workspace-setup.ts';
import type { AppValues } from './app-values.ts';

export function registerSetupIpc({ ipcMain, assertSender, values, engines }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  values: AppValues; engines: () => Promise<SetupEngine[]>;
}) {
  let scan: Promise<SetupEngine[]> | undefined;
  const key = 'workspace-setup-complete';
  ipcMain.handle(setupChannels.read, (event) => {
    assertSender({ event });
    return { complete: values.read({ key }) === true };
  });
  ipcMain.handle(setupChannels.engines, (event) => {
    assertSender({ event });
    scan ??= engines().finally(() => { scan = undefined; });
    return scan;
  });
  ipcMain.handle(setupChannels.complete, (event) => {
    assertSender({ event });
    values.set({ key, value: true });
  });
}
