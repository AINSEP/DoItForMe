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
    id: 'work.setBrowserAccess', approvalCopy: { title: 'Change browser access?', summary: 'Sets how much this task or schedule may do in the browser.', actionVerb: 'Save browser access' }, risk: 'external', input, output: input, requiresRendererApproval: true,
    description: 'Set the saved browser-access level (`read-only`, `full`, or `none`) on an existing task or prompt schedule after owner approval.\nUse when: granting, changing, or revoking browser access for a specific task (get ID from task.get) or prompt schedule (get ID from schedule.overview).\nDon\'t use when: changing global Settings → How the AI can act or Claude in Chrome preferences (use action.settings) or checking live browser connections (use browser.ainsep_status).\nArguments: `kind` ("task" or "schedule"), `id` (task or schedule UUID), and `browserAccess` ("read-only" | "full" | "none"; the owner can also pick the level directly in the approval card).\nReturns: `{ kind, id, browserAccess }` reflecting the applied browser access level.\nSide effects: updates `browserAccess` on the target task or prompt schedule (external risk, requiresRendererApproval); sign-in, payments, and passwords remain human-only.\nFails when: CommandRefusal(\'INPUT\') if the task/schedule does not exist or the schedule\'s handler is not `run-prompt`; CommandApprovalError if declined/cancelled; CommandRefusal(\'CHANGED\') if the task or schedule changed before apply; CommandRefusal(\'BUSY\') during undo.\nKeywords: set browser access, allow browser on task, schedule browser permission. Example requests: "give my weekly report schedule read-only browser access"; "turn off browser access for this task".',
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
