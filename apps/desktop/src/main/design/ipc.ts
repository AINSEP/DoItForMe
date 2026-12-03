import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { designChannels, designCommandId, designRequest } from '../../contracts/design.ts';
import { userCall } from '../commands/service.ts';
import type { TrashService } from '../trash/service.ts';
import { createCaptureWaits } from './capture.ts';
import { createDesignStore } from './store.ts';
import { registerDesignCommands, type DesignPorts } from './tools.ts';

export function wireDesign({ ipcMain, assertSender, db, trash, publishChange, ...ports }: Omit<DesignPorts, 'store' | 'waits'> & {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  db: Parameters<typeof createDesignStore>[0]['db']; trash?: TrashService; publishChange: (input: { channel: string }) => void;
}) {
  const store = createDesignStore({ db, trash, changed: () => publishChange({ channel: designChannels.changed }) });
  registerDesignCommands({ ...ports, store, waits: createCaptureWaits() });
  ipcMain.handle(designChannels.request, (event, input: unknown) => {
    assertSender({ event });
    const { type, ...data } = designRequest.parse(input);
    return ports.registry.invoke(designCommandId(type), data, userCall());
  });
}
