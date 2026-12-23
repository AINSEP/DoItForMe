import { defineCommand, jsonOutput, type ApprovalBinding, type ApprovalPreview, type Caller, type recordedInverse, type Risk } from '@difm/commands';
import { z } from 'zod';

export type ChatRun<C extends Caller> = (caller: C) => { runId: string; signal: AbortSignal };

export function scopedOfficeCommand<C extends Caller>(requireChat: ChatRun<C>) {
  const command = defineCommand<C>();
  return <S extends z.ZodType>({ id, description, input, risk, example, inverse, run, ...review }: {
    id: string; description: string; input: S; risk: 'read' | 'local-reversible' | 'bulk'; example?: z.input<S>;
    inverse?: typeof recordedInverse;
    riskFor?: (data: z.output<S>, caller: C) => Risk;
    approvalBinding?: ApprovalBinding<C>;
    approval?: (data: z.output<S>, caller: C) => ApprovalPreview;
    run: (input: { data: z.output<S>; runId: string; signal: AbortSignal }) => unknown;
  }) => {
    // Zod includes the actual prefix constraint as a standard JSON Schema pattern.
    const inputSchema = { ...z.toJSONSchema(input, { io: 'input' }), ...(example === undefined ? {} : { examples: [example] }) };
    return command({ id, description, input, inputSchema, example, risk, inverse, output: jsonOutput, ...review,
      apply: (data, caller) => {
        const { runId, signal } = requireChat(caller);
        return run({ data, runId, signal });
      },
    });
  };
}
