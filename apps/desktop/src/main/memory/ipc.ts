import { MemoryInputError, type Memory } from '@difm/memory';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { MEMORY_CHANNELS, type MemoryMutation } from '../../contracts/memory.ts';
import { registerAction } from '../commands/actions.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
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

function registerMemoryActions({ registry, memory, changed }: { registry: DesktopRegistry; memory: Memory; changed: () => void }) {
  registerAction(registry, { id: 'memory.list', description: 'List memory records by text and review state.', input: memoryListInput,
    risk: 'read', uiOnly: true, apply: memory.list });
  for (const input of memoryMutationInput.options) {
    const action = input.shape.action.value;
    registerAction(registry, { id: 'memory.' + action, input,
      description: 'Manage records in Memory (' + action + ').', risk: action === 'delete' ? 'destructive' : 'local-reversible',
      uiOnly: action !== 'delete' && action !== 'pin', apply: (data) => {
        try { mutateMemory({ memory, input: data }); }
        catch (error) {
          if (error instanceof MemoryInputError) throw error;
          throw new Error('The memory change could not be saved.');
        }
        changed();
      } });
  }
}

export function registerMemoryIpc({ ipcMain, memory, assertSender, changed, registry }: {
  ipcMain: Pick<IpcMain, 'handle'>; memory: Memory; changed: () => void; registry: DesktopRegistry;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  registerMemoryActions({ registry, memory, changed });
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
