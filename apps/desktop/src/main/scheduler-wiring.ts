import { fastApiId } from '../contracts/fast-api.ts';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { createScheduler, nextOccurrence, runChatRetention, type Job, type JobContext } from '@difm/scheduler';
import { createSqliteSchedulerStore, migrateScheduler } from '@difm/scheduler/sqlite';
import { redactSecrets } from '@jini-ai/core';
import { createSystemClock } from '@jini-ai/platform/system';
import { scheduleAction, scheduleChannel, chatRetentionInput, scheduledPromptInput, watchInput, type DesktopScheduleInput, type ScheduleEngine } from '../contracts/schedules.ts';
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
  db: DatabaseSync; chats: ChatDatabasePorts; historyReady: Promise<unknown>; tasks: TaskService;
  packages: PluginPackages; call: LocalPluginMcp; runEngine: ScheduledEngine;
  engines: () => ScheduleEngine[];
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

function bindJobs({ chats, historyReady, tasks, protectedChat, runEngine, watch }: Ports & { watch: ReturnType<typeof bindScheduleWatch> }) {
  const agent = bindScheduledPrompt({ tasks, runEngine, watch });
  let retention: ReturnType<typeof bindChatRetention> | undefined;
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
    retention ??= bindChatRetention({ db: chats.db, protectedChat });
    return runChatRetention({ thresholdBytes, chats: retention, context,
      yieldControl: () => new Promise((resolve) => { setImmediate(resolve); }) });
  };
}

function validateScheduledEngine({ engine, model, enabled, engines }: {
  engine?: string; model?: string; enabled: boolean; engines: Ports['engines'];
}) {
  const selected = engines().find(({ id }) => id === engine);
  if ((enabled || engine) && !selected) throw new Error('Choose an available engine.');
  if (engine === fastApiId && !selected?.models?.some(({ id }) => id === model)) throw new Error('Choose a preset with a saved API key.');
}

function validateScheduleJob({ input, tasks, watch, engines }: Pick<Ports, 'tasks' | 'engines'> & {
  input: DesktopScheduleInput; watch: ReturnType<typeof bindScheduleWatch>;
}) {
  if (input.job.handler === 'watch-url') watch.validate(input.job.input);
  if (input.job.handler !== 'run-prompt') return;
  const { templateId, artifactKind, engine, model, watch: source } = input.job.input;
  validateScheduledEngine({ engine, model, enabled: input.enabled, engines });
  if (source) watch.validate(source);
  templateFor({ tasks, templateId, artifactKind });
}

export function createDesktopSchedules(ports: Ports) {
  const { db, tasks, chats, historyReady } = ports;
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
    return { templates, engines: ports.engines(), readers: watch.readers(), chats: await chats.pinning.list() };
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
  return { ...scheduler, save, proposals, context, pin, pause };
}

function readSchedules({ schedules, request }: {
  schedules: ReturnType<typeof createDesktopSchedules>;
  request: Extract<ReturnType<typeof scheduleAction.parse>, { action: 'list' | 'context' | 'history' }>;
}) {
  if (request.action === 'list') return { schedules: schedules.list(), proposals: schedules.proposals.list() };
  if (request.action === 'context') return schedules.context();
  return schedules.history({ ...request, limit: 31 });
}

export function registerScheduleIpc({ ipcMain, schedules, assertSender }: {
  ipcMain: Pick<IpcMain, 'handle'>; schedules: ReturnType<typeof createDesktopSchedules>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  ipcMain.handle(scheduleChannel, (event, raw: unknown) => {
    assertSender({ event });
    const request = scheduleAction.parse(raw);
    switch (request.action) {
      case 'pin': return schedules.pin(request);
      case 'save': return schedules.save(request);
      case 'confirm': return schedules.proposals.confirm(request);
      case 'dismiss': return schedules.proposals.dismiss(request);
      case 'pause': return schedules.pause(request);
      case 'run': return schedules.runNow(request);
      case 'delete': return schedules.remove(request);
      default: return readSchedules({ schedules, request });
    }
  });
}
