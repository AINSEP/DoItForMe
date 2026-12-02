import { liveRecord, type TrashService } from './trash/service.ts';
import { registerTrashTable } from './trash/sql.ts';
import { registerAction } from './commands/actions.ts';
import { userCall, type DesktopRegistry } from './commands/service.ts';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { createScheduler, nextOccurrence, runChatRetention, type Job, type JobContext } from '@difm/scheduler';
import { createSqliteSchedulerStore, migrateScheduler } from '@difm/scheduler/sqlite';
import { redactSecrets } from '@jini-ai/core';
import { createSystemClock } from '@jini-ai/platform/system';
import { scheduleAction, scheduleChannel, scheduleInput, chatRetentionInput, scheduledPromptInput, watchInput, type DesktopScheduleInput } from '../contracts/schedules.ts';
import type { ChatDatabasePorts } from './chat-database.ts';
import type { TaskService } from './tasks/service.ts';
import { bindChatRetention } from './scheduler/chat-retention.ts';
import { bindScheduleProposals } from './scheduler/proposals.ts';
import { bindScheduledPrompt, templateFor, type ScheduledEngine } from './scheduler/run-prompt.ts';
import { bindScheduleWatch, initializeWatchStorage } from './scheduler/watch.ts';
import { upgradeDesktopSchedules } from './scheduler/upgrades.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { LocalPluginMcp } from './plugins/local-mcp.ts';

