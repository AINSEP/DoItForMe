import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { createScheduler, nextOccurrence, runChatRetention, type Job, type JobContext, type JobResult } from '@difm/scheduler';
import { createSqliteSchedulerStore } from '@difm/scheduler/sqlite';
import { redactSecrets } from '@jini-ai/core';
import { createSystemClock } from '@jini-ai/platform/system';
import { scheduleAction, scheduleChannel, chatRetentionInput, reminderInput, scheduledPromptInput, watchInput, type DesktopScheduleInput, type DesktopSchedule, type BackgroundPreferences, type ScheduleContext } from '../contracts/schedules.ts';
import { bindScheduleDelivery } from './scheduler/delivery.ts';
import type { createDesktopNotifications } from './notifications-wiring.ts';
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
  engines: () => { id: string; name: string }[];
  protectedChat: () => string | undefined; changed: () => void;
  notifications: ReturnType<typeof createDesktopNotifications>; deliveryTargets: () => ScheduleContext['deliveryTargets'];
  background?: { read: () => BackgroundPreferences; save: (input: Pick<BackgroundPreferences, 'keepRunning' | 'startAtLogin'>) => void };
};

function bindNotifications({ publish }: { publish: () => void }) {
  let pending: ReturnType<typeof setTimeout> | undefined;
  return () => {
    if (pending) return;
    pending = setTimeout(() => { pending = undefined; publish(); }, 100);
    pending.unref();
  };
}

function recordText({ context, text }: { context: JobContext; text: string }) {
  for (let offset = 0; offset < text.length; offset += 500) context.record({ text: text.slice(offset, offset + 500) });
}

async function runWatch({ watch, input, context }: {
  watch: ReturnType<typeof bindScheduleWatch>; input: ReturnType<typeof watchInput.parse>; context: JobContext;
}): Promise<JobResult> {
  const { items, baseline, commit } = await watch.read({ input, context });
  context.check();
  return { summary: baseline ? 'Watch baseline saved.' : items.length ? 'Changes saved in the run log.' : 'No new entries or changes.',
    deliveryText: items.join('\n'), commit: () => {
      for (const text of items) recordText({ context, text: redactSecrets({ input: text }) });
      commit();
    } };
}

function bindJobs({ chats, historyReady, tasks, protectedChat, runEngine, watch }: Ports & { watch: ReturnType<typeof bindScheduleWatch> }) {
  const agent = bindScheduledPrompt({ tasks, runEngine, watch });
  let retention: ReturnType<typeof bindChatRetention> | undefined;
  return async ({ job, context: original }: { job: Job; context: JobContext }): Promise<JobResult> => {
    const context = { ...original, record: ({ text }: { text: string }) => original.record({ text: redactSecrets({ input: text }) }) };
    if (job.handler === 'reminder') {
      const { text } = reminderInput.parse(job.input);
      return { summary: 'Reminder due.', deliveryText: text, commit: () => recordText({ context, text: redactSecrets({ input: text }) }) };
    }
    if (job.kind === 'agent' && job.handler === 'run-prompt') {
      return agent({ input: scheduledPromptInput.parse(job.input), context });
    }
    if (job.kind === 'model-free' && job.handler === 'watch-url') {
      return runWatch({ watch, input: watchInput.parse(job.input), context });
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

function bindScheduleWorkspace({ tasks, chats, historyReady, deliveryTargets, background, engines, changed, readers }: Ports & {
  readers: () => ScheduleContext['readers'];
}) {
  const context = async (): Promise<ScheduleContext> => {
    await historyReady;
    const types = new Map(tasks.types.list().filter(({ enabled }) => enabled).map((type) => [type.id, type]));
    const templates = tasks.list({}).flatMap(({ id, title, typeId }) => {
      const type = types.get(typeId);
      return type ? [{ id, title, type: type.name, artifacts: type.artifacts }] : [];
    });
    return { templates, deliveryTargets: deliveryTargets(), background: background?.read(),
      engines: engines(), readers: readers(), chats: await chats.pinning.list() };
  };
  const pin = async ({ id, pinned }: { id: string; pinned: boolean }) => {
    await historyReady;
    if (!await chats.pinning.setPinned({ id, pinned })) throw new Error('This chat is unavailable.');
    changed();
  };
  return { context, pin };
}

export function createDesktopSchedules(ports: Ports) {
  const { db, tasks } = ports;
  const changed = bindNotifications({ publish: ports.changed });
  const { nowMs: now } = createSystemClock();
  initializeWatchStorage({ db });
  upgradeDesktopSchedules({ db, packages: ports.packages });
  const watch = bindScheduleWatch(ports);
  const delivery = bindScheduleDelivery({ db, notifications: ports.notifications });
  const scheduler = createScheduler({ ports: {
    store: createSqliteSchedulerStore({ db }), now, newId: randomUUID, run: bindJobs({ ...ports, watch }), changed,
    settle: ({ run, schedule, result }) => {
      const desktop = schedule as DesktopSchedule;
      const route = desktop.delivery;
      const label = route?.kind === 'channel'
        ? ports.packages.list().find(({ id }) => route.id === id)?.name ?? route.id
        : 'Desktop notification';
      delivery.record({ run, schedule: desktop, text: result?.deliveryText, label });
    },
    after: ({ ms, fire }) => { const timer = setTimeout(fire, ms); timer.unref(); return () => clearTimeout(timer); },
    reportError: ({ error }) => console.error('[difm] Schedule settlement failed', error),
  } });
  const validate = ({ input }: { input: DesktopScheduleInput }) => {
    nextOccurrence({ ...input, after: now() });
    validateScheduleJob({ input, tasks, watch, engines: ports.engines });
    const route = input.delivery;
    if (input.enabled && route?.kind === 'channel' && !ports.deliveryTargets().some(({ id, pairingId }) => id === route.id && pairingId === route.pairingId)) {
      throw new Error('Choose a paired delivery channel.');
    }
  };
  const save = (required: { id?: string; input: DesktopScheduleInput }) => {
    validate(required);
    return scheduler.save(required);
  };
  const proposals = bindScheduleProposals({ now, newId: randomUUID, changed, validate, save });
  const workspace = bindScheduleWorkspace({ ...ports, changed, readers: watch.readers });
  const pause = ({ id, paused }: { id: string; paused: boolean }) => {
    const schedule = scheduler.list().find((item) => item.id === id);
    if (!paused && schedule) validate({ input: { ...schedule, enabled: true } as DesktopScheduleInput });
    return scheduler.pause({ id, paused });
  };
  const history = (input: Parameters<typeof scheduler.history>[0]) => scheduler.history(input).map((run) => ({ ...run, delivery: delivery.status(run) }));
  const saveBackground = (input: Pick<BackgroundPreferences, 'keepRunning' | 'startAtLogin'>) => {
    if (!ports.background) throw new Error('Background preferences are available in the desktop app.');
    ports.background.save(input);
    changed();
  };
  return { ...scheduler, ...workspace, save, proposals, pause, history, deliveryTargets: ports.deliveryTargets, retryDelivery: delivery.retry, saveBackground };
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
      case 'retry-delivery': return schedules.retryDelivery(request);
      case 'background': return schedules.saveBackground(request);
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
