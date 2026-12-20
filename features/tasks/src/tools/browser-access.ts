import { revisionBinding, CommandRefusal } from '@difm/commands';
import { browserAccessInput, defaultBrowserAccess, scheduleInput, type BrowserAccess, type DesktopScheduleInput } from '@difm/contracts';
import { z } from 'zod';
import type { createDesktopSchedules } from '../adapters/schedule/service.ts';
import type { TaskService } from '../adapters/tasks/service.ts';
import { command, type TaskCommandSink } from './shared.ts';

export function scheduleBrowserAccess(input: DesktopScheduleInput, browserAccess: BrowserAccess): DesktopScheduleInput {
  return input.job.handler === 'run-prompt'
    ? { ...input, job: { ...input.job, input: { ...input.job.input, browserAccess } } } : input;
}

const input = z.strictObject({ kind: z.enum(['task', 'schedule']), id: z.uuid(), browserAccess: browserAccessInput });
export function registerWorkBrowserAccess(registry: TaskCommandSink, tasks: TaskService, schedules: ReturnType<typeof createDesktopSchedules>) {
  function target({ kind, id }: z.output<typeof input>) {
    if (kind === 'task') return tasks.detail({ id }).task;
    const schedule = schedules.list().find((entry) => entry.id === id);
    if (!schedule || schedule.job.handler !== 'run-prompt') throw new CommandRefusal('INPUT', 'Choose an existing prompt schedule.');
    return schedule;
  }
  registry.register(command({
    id: 'work.setBrowserAccess', risk: 'external', input, output: input, requiresRendererApproval: true,
    description: 'Set the saved browser access for an existing task (task.get) or prompt schedule (schedule.overview). The owner chooses Read-only, Full access, or None in the approval. Sign-in, payments and passwords stay human-only.',
    example: { kind: 'task', id: '00000000-0000-4000-8000-000000000001', browserAccess: 'read-only' },
    approvalBinding: revisionBinding('1', 'work.setBrowserAccess', input, (request) => JSON.stringify(target(request))),
    selectBrowserAccess: (request, browserAccess) => ({ ...request, browserAccess }),
    approval: (request) => {
      const item = target(request);
      const label = 'title' in item ? item.title : item.name;
      return { title: 'Change browser access', detail: label, confirmLabel: 'Save browser access',
        browserAccess: request.browserAccess ?? defaultBrowserAccess };
    },
    apply: (request, { actor }) => {
      const { id, browserAccess, kind } = request;
      if (kind === 'task') tasks.setBrowserAccess({ id, browserAccess, actor });
      else {
        const current = target(request);
        if (!('job' in current)) throw new CommandRefusal('INPUT');
        // Copy only schedule input, keeping the rest of the reviewed record intact.
        const parsed = scheduleInput.parse(Object.fromEntries(Object.keys(scheduleInput.shape)
          .filter((key) => Object.hasOwn(current, key)).map((key) => [key, current[key as keyof typeof current]])));
        schedules.save({ id, input: scheduleBrowserAccess(parsed, browserAccess) });
      }
      return request;
    },
  }));
}
