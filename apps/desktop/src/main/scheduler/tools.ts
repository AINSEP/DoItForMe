import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { scheduleInput } from '../../contracts/schedules.ts';
import type { createDesktopSchedules } from '../scheduler-wiring.ts';

function scheduleTool<S extends z.ZodType>({ id, description, schema, readOnly, run }: {
  id: string; description: string; schema: S; readOnly: boolean; run: (input: z.output<S>) => unknown;
}): ToolRegistration {
  return {
    descriptor: { id, description, readOnly, inputSchema: z.toJSONSchema(schema) },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input }) => {
      const parsed = schema.safeParse(input);
      if (!parsed.success) throw new ToolInputError({ message: parsed.error.issues[0]?.message ?? 'Invalid schedule input.' });
      try { return run(parsed.data); }
      catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'The schedule operation failed.' }); }
    },
  };
}

export function bindScheduleTools({ schedules }: { schedules: ReturnType<typeof createDesktopSchedules> }) {
  return [
    scheduleTool({ id: 'schedule_create', description: 'Propose a typed schedule. The user confirms the exact configuration in Work → Schedules. For reminders use job.kind model-free, job.handler reminder, zero tokens and a delivery route. Use a recurring timing or timing.kind once with an epoch timestamp in milliseconds. Set catchUp only when requested. Call schedule_list to find paired routes.',
      schema: scheduleInput, readOnly: false, run: (input) => schedules.proposals.propose({ input }) }),
    scheduleTool({ id: 'schedule_list', description: 'List schedules with their editable input, last result, next run and pause state. Continue with nextOffset when present. Schedules operate while the desktop app is running.',
      schema: z.strictObject({ offset: z.number().int().nonnegative().optional(), limit: z.number().int().min(1).max(100).optional() }),
      readOnly: true, run: ({ offset = 0, limit = 50 }) => {
        const all = schedules.list();
        return {
          schedules: all.slice(offset, offset + limit).map(({ id, nextRunAt, lastRunAt, lastStatus, lastSummary, ...input }) =>
            ({ ...input, id, nextRunAt, lastRunAt, lastStatus, lastSummary, job: input.job.handler, input })),
          deliveryTargets: schedules.deliveryTargets(),
          nextOffset: offset + limit < all.length ? offset + limit : null,
        };
      } }),
    scheduleTool({ id: 'schedule_pause', description: 'Pause an existing schedule. An active run can finish; future occurrences are suspended.',
      schema: z.strictObject({ id: z.uuid() }), readOnly: false, run: ({ id }) => {
        schedules.pause({ id, paused: true });
        return { id, paused: true };
      } }),
  ];
}
