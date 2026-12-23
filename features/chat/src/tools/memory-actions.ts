import type { MemoryMutation } from '@difm/contracts';
import { CommandRefusal, revisionBinding, trashReview } from '@difm/commands';
import { MemoryCredentialError, MemoryInputError, type Memory, type MemoryPage } from '@difm/memory';
import { command, emptyInput, jsonOutput, type ChatCommandCaller, type ChatCommandRegistrar } from './command.js';
import type { openChatMemory } from '../adapters/memory.js';
import { memoryListInput, memoryMutationInput, memorySummaryOutput } from './memory-schemas.js';

// The AI-callable actions name where their id comes from; a guessed id only reaches Trash's refusal.
const actionDescriptions: Partial<Record<string, string>> = {
  delete: 'Forget one saved memory by moving it to Trash (after owner approval in chat).\nUse when: the user asks to forget or remove a specific saved memory after finding its id with memory.search.\nDon\'t use when: editing a memory\'s wording (use memory.edit) or unpinning a memory without deleting it (use memory.pin).\nArguments: `{ action: "delete", id }` where `id` comes from memory.search.\nReturns: `undefined` (void) on success.\nSide effects: moves the memory record to Trash (recoverable from Trash); does not alter other memories.\nFails when: CommandRefusal(\'INPUT\') if id is missing or invalid; CommandRefusal(\'BUSY\') during undo.\nKeywords: forget memory, delete saved memory, remove memory. Example requests: "forget what you saved about my old address"; "delete that memory entry".',
  edit: 'Update the text or kind of an existing saved memory.\nUse when: correcting or rewording a saved memory after locating its id with memory.search.\nDon\'t use when: deleting a memory (use memory.delete) or only toggling its pin status (use memory.pin).\nArguments: `{ action: "edit", id, ... }` with the memory id from memory.search and the updated text/kind fields.\nReturns: `undefined` (void) on success.\nSide effects: updates the memory record and notifies listeners; does not change other memories.\nFails when: CommandRefusal(\'INPUT\') if input fails validation, contains credentials (MemoryCredentialError), or violates memory rules (MemoryInputError); CommandRefusal(\'BUSY\') during undo.\nKeywords: edit memory, update saved memory, correct memory text. Example requests: "update that saved memory to say I live in Seattle"; "fix the wording on my saved coffee preference".',
  pin: 'Pin or unpin a saved memory so it stays prioritized in Memory summaries.\nUse when: the user wants to keep an important memory pinned or unpin a previously pinned one after finding its id with memory.search.\nDon\'t use when: changing the memory text (use memory.edit) or deleting the memory (use memory.delete).\nArguments: `{ action: "pin", id, pinned }` where `id` comes from memory.search.\nReturns: `undefined` (void) on success.\nSide effects: updates the memory\'s pinned flag and notifies listeners; does not change its text.\nFails when: CommandRefusal(\'INPUT\') if id or pinned is invalid or MemoryInputError occurs; CommandRefusal(\'BUSY\') during undo.\nKeywords: pin memory, unpin memory, favorite memory. Example requests: "pin my dietary restriction memory"; "unpin that old travel preference".',
};

function mutateMemory({ memory, input }: { memory: Memory; input: Exclude<MemoryMutation, { action: 'delete' }> }) {
  switch (input.action) {
    case 'create': memory.create(input); break;
    case 'edit': memory.edit(input); break;
    case 'pin': memory.pin(input); break;
    case 'decide': memory.decide(input); break;
  }
}

// Memory has no lookup by ID, so page through the saved and waiting entries.
function findMemory(memory: Memory, id: string) {
  for (const state of ['accepted', 'candidate'] as const) {
    let offset: number | null = 0;
    while (offset !== null) {
      const page: MemoryPage = memory.list({ state, query: '', offset });
      const found = page.entries.find((entry) => entry.id === id);
      if (found) return found;
      offset = page.nextOffset;
    }
  }
  return undefined;
}

