import { registerAction } from './commands/actions.ts';
import { userCall, type DesktopRegistry } from './commands/service.ts';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { createScheduler, nextOccurrence, runChatRetention, type Job, type JobContext } from '@difm/scheduler';
import { createSqliteSchedulerStore, migrateScheduler } from '@difm/scheduler/sqlite';
import { redactSecrets } from '@jini-ai/core';
import { createSystemClock } from '@jini-ai/platform/system';
import { scheduleAction, scheduleChannel, scheduleInput, chatRetentionInput, scheduledAgentInput, type DesktopScheduleInput } from '../contracts/schedules.ts';
import type { ChatDatabasePorts } from './chat-database.ts';
import type { TaskService } from './tasks/service.ts';
import { bindChatRetention } from './scheduler/chat-retention.ts';
import { bindJobBoard } from './scheduler/job-board.ts';
import { bindScheduleProposals } from './scheduler/proposals.ts';
import { bindScheduledTask, templateFor } from './scheduler/task-template.ts';

type Ports = {
  db: DatabaseSync; chats: ChatDatabasePorts; historyReady: Promise<unknown>; tasks: TaskService;
  protectedChat: () => string | undefined; changed: () => void;
};

function bindNotifications({ publish }: { publish: () => void }) {
  let pending: ReturnType<typeof setTimeout> | undefined;
  return () => {
    if (pending) return;
    pending = setTimeout(() => { pending = undefined; publish(); }, 100);
    pending.unref();
  };
}

function bindJobs({ db, chats, historyReady, tasks, protectedChat }: Ports) {
  const agent = bindScheduledTask({ tasks, board: bindJobBoard({ db, fetch }), fetch });
  let retention: ReturnType<typeof bindChatRetention> | undefined;
  return async ({ job, context: original }: { job: Job; context: JobContext }) => {
    const context = { ...original, record: ({ text }: { text: string }) => original.record({ text: redactSecrets({ input: text }) }) };
    if (job.kind === 'agent' && job.handler === 'task-template') {
      return agent({ input: scheduledAgentInput.parse(job.input), context });
    }
    if (job.kind !== 'model-free' || job.handler !== 'chat-retention') throw new Error('This job handler is unavailable.');
    await historyReady;
    context.check();
    const { thresholdBytes } = chatRetentionInput.parse(job.input);
    retention ??= bindChatRetention({ db: chats.db, protectedChat });
    return runChatRetention({ thresholdBytes, chats: retention, context,
      yieldControl: () => new Promise((resolve) => { setImmediate(resolve); }) });
  };
}

export function createDesktopSchedules(ports: Ports) {
  const { db, tasks, chats, historyReady } = ports;
  const changed = bindNotifications({ publish: ports.changed });
  const { nowMs: now } = createSystemClock();
  migrateScheduler({ db });
  const scheduler = createScheduler({ ports: {
    store: createSqliteSchedulerStore({ db }), now, newId: randomUUID, run: bindJobs(ports), changed,
    after: ({ ms, fire }) => { const timer = setTimeout(fire, ms); timer.unref(); return () => clearTimeout(timer); },
    reportError: ({ error }) => console.error('[difm] Schedule settlement failed', error),
  } });
  const validate = ({ input }: { input: DesktopScheduleInput }) => {
    nextOccurrence({ ...input, after: now() });
    if (input.job.kind === 'agent') templateFor({ tasks, templateId: input.job.input.templateId });
  };
  const save = (required: { id?: string; input: DesktopScheduleInput }) => {
    validate(required);
    return scheduler.save(required);
  };
  const proposals = bindScheduleProposals({ now, newId: randomUUID, changed, validate, save });
  const context = async () => {
    await historyReady;
    const types = new Map(tasks.types.list().filter(({ enabled }) => enabled).map(({ id, name }) => [id, name]));
    const templates = tasks.list({}).filter(({ typeId }) => types.has(typeId))
      .map(({ id, title, typeId }) => ({ id, title, type: types.get(typeId) ?? typeId }));
    return { templates, chats: await chats.pinning.list() };
  };
  const pin = async ({ id, pinned }: { id: string; pinned: boolean }) => {
    await historyReady;
    if (!await chats.pinning.setPinned({ id, pinned })) throw new Error('This chat is unavailable.');
    changed();
  };
  return { ...scheduler, save, proposals, context, pin };
}

