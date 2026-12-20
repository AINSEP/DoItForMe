import { chatRun, command, jsonOutput } from './shared.ts';
import { z } from 'zod';
import { scheduleInput } from '@difm/contracts';
import type { createDesktopSchedules } from '../adapters/schedule/service.ts';

function scheduleTool<S extends z.ZodType>({ id, description, input, risk, run }: {
  id: string; description: string; input: S; risk: 'read' | 'local-reversible'; run: (input: z.output<S>) => unknown;
}) {
  return command({ id, description, input, inputSchema: z.toJSONSchema(input), risk, background: true, output: jsonOutput,
    apply: (data, caller) => {
      chatRun(caller);
      return run(data);
    },
  });
}

export function bindScheduleTools({ schedules }: { schedules: Pick<ReturnType<typeof createDesktopSchedules>, 'proposals' | 'list' | 'deliveryTargets'> }) {
  return [
    scheduleTool({ id: 'schedule.propose', description: 'Create a pending schedule proposal for the user to review and confirm in Work > Scheduled Jobs.\nUse when: Proposing a typed schedule configuration for review rather than saving it immediately (use schedule.list to find paired delivery routes; reminders use job.kind "model-free", job.handler "reminder", tokens 0, and a delivery route).\nDon\'t use when: Saving a schedule directly (such as a one-time reminder or confirmed schedule) — use schedule.create instead; previewing a built-in recipe — use schedule.previewRecipe instead.\nArguments: Complete scheduleInput object: name, timing (once with epoch ms, cron, hourly, daily, weekdays, or weekly), timezone (IANA string), enabled, catchUp (only true when requested), job, limits (timeMs, tokens, costMicros: 0), optional delivery, and optional severity.\nReturns: Created ScheduleProposal object with its proposal id and proposed input.\nSide effects: Stores an uncommitted pending schedule proposal. Does not activate or run the schedule until confirmed by the user.\nFails when: Throws CommandRefusal with code INPUT on invalid scheduleInput or missing chat run; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: propose schedule, draft recurring job, suggest reminder. Examples: "Draft a weekly schedule proposal for me to review"; "Propose a reminder configuration before turning it on".',
      input: scheduleInput, risk: 'local-reversible', run: ({ recipe: _recipe, ...input }) => schedules.proposals.propose({ input }) }),
    scheduleTool({ id: 'schedule.list', description: 'List saved schedules with their editable input, last run summary, next run time, and paired delivery targets.\nUse when: Paging through schedules in a chat turn to inspect their full input, last status, nextRunAt, or available deliveryTargets before proposing or updating a schedule.\nDon\'t use when: Also needing pending proposals in the same call — use schedule.overview instead; reading historical runs — use schedule.history instead; listing only feed watches — use watch.list instead.\nArguments: Optional offset (non-negative integer, defaults to 0) and limit (integer 1-100, defaults to 50).\nReturns: Object with schedules (array with id, nextRunAt, lastRunAt, lastStatus, lastSummary, job handler, and full input), deliveryTargets, and nextOffset (number or null).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid offset/limit or missing chat run; UNAVAILABLE if disabled.\nKeywords: list scheduled jobs, check next run, paired delivery targets. Examples: "List all my scheduled jobs and when they run next"; "What delivery targets are paired for my schedules?".',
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
  ];
}
