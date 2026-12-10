import { browserAccessInput } from '@difm/contracts';
import type { IpcMain } from 'electron';
import { z } from 'zod';
import { rendererCommandCall } from '@difm/contracts/renderer-command';
import { COMMAND_CHANNELS, type CommandUiState } from '../../../contracts/commands.ts';
import type { AssertSender } from './handle-ipc.ts';

type Invoke = (id: string, input: unknown) => Promise<unknown>;
const answerInput = z.strictObject({ id: z.uuid(), approved: z.boolean(), browserAccess: browserAccessInput.optional() });

export function registerCommandIpc({ ipcMain, assertSender, invoke, state, answer, navigate }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: AssertSender; invoke: Invoke;
  state: () => CommandUiState; answer: (input: z.output<typeof answerInput>) => void;
  navigate: (input: unknown) => Promise<unknown>;
}) {
  ipcMain.handle(COMMAND_CHANNELS.invoke, (event, raw: unknown) => {
    assertSender({ event });
    const { id, input } = rendererCommandCall.parse(raw);
    return invoke(id, input);
  });
  ipcMain.handle(COMMAND_CHANNELS.state, (event) => { assertSender({ event }); return state(); });
  ipcMain.handle(COMMAND_CHANNELS.answer, (event, input: unknown) => { assertSender({ event }); answer(answerInput.parse(input)); });
  ipcMain.handle(COMMAND_CHANNELS.navigate, (event, input: unknown) => { assertSender({ event }); return navigate(input); });
}
