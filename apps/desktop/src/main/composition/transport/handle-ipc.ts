import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { z } from 'zod';

export type AssertSender = (input: { event: IpcMainInvokeEvent }) => void;

/** The same checked boundary runs on Electron and the browser adapter's scoped synthetic sender. */
export function createCheckedIpc({ ipcMain, assertSender }: { ipcMain: Pick<IpcMain, 'handle'>; assertSender: AssertSender }) {
  const handleIpc = (channel: string, run: (input: unknown, event: IpcMainInvokeEvent) => unknown) => {
    ipcMain.handle(channel, (event, input: unknown) => {
      assertSender({ event });
      return run(input, event);
    });
  };
  return {
    handleIpc,
    handlePort: <S extends z.ZodType>(channel: string, schema: S, run: (input: z.output<S>, event: IpcMainInvokeEvent) => unknown) =>
      handleIpc(channel, (input, event) => run(schema.parse(input), event)),
  };
}

export type CheckedIpc = ReturnType<typeof createCheckedIpc>;
