import { createCheckedIpc } from '../composition/transport/handle-ipc.ts';
import type { TrashService } from '../composition/bridges/admin-storage.ts';
import type { openChatMemory } from '../composition/bridges/chat-adapters.ts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { MEMORY_CHANNELS } from '../../contracts/memory.ts';
import { registerMemoryActions, memoryMutationInput } from '@difm/chat/tools';
import { userCall, type DesktopRegistry } from '../commands/service.ts';

export function registerMemoryIpc({ ipcMain, memory, assertSender, changed, registry, trash }: {
  ipcMain: Pick<IpcMain, 'handle'>; memory: ReturnType<typeof openChatMemory>; changed: () => void; registry: DesktopRegistry; trash: TrashService;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const ipc = createCheckedIpc({ ipcMain, assertSender });
  registerMemoryActions({ registry, memory, changed, moveToTrash: (id, caller) => { trash.move('memory', [id], caller); } });
  ipc.handleIpc(MEMORY_CHANNELS.list, (input) => {
    return registry.invoke('memory.list', input, userCall());
  });
  ipc.handleIpc(MEMORY_CHANNELS.mutate, async (raw) => {
    const input = memoryMutationInput.parse(raw);
    await registry.invoke('memory.' + input.action, input, userCall());
  });
}
