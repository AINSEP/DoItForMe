import { createCheckedIpc } from '../composition/transport/handle-ipc.ts';
import { z } from 'zod';
import { TRASH_CHANNELS } from '../../contracts/trash.ts';
import { userCall } from '../commands/service.ts';
import { registerTrashCommands } from '@difm/admin/tools';
import type { IpcMain } from 'electron';
import type { AssertSender } from '../composition/transport/handle-ipc.ts';
import type { CommandCaller } from '../commands/service.ts';
export { moveToTrashReview, readTrashRetention } from '@difm/admin/tools';

export function registerTrashIpc({ ipcMain, assertSender, ...ports }: Omit<Parameters<typeof registerTrashCommands<CommandCaller>>[0], 'registry'> & { ipcMain: Pick<IpcMain, 'handle'>; assertSender: AssertSender; registry: import('../commands/service.ts').DesktopRegistry }) {
  const ipc = createCheckedIpc({ ipcMain, assertSender });
  registerTrashCommands(ports);
  const request = z.strictObject({
    action: z.enum(['list', 'restore', 'purge', 'empty', 'audit', 'retention', 'setRetention']),
    input: z.unknown().optional(),
  });
  ipc.handleIpc(TRASH_CHANNELS.request, (raw) => {
    const { action, input } = request.parse(raw);
    return ports.registry.invoke('trash.' + action, input ?? {}, userCall());
  });
}
