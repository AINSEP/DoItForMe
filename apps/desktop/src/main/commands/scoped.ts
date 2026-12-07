import { defineCommand, type Caller } from '@difm/commands';
import { ToolInputError, type ToolExecutionContext, type ToolExecutionOptions } from '@jini-ai/core';

import { jsonOutput, type recordedInverse } from './output.ts';
import { z } from 'zod';

export { jsonOutput };

export type ToolCaller = Caller & {
  tool?: { context: ToolExecutionContext; options?: ToolExecutionOptions };
};

// Run-bound domain commands need the calling run, not the desktop transport or services.
export const command = defineCommand<ToolCaller>();

export { chatRun } from '@difm/contracts';
import { chatRun } from '@difm/contracts';

export function scopedRecordCommand<S extends z.ZodType>({ id, description, input, risk, example, inverse, run }: {
  id: string; description: string; input: S; risk: 'read' | 'local-reversible' | 'bulk'; example?: z.input<S>;
  inverse?: typeof recordedInverse;
  run: (input: { data: z.output<S>; runId: string; signal: AbortSignal }) => unknown;
}) {
  // Zod includes the actual prefix constraint as a standard JSON Schema pattern.
  const inputSchema = { ...z.toJSONSchema(input, { io: 'input' }), ...(example === undefined ? {} : { examples: [example] }) };
  return command({ id, description, input, inputSchema, example, risk, inverse, output: jsonOutput,
    apply: async (data, caller) => {
      const { runId, signal } = chatRun(caller);
      try { return await run({ data, runId, signal }); }
      catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'The operation failed.' }); }
    },
  });
}