type Ports = {
  db: DatabaseSync; trash: TrashService; chats: ChatDatabasePorts; historyReady: Promise<unknown>; tasks: TaskService;
  packages: PluginPackages; call: LocalPluginMcp; runEngine: ScheduledEngine;
  engines: () => { id: string; name: string }[];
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

function bindJobs({ chats, historyReady, tasks, protectedChat, runEngine, watch, trash }: Ports & { watch: ReturnType<typeof bindScheduleWatch> }) {
  const agent = bindScheduledPrompt({ tasks, runEngine, watch });
  return async ({ job, context: original }: { job: Job; context: JobContext }) => {
    const context = { ...original, record: ({ text }: { text: string }) => original.record({ text: redactSecrets({ input: text }) }) };
    if (job.kind === 'agent' && job.handler === 'run-prompt') {
      return agent({ input: scheduledPromptInput.parse(job.input), context });
    }
    if (job.kind === 'model-free' && job.handler === 'watch-url') {
      const { items, commit } = await watch.read({ input: watchInput.parse(job.input), context });
      context.check();
      for (const text of items) context.record({ text });
      commit();
      return { summary: items.length ? 'Changes saved in the run log.' : 'No new entries or changes.' };
    }
    if (job.kind !== 'model-free' || job.handler !== 'chat-retention') throw new Error('This job handler is unavailable.');
    await historyReady;
    context.check();
    const { thresholdBytes } = chatRetentionInput.parse(job.input);
    const retention = bindChatRetention({ db: chats.db, protectedChat, trash, runId: context.runId });
    return runChatRetention({ thresholdBytes, chats: retention, context,
      yieldControl: () => new Promise((resolve) => { setImmediate(resolve); }) });
  };
}

function validateScheduleJob({ input, tasks, watch, engines }: Pick<Ports, 'tasks' | 'engines'> & {
  input: DesktopScheduleInput; watch: ReturnType<typeof bindScheduleWatch>;
}) {
  if (input.job.handler === 'watch-url') watch.validate(input.job.input);
  if (input.job.handler !== 'run-prompt') return;
  const { templateId, artifactKind, engine, watch: source } = input.job.input;
  if ((input.enabled || engine) && !engines().some(({ id }) => id === engine)) throw new Error('Choose an available engine.');
  if (source) watch.validate(source);
  templateFor({ tasks, templateId, artifactKind });
}

function bindScheduleTrash({ db, trash, changed, remove }: Pick<Ports, 'db' | 'trash' | 'changed'> & { remove: (input: { id: string }) => void }) {
  const resumePaused = db.prepare("UPDATE scheduler_schedules SET deleted = 0, input = json_set(input, '$.enabled', json('false')) WHERE id = ?");
  const running = db.prepare("SELECT 1 FROM scheduler_runs WHERE schedule_id = ? AND status = 'running'");
  const removeRunEntries = db.prepare('DELETE FROM scheduler_run_entries WHERE run_id IN (SELECT id FROM scheduler_runs WHERE schedule_id = ?)');
  const removeRuns = db.prepare('DELETE FROM scheduler_runs WHERE schedule_id = ?');
  const removeLatest = db.prepare('DELETE FROM scheduler_watch_latest WHERE schedule_id = ?');
  const removeSeen = db.prepare('DELETE FROM scheduler_watch_seen WHERE schedule_id = ?');
  registerTrashTable(trash, 'schedule', db, 'scheduler_schedules', {
    title: "json_extract(input, '$.name')", kind: "'Schedule'", changed,
    remove: (id) => { remove({ id }); },
    restore: (id) => { resumePaused.run(id); },
    beforePurge: (id) => {
      if (running.get(id)) throw new Error('Wait for the schedule run to finish before purging it.');
      removeRunEntries.run(id);
      removeRuns.run(id);
      removeLatest.run(id);
      removeSeen.run(id);
    },
  });
  const legacy = db.prepare(`SELECT id FROM scheduler_schedules WHERE deleted = 1 AND ${liveRecord('schedule', 'scheduler_schedules.id')}`);
  trash.move('schedule', (legacy.all() as { id: string }[]).map(({ id }) => id), { actor: 'system', turn: 'Legacy Trash migration' });
}

export function createDesktopSchedules(ports: Ports) {
  const { db, tasks, chats, historyReady, trash } = ports;
  const changed = bindNotifications({ publish: ports.changed });
  const { nowMs: now } = createSystemClock();
  migrateScheduler({ db });
  initializeWatchStorage({ db });
  upgradeDesktopSchedules({ db, packages: ports.packages });
  const watch = bindScheduleWatch(ports);
  const scheduler = createScheduler({ ports: {
    store: createSqliteSchedulerStore({ db }), now, newId: randomUUID, run: bindJobs({ ...ports, watch }), changed,
    after: ({ ms, fire }) => { const timer = setTimeout(fire, ms); timer.unref(); return () => clearTimeout(timer); },
    reportError: ({ error }) => console.error('[difm] Schedule settlement failed', error),
  } });
  bindScheduleTrash({ db, trash, changed, remove: scheduler.remove });
  const validate = ({ input }: { input: DesktopScheduleInput }) => {
    nextOccurrence({ ...input, after: now() });
    validateScheduleJob({ input, tasks, watch, engines: ports.engines });
  };
  const save = (required: { id?: string; input: DesktopScheduleInput }) => {
    validate(required);
    return scheduler.save(required);
  };
  const proposals = bindScheduleProposals({ now, newId: randomUUID, changed, validate, save });
  const context = async () => {
    await historyReady;
    const types = new Map(tasks.types.list().filter(({ enabled }) => enabled).map((type) => [type.id, type]));
    const templates = tasks.list({}).filter(({ typeId }) => types.has(typeId))
      .map(({ id, title, typeId }) => ({ id, title, type: types.get(typeId)!.name, artifacts: types.get(typeId)!.artifacts }));
    return { templates, engines: ports.engines(), readers: watch.readers(), chats: await chats.pinning.list({}) };
  };
  const pin = async ({ id, pinned }: { id: string; pinned: boolean }) => {
    await historyReady;
    if (!await chats.pinning.setPinned({ id, pinned })) throw new Error('This chat is unavailable.');
    changed();
  };
  const pause = ({ id, paused }: { id: string; paused: boolean }) => {
    const schedule = scheduler.list().find((item) => item.id === id);
    if (!paused && schedule) validate({ input: { ...schedule, enabled: true } as DesktopScheduleInput });
    return scheduler.pause({ id, paused });
  };
  return { ...scheduler, trash, save, proposals, context, pin, pause };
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
  registerAction(registry, { id: 'schedule.delete', description: 'Move a schedule and its run history to Trash.', input: remove.omit({ action: true }),
    risk: 'local-reversible', apply: ({ id }, caller) => {
      if (!schedules.list().some((item) => item.id === id)) throw new Error('This schedule is unavailable.');
      schedules.trash.move('schedule', [id], caller);
    } });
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
