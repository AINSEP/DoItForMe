import type { MemoryMutation } from '@difm/contracts';
import type { Memory } from '@difm/memory';
import { command, jsonOutput, type ChatCommandCaller, type ChatCommandRegistrar } from './command.js';
import { memoryListInput, memoryMutationInput } from './memory-schemas.js';

function mutateMemory({ memory, input }: { memory: Memory; input: Exclude<MemoryMutation, { action: 'delete' }> }) {
  switch (input.action) {
    case 'create': memory.create(input); break;
    case 'edit': memory.edit(input); break;
    case 'pin': memory.pin(input); break;
    case 'decide': memory.decide(input); break;
  }
}

export function registerMemoryActions({ registry, memory, changed, moveToTrash }: { registry: ChatCommandRegistrar; memory: Memory; changed: () => void; moveToTrash: (id: string, caller: ChatCommandCaller) => void }) {
  registry.register(command({ output: jsonOutput, id: 'memory.list', description: 'List memory records by text and review state.', input: memoryListInput,
    risk: 'read', uiOnly: true, apply: memory.list }));
  for (const input of memoryMutationInput.options) {
    const action = input.shape.action.value;
    registry.register(command({ output: jsonOutput, id: 'memory.' + action, input,
      description: 'Manage records in Memory (' + action + ').', risk: 'local-reversible',
      uiOnly: action !== 'delete' && action !== 'pin' && action !== 'edit', apply: (data, caller) => {
        if (data.action === 'delete' || (data.action === 'decide' && !data.accept)) {
          moveToTrash(data.id, caller);
          return;
        }
        mutateMemory({ memory, input: data });
        changed();
      } }));
  }
}
