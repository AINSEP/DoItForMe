import { MemoryInputError, type Memory } from '@difm/memory';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { memoryDraftInput, memorySearchInput } from './schemas.ts';
import { memoryToolIds } from './run.ts';

function memoryTool<S extends z.ZodType>({ id, description, schema, readOnly, run }: {
  id: typeof memoryToolIds[number]; description: string; schema: S; readOnly: boolean;
  run: (input: { data: z.output<S>; runId: string }) => unknown;
}): ToolRegistration {
  return {
    descriptor: { id, description, readOnly, inputSchema: z.toJSONSchema(schema) },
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
      id: memoryToolIds[1], schema: memoryDraftInput, readOnly: false,
      description: 'Suggest one lasting fact, preference, or instruction for user review in Memory. Use concise, self-contained text.',
      run: ({ data, runId }) => {
        const result = memory.propose({ draft: { ...data, conversationId: conversationForRun?.(runId) }, runId });
        if (result.status === 'pending') changed();
        return result;
      },
    }),
  ];
}
