import type { TrashService } from '../trash/service.ts';
import { MemoryInputError, type Memory } from '@difm/memory';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { MEMORY_CHANNELS, type MemoryMutation } from '../../contracts/memory.ts';
import { jsonOutput, command } from '../commands/actions.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import { memoryListInput, memoryMutationInput } from './schemas.ts';

function mutateMemory({ memory, input }: { memory: Memory; input: Exclude<MemoryMutation, { action: 'delete' }> }) {
  switch (input.action) {
    case 'create': memory.create(input); break;
    case 'edit': memory.edit(input); break;
    case 'pin': memory.pin(input); break;
    case 'decide': memory.decide(input); break;
  }
}

function registerMemoryActions({ registry, memory, changed, trash }: { registry: DesktopRegistry; memory: Memory; changed: () => void; trash: TrashService }) {
  registry.register(command({ output: jsonOutput, id: 'memory.list', description: 'List memory records by text and review state.', input: memoryListInput,
    risk: 'read', uiOnly: true, apply: memory.list }));
  for (const input of memoryMutationInput.options) {
    const action = input.shape.action.value;
    registry.register(command({ output: jsonOutput, id: 'memory.' + action, input,
      description: 'Manage records in Memory (' + action + ').', risk: 'local-reversible',
      uiOnly: action !== 'delete' && action !== 'pin', apply: (data, caller) => {
        if (data.action === 'delete' || (data.action === 'decide' && !data.accept)) {
          trash.move('memory', [data.id], caller);
          return;
        }
        try { mutateMemory({ memory, input: data }); }
        catch (error) {
          if (error instanceof MemoryInputError) throw error;
          throw new Error('The memory change could not be saved.');
        }
        changed();
      } }));
  }
}

export function registerMemoryIpc({ ipcMain, memory, assertSender, changed, registry, trash }: {
  ipcMain: Pick<IpcMain, 'handle'>; memory: Memory; changed: () => void; registry: DesktopRegistry; trash: TrashService;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  registerMemoryActions({ registry, memory, changed, trash });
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
