import type { TrashService } from '../trash/service.ts';
import type { Memory } from '@difm/memory';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { MEMORY_CHANNELS } from '../../contracts/memory.ts';
import { registerMemoryActions, memoryMutationInput } from '@difm/chat/tools';
import { userCall, type DesktopRegistry } from '../commands/service.ts';

export function registerMemoryIpc({ ipcMain, memory, assertSender, changed, registry, trash }: {
  ipcMain: Pick<IpcMain, 'handle'>; memory: Memory; changed: () => void; registry: DesktopRegistry; trash: TrashService;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  registerMemoryActions({ registry, memory, changed, moveToTrash: (id, caller) => { trash.move('memory', [id], caller); } });
  ipcMain.handle(MEMORY_CHANNELS.list, (event, input: unknown) => {
    assertSender({ event });
    return registry.invoke('memory.list', input, userCall());
  });
  ipcMain.handle(MEMORY_CHANNELS.mutate, async (event, raw: unknown) => {
    assertSender({ event });
    const input = memoryMutationInput.parse(raw);
    await registry.invoke('memory.' + input.action, input, userCall());
  });
}
