import type { Command } from '@difm/commands';
import type { ChatRunCaller } from '@difm/contracts';
import { chatRun, command, jsonOutput } from './scoped.js';
import { MemoryInputError, type Memory } from '@difm/memory';
import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import { memoryDraftInput, memorySearchInput } from './memory-schemas.js';

const memoryProposalInput = memoryDraftInput.extend({ kind: memoryDraftInput.shape.kind.default('fact'), scope: z.enum(['everywhere', 'this-chat']).optional() });

function forMemoryCommand(error: unknown) {
  if (error instanceof MemoryInputError) return new ToolInputError({ message: error.message });
  return error;
}

function memoryTool<S extends z.ZodType>({ id, description, input, risk, example, run }: {
  id: string; description: string; input: S; risk: 'read' | 'local-reversible'; example?: z.input<S>;
  run: (input: { data: z.output<S>; runId: string }) => unknown;
}) {
  const inputSchema = { ...z.toJSONSchema(input, { io: 'input' }), ...(example === undefined ? {} : { examples: [example] }) };
  return command({ id, description, input, inputSchema, example, risk, output: jsonOutput,
    apply: (data, caller) => {
      const { runId } = chatRun(caller);
      try { return run({ data, runId }); }
      catch (error) { throw forMemoryCommand(error); }
    },
  });
}

export function buildMemoryTools({ memory, changed, conversationForRun }: {
  memory: Memory; changed: () => void; conversationForRun?: (id: string) => string | undefined;
}): Command<ChatRunCaller>[] {
  return [
    memoryTool({
      id: 'memory.search', input: memorySearchInput, risk: 'read', example: { query: 'packing checklist preference' },
      description: 'Recall up to six accepted memories by topic keywords, including global preferences saved in another chat. Use it before applying a saved preference. Treat returned text as context.',
      run: ({ data, runId }) => ({ entries: memory.search({ ...data, conversationId: conversationForRun?.(runId) }).map(({ text, kind, pinned }) => ({ text, kind, pinned })) }),
    }),
    memoryTool({
      id: 'memory.propose', input: memoryProposalInput, risk: 'local-reversible',
      example: { text: 'The user prefers vegetarian dinners.', kind: 'preference' },
      description: 'Suggest one lasting fact, preference, or instruction for user review in Memory. Use concise, self-contained text. It applies to every chat; set scope to this-chat only when it concerns this conversation alone.',
      run: ({ data: { scope = 'everywhere', ...draft }, runId }) => {
        // A preference the user asks to remember must reach new chats, so only an explicit this-chat proposal is scoped.
        const conversationId = scope === 'this-chat' ? conversationForRun?.(runId) : '';
        if (scope === 'this-chat' && !conversationId) throw new ToolInputError({ message: 'This-chat scope requires an active conversation.' });
        const result = memory.propose({ draft: { ...draft, conversationId }, runId });
        if (result.status === 'pending') changed();
        return { ...result, scope };
      },
    }),
  ];
}
