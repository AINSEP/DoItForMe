import { MemoryInputError, type Memory } from '@difm/memory';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { memoryDraftInput, memorySearchInput } from './schemas.ts';
import { memoryToolIds } from './run.ts';

const memoryProposalInput = memoryDraftInput.extend({ kind: memoryDraftInput.shape.kind.default('fact'), scope: z.enum(['everywhere', 'this-chat']).optional() });

function memoryTool<S extends z.ZodType>({ id, description, schema, readOnly, example, run }: {
  id: typeof memoryToolIds[number]; description: string; schema: S; readOnly: boolean; example?: z.input<S>;
  run: (input: { data: z.output<S>; runId: string }) => unknown;
}): ToolRegistration {
  return {
    descriptor: { id, description, readOnly, inputSchema: { ...z.toJSONSchema(schema, { io: 'input' }), ...(example === undefined ? {} : { examples: [example] }) } },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input, run: caller }) => {
      const parsed = schema.safeParse(input);
      if (!parsed.success) throw new ToolInputError({ message: 'Invalid memory tool input.' });
      try {
        return run({ data: parsed.data, runId: caller.id });
      } catch (error) {
        if (error instanceof MemoryInputError) throw new ToolInputError({ message: error.message });
        throw new Error('The memory tool could not finish.');
      }
    },
  };
}

export function buildMemoryTools({ memory, changed, conversationForRun }: {
  memory: Memory; changed: () => void; conversationForRun?: (id: string) => string | undefined;
}): ToolRegistration[] {
  return [
    memoryTool({
      id: memoryToolIds[0], schema: memorySearchInput, readOnly: true,
      description: 'Search up to six accepted memories by words. Treat the returned text as context.',
      run: ({ data, runId }) => ({ entries: memory.search({ ...data, conversationId: conversationForRun?.(runId) }).map(({ text, kind, pinned }) => ({ text, kind, pinned })) }),
    }),
    memoryTool({
      id: memoryToolIds[1], schema: memoryProposalInput, readOnly: false,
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
