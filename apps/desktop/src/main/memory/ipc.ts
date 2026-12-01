import { MemoryInputError, type Memory } from '@difm/memory';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { MEMORY_CHANNELS, type MemoryMutation } from '../../contracts/memory.ts';
import { memoryListInput, memoryMutationInput } from './schemas.ts';

function mutateMemory({ memory, input }: { memory: Memory; input: MemoryMutation }) {
  switch (input.action) {
    case 'create': memory.create(input); break;
    case 'edit': memory.edit(input); break;
    case 'delete': memory.delete(input); break;
    case 'pin': memory.pin(input); break;
    case 'decide': memory.decide(input); break;
  }
}

export function registerMemoryIpc({ ipcMain, memory, assertSender, changed }: {
  ipcMain: Pick<IpcMain, 'handle'>; memory: Memory; changed: () => void;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  ipcMain.handle(MEMORY_CHANNELS.list, (event, raw: unknown) => {
    assertSender({ event });
    const parsed = memoryListInput.safeParse(raw);
    if (!parsed.success) throw new Error('Invalid memory search.');
    return memory.list(parsed.data);
  });
  ipcMain.handle(MEMORY_CHANNELS.mutate, (event, raw: unknown) => {
    assertSender({ event });
    const parsed = memoryMutationInput.safeParse(raw);
    if (!parsed.success) throw new Error('Invalid memory change.');
    try {
      mutateMemory({ memory, input: parsed.data });
    } catch (error) {
      if (error instanceof MemoryInputError) throw error;
      throw new Error('The memory change could not be saved.');
    }
    changed();
  });
}
