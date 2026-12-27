import { CommandPreflightRefusal, defineCommand, jsonOutput, type Command, type CommandRegistry } from '@difm/commands';
import { chatRun, type InteractiveApprovalCaller, type WorkspaceContext } from '@difm/contracts';
import { z } from 'zod';

export type TaskCommandCaller = InteractiveApprovalCaller & { timeZone?: string; chatScope?: { workspace?: WorkspaceContext; openPage?: (page: string) => void } };
export type TaskCommandSink<C extends TaskCommandCaller = TaskCommandCaller> = Pick<CommandRegistry<C>, 'register'>;
export type TaskCommand<C extends TaskCommandCaller = TaskCommandCaller> = Command<C>;
export const command = defineCommand<TaskCommandCaller>();
export const emptyInput = z.strictObject({});
export { chatRun, jsonOutput };

export class TaskCommandRefusal extends CommandPreflightRefusal {
  readonly code: 'SOURCE_REQUIRED' | 'DESKTOP_REQUIRED' | 'LOGIN_UNAVAILABLE';
  constructor(code: TaskCommandRefusal['code']) {
    super(code);
    this.code = code;
  }
}

export function scopedRecordCommand<S extends z.ZodType>({ id, description, input, risk, run }: {
  id: string; description: string; input: S; risk: 'read' | 'local-reversible' | 'bulk';
  run: (input: { data: z.output<S>; runId: string; signal: AbortSignal }) => unknown;
}) {
  return command({ id, description, input, inputSchema: z.toJSONSchema(input, { io: 'input' }), risk, output: jsonOutput,
    apply: async (data, caller) => {
      const { runId, signal } = chatRun(caller);
      return await run({ data, runId, signal });
    },
  });
}