type Schedules = ReturnType<typeof createDesktopSchedules>;

function registerScheduleReads(registry: DesktopRegistry, schedules: Schedules) {
  const [list, context, , , , , , , , history] = scheduleAction.options;
  registerAction(registry, { id: 'schedule.overview', description: 'List schedules and pending proposals.', input: list, risk: 'read',
    apply: () => ({ schedules: schedules.list(), proposals: schedules.proposals.list() }) });
  registerAction(registry, { id: 'schedule.context', description: 'List available schedule templates and pinned chat metadata.',
    input: context, risk: 'read', apply: schedules.context });
  registerAction(registry, { id: 'schedule.history', description: 'Read recent runs from one or all schedules.', input: history, risk: 'read',
    apply: (request) => schedules.history({ ...request, limit: 31 }) });
}

function registerScheduleChanges(registry: DesktopRegistry, schedules: Schedules) {
  const [, , pin, save, confirm, dismiss, pause, run, remove] = scheduleAction.options;
  const revision = ({ id }: { id?: string }) => JSON.stringify(schedules.list().find((item) => item.id === id) ?? null);
  registerAction(registry, { id: 'schedule.create', description: 'Create a schedule that will run while DIFM is open.',
    input: save.omit({ action: true, id: true }), risk: 'external', riskFor: ({ input }) => input.job.kind === 'model-free' ? 'destructive' : 'external',
    apply: schedules.save });
  registerAction(registry, { id: 'schedule.update', description: 'Change an existing schedule.', risk: 'external', revision,
    input: save.omit({ action: true }).required({ id: true }), apply: schedules.save });
  registerAction(registry, { id: 'schedule.setPaused', description: 'Pause or resume a schedule.',
    input: pause.omit({ action: true }), risk: 'external', riskFor: ({ paused }) => paused ? 'local-reversible' : 'external',
    revision, apply: schedules.pause });
  registerAction(registry, { id: 'schedule.run', description: 'Run an existing schedule now.', input: run.omit({ action: true }),
    risk: 'external', revision, apply: schedules.runNow });
  registerAction(registry, { id: 'schedule.delete', description: 'Delete an existing schedule.', input: remove.omit({ action: true }),
    risk: 'destructive', revision, apply: schedules.remove });
  registerAction(registry, { id: 'schedule.pin', description: 'Pin or unpin a chat from the schedule settings.', input: pin.omit({ action: true }),
    risk: 'local-reversible', apply: schedules.pin });
  registerAction(registry, { id: 'schedule.confirm', description: 'Confirm a previously reviewed schedule proposal.',
    input: confirm.extend({ input: scheduleInput }), risk: 'external', uiOnly: true,
    revision: ({ id }) => JSON.stringify(schedules.proposals.list().find((item) => item.id === id) ?? null),
    apply: (request) => schedules.proposals.confirm(request) });
  registerAction(registry, { id: 'schedule.dismiss', description: 'Dismiss a pending schedule proposal.', input: dismiss,
    risk: 'local-reversible', uiOnly: true, apply: schedules.proposals.dismiss });
}

export function registerScheduleIpc({ ipcMain, schedules, assertSender, registry }: {
  ipcMain: Pick<IpcMain, 'handle'>; schedules: Schedules; registry: DesktopRegistry; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  registerScheduleReads(registry, schedules);
  registerScheduleChanges(registry, schedules);
  const names = { list: 'overview', context: 'context', history: 'history', confirm: 'confirm', dismiss: 'dismiss' } as const;
  ipcMain.handle(scheduleChannel, (event, raw: unknown) => {
    assertSender({ event });
    const request = scheduleAction.parse(raw);
    const caller = userCall();
    if (request.action === 'confirm') {
      const proposal = schedules.proposals.list().find(({ id }) => id === request.id);
      if (!proposal) throw new Error('This schedule proposal expired.');
      return registry.invoke('schedule.confirm', { ...request, input: proposal.input }, caller);
    }
    const { action, ...input } = request;
    if (action in names) return registry.invoke('schedule.' + names[action as keyof typeof names], request, caller);
    if (action === 'save') return registry.invoke(request.id ? 'schedule.update' : 'schedule.create', request.id ? input : { input: request.input }, caller);
    return registry.invoke('schedule.' + (action === 'pause' ? 'setPaused' : action), input, caller);
  });
}
