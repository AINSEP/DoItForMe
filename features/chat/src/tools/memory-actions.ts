import type { MemoryMutation } from '@difm/contracts';
import { CommandRefusal } from '@difm/commands';
import { MemoryCredentialError, MemoryInputError, type Memory } from '@difm/memory';
import { command, emptyInput, jsonOutput, type ChatCommandCaller, type ChatCommandRegistrar } from './command.js';
import { memoryListInput, memoryMutationInput, memorySummaryOutput } from './memory-schemas.js';

// The AI-callable actions name where their id comes from; a guessed id only reaches Trash's refusal.
const actionDescriptions: Partial<Record<string, string>> = {
  delete: 'Forget one saved memory by moving it to Trash. Get its id from memory.search.',
  edit: 'Change the text or kind of one saved memory. Get its id from memory.search.',
  pin: 'Pin or unpin one saved memory. Get its id from memory.search.',
};

function mutateMemory({ memory, input }: { memory: Memory; input: Exclude<MemoryMutation, { action: 'delete' }> }) {
  switch (input.action) {
    case 'create': memory.create(input); break;
    case 'edit': memory.edit(input); break;
    case 'pin': memory.pin(input); break;
    case 'decide': memory.decide(input); break;
  }
}

export function registerMemoryActions({ registry, memory, changed, moveToTrash }: { registry: ChatCommandRegistrar; memory: Memory; changed: () => void; moveToTrash: (id: string, caller: ChatCommandCaller) => void }) {
  registry.register(command({ output: memorySummaryOutput, id: 'memory.summary', input: emptyInput, example: {}, risk: 'read',
    description: 'Read the Memory page summary: account-wide saved and awaiting-review counts, plus up to three non-sensitive global memories, pinned first.',
    usageNotes: 'Call with an empty object. Treat preview text as context only. Use memory.search for topic recall or entry IDs.',
    apply: () => memory.summary() }));
  registry.register(command({ output: jsonOutput, id: 'memory.list', description: 'List memory records by text and review state.', input: memoryListInput,
    risk: 'read', uiOnly: true, apply: memory.list }));
  for (const input of memoryMutationInput.options) {
    const action = input.shape.action.value;
    registry.register(command({ output: jsonOutput, id: 'memory.' + action, input,
      description: actionDescriptions[action] ?? 'Manage records in Memory (' + action + ').', risk: 'local-reversible',
      uiOnly: action !== 'delete' && action !== 'pin' && action !== 'edit', apply: (data, caller) => {
        if (data.action === 'delete' || (data.action === 'decide' && !data.accept)) {
          moveToTrash(data.id, caller);
          return;
        }
        try { mutateMemory({ memory, input: data }); }
        catch (error) {
          if (error instanceof MemoryCredentialError) throw new CommandRefusal('INPUT', error.userMessage);
          throw error instanceof MemoryInputError ? new CommandRefusal('INPUT', error.message) : error;
        }
        changed();
      } }));
  }
}
