import type { ApprovalCopy, ApprovalPreview, HumanStep, Risk } from '@difm/commands';
import { z } from 'zod';
import { jsonResult } from './legacy.ts';
import { command, userCall, type CommandCaller, type DesktopRegistry } from './service.ts';

export const emptyInput = z.strictObject({});

type Action<I extends z.ZodType> = {
  id: string; description: string; input: I; risk: Risk;
  apply: (input: z.output<I>, caller: CommandCaller) => unknown;
  riskFor?: (input: z.output<I>, caller: CommandCaller) => Risk;
  approvalDetails?: (input: z.output<I>, caller: CommandCaller) => unknown;
  revision?: (input: z.output<I>, caller: CommandCaller) => string;
  approvalCopy?: ApprovalCopy;
  approval?: (input: z.output<I>, caller: CommandCaller) => ApprovalPreview;
  uiOnly?: boolean; humanStep?: HumanStep; example?: z.input<I>; background?: boolean;
};

export function defineAction<I extends z.ZodType>(spec: Action<I>) {
  return command({
    ...spec, output: z.json(),
    apply: async (input, caller) => {
      if (spec.uiOnly && caller.actor !== 'user') throw new Error('This action requires the user.');
      return jsonResult(await spec.apply(input, caller));
    },
  });
}

export function registerAction<I extends z.ZodType>(registry: DesktopRegistry, spec: Action<I>) {
  registry.register(defineAction(spec));
  return (input: z.input<I>) => registry.invoke(spec.id, input, userCall());
}

/** Native renderer operations may return binary data or use a platform file picker. */
export function registerNativeAction<I extends z.ZodType>(registry: Pick<DesktopRegistry, 'register'>, spec: {
  id: string; description: string; input: I; risk: Risk;
  apply: (input: z.output<I>) => unknown;
  inputSchema?: Record<string, unknown>;
  humanStep?: HumanStep;
}) {
  registry.register(command({ ...spec, output: z.unknown(), outputSchema: {}, uiOnly: true }));
}
