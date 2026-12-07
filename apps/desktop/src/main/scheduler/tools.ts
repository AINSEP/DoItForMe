import { chatRun, command, jsonOutput } from '../commands/scoped.ts';
import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import { scheduleInput } from '../../contracts/schedules.ts';
import type { createDesktopSchedules } from '../scheduler-wiring.ts';

function scheduleTool<S extends z.ZodType>({ id, description, input, risk, run }: {
  id: string; description: string; input: S; risk: 'read' | 'local-reversible'; run: (input: z.output<S>) => unknown;
}) {
  return command({ id, description, input, inputSchema: z.toJSONSchema(input), risk, background: true, output: jsonOutput,
    apply: (data, caller) => {
      chatRun(caller);
      try { return run(data); }
      catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'The schedule operation failed.' }); }
    },
  });
}

export function bindScheduleTools({ schedules }: { schedules: Pick<ReturnType<typeof createDesktopSchedules>, 'proposals' | 'list' | 'deliveryTargets' | 'pause'> }) {
  return [
    scheduleTool({ id: 'schedule.propose', description: 'Propose a typed schedule. The user confirms the exact configuration in Work → Schedules. For reminders use job.kind model-free, job.handler reminder, zero tokens and a delivery route. Use a recurring timing or timing.kind once with an epoch timestamp in milliseconds. Set catchUp only when requested. Call schedule_list to find paired routes.',
      input: scheduleInput, risk: 'local-reversible', run: (input) => schedules.proposals.propose({ input }) }),
    scheduleTool({ id: 'schedule.list', description: 'List schedules with their editable input, last result, next run and pause state. Continue with nextOffset when present. Schedules operate while the desktop app is running.',
      input: z.strictObject({ offset: z.number().int().nonnegative().optional(), limit: z.number().int().min(1).max(100).optional() }),
      risk: 'read', run: ({ offset = 0, limit = 50 }) => {
        const all = schedules.list();
        return {
          schedules: all.slice(offset, offset + limit).map(({ id, nextRunAt, lastRunAt, lastStatus, lastSummary, ...input }) =>
            ({ ...input, id, nextRunAt, lastRunAt, lastStatus, lastSummary, job: input.job.handler, input })),
          deliveryTargets: schedules.deliveryTargets(),
          nextOffset: offset + limit < all.length ? offset + limit : null,
        };
      } }),
    scheduleTool({ id: 'schedule.pause', description: 'Pause an existing schedule. An active run can finish; future occurrences are suspended.',
      input: z.strictObject({ id: z.uuid() }), risk: 'local-reversible', run: ({ id }) => {
        schedules.pause({ id, paused: true });
        return { id, paused: true };
      } }),
  ];
}