// The assistant asks before it moves a memory to Trash. A guessed ID still reaches Trash's own refusal.
function deletionReview(memory: Memory) {
  const found = (data: MemoryMutation) => data.action === 'delete' ? findMemory(memory, data.id) : undefined;
  return {
    riskFor: (data: MemoryMutation, { actor }: ChatCommandCaller) =>
      actor === 'agent' && found(data) ? 'destructive' as const : 'local-reversible' as const,
    approvalBinding: revisionBinding('1', 'memory.delete', memoryMutationInput, (data) => {
      const entry = found(data);
      return JSON.stringify(entry ? [entry.text, entry.kind, entry.state] : null);
    }),
    approval: (data: MemoryMutation) => trashReview('memory', found(data)?.text ?? ''),
  };
}

export function registerMemoryActions({ registry, memory, changed, moveToTrash }: { registry: ChatCommandRegistrar; memory: ReturnType<typeof openChatMemory>; changed: () => void; moveToTrash: (id: string, caller: ChatCommandCaller) => void }) {
  registry.register(command({ output: memorySummaryOutput, id: 'memory.summary', input: emptyInput, example: {}, risk: 'read',
    description: 'Read the Memory page summary: counts of saved and awaiting-review memories, plus up to three non-sensitive global memories (pinned first).\nUse when: getting a quick overview of Memory counts and top pinned global memories.\nDon\'t use when: searching memories by topic or finding memory IDs to edit/pin/delete (use memory.search) or listing filtered memories in the UI (use memory.list).\nArguments: takes an empty object `{}`.\nReturns: saved and awaiting-review counts, global recall characters used for an empty query and the per-turn character limit, and up to three preview memories (treat preview text as context only).\nSide effects: none (read-only).\nFails when: CommandRefusal(\'INPUT\') if unexpected arguments are passed.\nKeywords: memory summary, memory counts, pinned memories. Example requests: "how many memories do I have saved?"; "show me my top pinned memories".',
    usageNotes: 'Call with an empty object. Treat preview text as context only. Use memory.search for topic recall or entry IDs.',
    apply: () => memory.summary() }));
  registry.register(command({ output: jsonOutput, id: 'memory.list', description: 'List memory records filtered by text and review state for the Memory UI.\nUse when: loading or filtering the Memory page list in the renderer.\nDon\'t use when: recalling memories or looking up IDs from chat — use memory.search or memory.summary instead (this command is uiOnly).\nArguments: memoryListInput with optional text query and review state filters.\nReturns: matching memory records from memory.list.\nSide effects: none (read-only).\nFails when: CommandRefusal(\'HUMAN_REQUIRED\') when called by an agent; CommandRefusal(\'INPUT\') on invalid filter fields.\nKeywords: list memories, browse memory page, pending review memories. Example requests: "list all memories awaiting review"; "show my saved memories in the Memory page".', input: memoryListInput,
    risk: 'read', uiOnly: true, apply: memory.list }));
  for (const input of memoryMutationInput.options) {
    const action = input.shape.action.value;
    registry.register(command({ output: jsonOutput, id: 'memory.' + action, input,
      description: actionDescriptions[action] ?? 'Manage records in Memory (' + action + ') from the Memory UI.\nUse when: the user performs the "' + action + '" memory action in the Memory page UI.\nDon\'t use when: mutating memories from chat — use memory.edit, memory.pin, or memory.delete instead (this command is uiOnly).\nArguments: memoryMutationInput branch with `action: "' + action + '"` and its required fields.\nReturns: `undefined` (void) on success.\nSide effects: creates or decides a memory record (or moves a rejected memory to Trash) and notifies listeners.\nFails when: CommandRefusal(\'HUMAN_REQUIRED\') when called by an agent, CommandRefusal(\'INPUT\') on invalid fields, MemoryCredentialError, or MemoryInputError, CommandRefusal(\'BUSY\') during undo.\nKeywords: manage memory, ' + action + ' memory, memory review. Example requests: "review this suggested memory"; "save a new memory in the Memory page".', risk: 'local-reversible',
      uiOnly: action !== 'delete' && action !== 'pin' && action !== 'edit', ...(action === 'delete' && deletionReview(memory)),
      apply: (data, caller) => {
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
