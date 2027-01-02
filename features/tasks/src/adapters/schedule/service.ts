import { bindFeedWatch } from './feed-watch.ts';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { createScheduler, nextOccurrence, runChatRetention, type Job, type JobContext, type JobResult, type RuntimePorts, type Schedule } from '@difm/scheduler';
import { createSqliteSchedulerStore } from '@difm/scheduler/sqlite';
import type { ObservabilityPort, OperationTracker } from '@jini-ai/core/contracts/observability';
import type { ObservabilitySignalSink } from '@jini-ai/core/contracts/observability-module';
import { createSystemClock } from '@jini-ai/platform/system';
import type { TaskService } from '../tasks/service.ts';
import { bindScheduleRecipes } from './recipes/service.ts';
import { bindScheduleProposals } from './proposals.ts';
import { bindScheduledPrompt, scheduledSkill, templateFor, type ScheduledEngine } from './run-prompt.ts';
import { bindScheduleWatch, initializeWatchStorage } from './watch.ts';
import { upgradeDesktopSchedules } from './upgrades.ts';
import { equivalentSchedule } from './equivalent.ts';
import { bindScheduleApprovals } from './approvals.ts';

import { fastApiId, feedWatchJobInput, redactSecrets, type ChatFailureReporter } from '@difm/contracts';
import { chatRetentionInput, reminderInput, scheduledPromptInput, watchInput, type DesktopScheduleInput,
  type DesktopSchedule, type ScheduleContext, type ScheduleEngine } from '@difm/contracts';
import type { BackgroundPreferences } from '@difm/contracts';
import type { ScheduleChat, ScheduleDeliveryPort, ScheduleTrashPort, PublicWeb } from './ports.ts';
import type { TaskPlugins, TaskPluginCall } from '../../core/ports.ts';
type Ports = {
  db: DatabaseSync; trash: ScheduleTrashPort; chats: ScheduleChat; historyReady: Promise<unknown>; tasks: TaskService;
  notifyApproval?: (runId: string) => void;
  recipeToolAvailable?: (plugin: string, tool: string) => boolean;
  packages: TaskPlugins; call: TaskPluginCall; runEngine: ScheduledEngine;
  skills?: Parameters<typeof bindScheduledPrompt>[0]['skills'];
  createDocument?: Parameters<typeof bindScheduledPrompt>[0]['createDocument'];
  engines: () => ScheduleEngine[];
  changed: () => void; report?: ChatFailureReporter; jobSignals?: ObservabilitySignalSink; observability?: ObservabilityPort;
  createDelivery: () => ScheduleDeliveryPort; deliveryTargets: () => ScheduleContext['deliveryTargets'];
  /** For approval cards. */
  channelName?: (id: string) => string | undefined; locale?: () => string;
  readWeb: PublicWeb; feedReader?: PublicWeb;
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
  const { items, baseline, commit, posts } = await watch.read({ input, context });
  context.check();
  return { summary: baseline ? 'Watch baseline saved.' : items.length ? 'Changes saved in the run log.' : 'No new entries or changes.',
    deliveryText: redactSecrets({ input: items.join('\n') }), deliveryPosts: posts, commit: () => {
      for (const text of items) recordText({ context, text: redactSecrets({ input: text }) });
      commit();
    } };
}

function bindJobs({ chats, historyReady, tasks, runEngine, watch, feedWatch, approvals, skills, createDocument, report }: Ports & { watch: ReturnType<typeof bindScheduleWatch>; feedWatch: ReturnType<typeof bindFeedWatch>;
  approvals: ReturnType<typeof bindScheduleApprovals> }) {
  const agent = bindScheduledPrompt({ tasks, runEngine, watch, skills, createDocument, approvals });
  const run = async ({ job, context: original }: { job: Job; context: JobContext }): Promise<JobResult> => {
    const context = { ...original, record: ({ text }: { text: string }) => original.record({ text: redactSecrets({ input: text }) }) };
    if (job.handler === 'reminder') {
      const { text } = reminderInput.parse(job.input);
      return { summary: 'Reminder due.', deliveryText: redactSecrets({ input: text }), commit: () => recordText({ context, text: redactSecrets({ input: text }) }) };
    }
    if (job.kind === 'agent' && job.handler === 'run-prompt') {
      return agent({ input: scheduledPromptInput.parse(job.input), context });
    }
    if (job.kind === 'model-free' && job.handler === 'watch-feed') return feedWatch.run({ input: feedWatchJobInput.parse(job.input), context });
    if (job.kind === 'model-free' && job.handler === 'watch-url') {
      return runWatch({ watch, input: watchInput.parse(job.input), context });
    }
    if (job.kind !== 'model-free' || job.handler !== 'chat-retention') throw new Error('This job handler is unavailable.');
    await historyReady;
    context.check();
    const { thresholdBytes } = chatRetentionInput.parse(job.input);
    const retention = chats.retention(context.runId);
    return runChatRetention({ thresholdBytes, chats: retention, context,
      yieldControl: () => new Promise((resolve) => { setImmediate(resolve); }) });
  };
  return async (input: Parameters<typeof run>[0]) => {
    try { return await run(input); }
    catch (error) {
      if (!input.context.signal.aborted) report?.({ operation: 'schedule.run_job', error });
      throw error;
    }
  };
}

function validateScheduledEngine({ engine, model, enabled, engines }: {
  engine?: string; model?: string; enabled: boolean; engines: Ports['engines'];
}) {
  const selected = engines().find(({ id }) => id === engine);
  if ((enabled || engine) && !selected) throw new Error('Choose an available engine.');
  if (engine === fastApiId && !selected?.models?.some(({ id }) => id === model)) throw new Error('Choose a preset with a saved API key.');
}

function validateScheduleJob({ input, tasks, watch, engines, skills, createDocument }: Pick<Ports, 'tasks' | 'engines' | 'skills' | 'createDocument'> & {
  input: DesktopScheduleInput; watch: ReturnType<typeof bindScheduleWatch>;
}) {
  if (input.job.handler === 'watch-url') watch.validate(input.job.input);
  if (input.job.handler !== 'run-prompt') return;
  const { templateId, artifactKind, engine, model, watch: source, skill, documentTitle } = input.job.input;
  if (skill && input.enabled) scheduledSkill(skills, skill);
  if (documentTitle && !createDocument) throw new Error('Office document output is unavailable.');
  validateScheduledEngine({ engine, model, enabled: input.enabled, engines });
  if (source) watch.validate(source);
  templateFor({ tasks, templateId, artifactKind });
}

function bindScheduleTrash({ db, trash, changed, remove, purge }: Pick<Ports, 'db' | 'trash' | 'changed'> & { remove: (input: { id: string }) => void; purge: (id: string) => void }) {
  const resumePaused = db.prepare("UPDATE scheduler_schedules SET deleted = 0, input = json_set(input, '$.enabled', json('false')) WHERE id = ?");
  const running = db.prepare("SELECT 1 FROM scheduler_runs WHERE schedule_id = ? AND status = 'running'");
  const removeRunEntries = db.prepare('DELETE FROM scheduler_run_entries WHERE run_id IN (SELECT id FROM scheduler_runs WHERE schedule_id = ?)');
  const removeRuns = db.prepare('DELETE FROM scheduler_runs WHERE schedule_id = ?');
  const removeLatest = db.prepare('DELETE FROM scheduler_watch_snapshot WHERE schedule_id = ?');
  const removeSeen = db.prepare('DELETE FROM scheduler_watch_seen WHERE schedule_id = ?');
  const removeUpgrade = db.prepare('DELETE FROM scheduler_input_upgrades WHERE id = ?');
  trash.register({
    title: "json_extract(input, '$.name')", kind: "'Schedule'", changed,
    remove: (id) => { remove({ id }); },
    restore: (id) => { resumePaused.run(id); },
    beforePurge: (id) => {
      if (running.get(id)) throw new Error('Wait for the schedule run to finish before purging it.');
      removeRunEntries.run(id);
      removeRuns.run(id);
      removeLatest.run(id);
      removeSeen.run(id);
      removeUpgrade.run(id);
      purge(id);
    },
  });
  const legacy = db.prepare(`SELECT id FROM scheduler_schedules WHERE deleted = 1 AND ${trash.live}`);
  trash.importDeleted((legacy.all() as { id: string }[]).map(({ id }) => id));
}

function bindScheduleWorkspace({ tasks, chats, historyReady, deliveryTargets, background, engines, changed, readers, skills }: Ports & {
  readers: () => ScheduleContext['readers'];
}) {
  /** `actor` decides whether template titles arrive as the person or the assistant sees them. */
  const context = async (actor: 'user' | 'agent'): Promise<ScheduleContext> => {
    await historyReady;
    const types = new Map(tasks.types.list().filter(({ enabled }) => enabled).map((type) => [type.id, type]));
    const templates = tasks.list({}).flatMap(({ id, title, typeId }) => {
      const type = types.get(typeId);
      const seen = actor === 'agent' ? tasks.forAssistant({ id, title }) : { title };
      return type ? [{ id, ...seen, type: type.name, artifacts: type.artifacts }] : [];
    });
    return { templates, deliveryTargets: deliveryTargets(), background: background?.read(),
      skills: skills?.list().filter(({ key, archived }) => key.startsWith('learned:') && !archived).map(({ name }) => ({ name })),
      engines: engines(), readers: readers(), chats: [...await chats.pinning.list({})] };
  };
  const pin = async ({ id, pinned }: { id: string; pinned: boolean }) => {
    await historyReady;
    if (!await chats.pinning.setPinned({ id, pinned })) throw new Error('This chat is unavailable.');
    changed();
  };
  const saveBackground = (input: Pick<BackgroundPreferences, 'keepRunning' | 'startAtLogin'>) => {
    if (!background) throw new Error('Background preferences are available in the desktop app.');
    background.save(input);
    changed();
    return background.read();
  };
  return { context, pin, readBackground: background?.read, saveBackground };
}

function bindScheduleCreation(scheduler: ReturnType<typeof createScheduler>, save: (required: { id?: string; input: DesktopScheduleInput }) => Schedule) {
  const equivalent = (input: DesktopScheduleInput) => equivalentSchedule(scheduler.list(), input);
  const create = ({ input }: { input: DesktopScheduleInput }) => {
    const match = equivalent(input);
    if (match && JSON.stringify(match.input) === JSON.stringify(input)) return match.schedule;
    return save({ input, id: match?.id });
  };
  return { create, equivalent };
}

function bindScheduleSave(scheduler: ReturnType<typeof createScheduler>, validate: (request: { input: DesktopScheduleInput }) => void,
  approvals: ReturnType<typeof bindScheduleApprovals>) {
  return (required: { id?: string; input: DesktopScheduleInput }) => {
    validate(required);
    const existing = required.id ? scheduler.list().find(({ id }) => id === required.id) as DesktopSchedule | undefined : undefined;
    const requested = required.input.job;
    const prior = existing?.job;
    const job = requested.handler === 'run-prompt' && prior?.handler === 'run-prompt'
      ? { ...requested, input: { ...requested.input, browserAccess: requested.input.browserAccess ?? prior.input.browserAccess } }
      : requested;
    const input = { ...required.input, job, severity: required.input.severity ?? existing?.severity };
    const saved = scheduler.save({ ...required, input });
    // A grant ends with the job or the delivery target it was given for.
    if (existing) approvals.carry(existing.id, existing, saved as DesktopSchedule);
    return saved;
  };
}

export type DesktopSchedules = Omit<ReturnType<typeof createScheduler>, 'save' | 'pause' | 'history'> &
  ReturnType<typeof bindScheduleWorkspace> & ReturnType<typeof bindScheduleCreation> & {
    save(input: { id?: string; input: DesktopScheduleInput }): Schedule;
    pause: ReturnType<typeof createScheduler>['pause'];
    history(input: Parameters<ReturnType<typeof createScheduler>['history']>[0]): import('@difm/contracts').ScheduleHistory[];
    recipes: ReturnType<typeof bindScheduleRecipes>;
    proposals: ReturnType<typeof bindScheduleProposals>;
    moveToTrash: ScheduleTrashPort['move'];
    report?: ChatFailureReporter;
    deliveryTargets: Ports['deliveryTargets'];
    approvals: ReturnType<typeof bindScheduleApprovals>;
    channelName?: Ports['channelName'];
    locale?: Ports['locale'];
    deliveryRevision: ScheduleDeliveryPort['revision'];
    deliveryPreview: ScheduleDeliveryPort['preview'];
    retryDelivery: ScheduleDeliveryPort['retry'];
    readFeed: ReturnType<typeof bindFeedWatch>['read'];
    primeFeed: ReturnType<typeof bindFeedWatch>['prime'];
  };

function jobOutcome(status: Exclude<Schedule['lastStatus'], null | 'skipped'>) {
  if (status === 'limited') return { state: 'canceled', outcome: 'cancelled', errorCode: 'limited', failed: false } as const;
  const failed = status === 'failed';
  return { state: status, outcome: status, failed, errorCode: failed ? 'schedule.run_job' : null };
}

function observeScheduledRuns({ jobSignals, observability, report }: Ports, execute: RuntimePorts['run']) {
  // Admission and settlement bracket the whole job, including work that fails during commit.
  const active = new Map<string, OperationTracker>();
  const start = () => observability?.trackOperation({ name: 'schedule.run_job' });
  const observeRun: RuntimePorts['observeRun'] = ({ run, handler }) => {
    const { id, status, startedAt, finishedAt } = run;
    if (status === 'skipped') return;
    const tracker = status === 'running' ? start() : active.get(id);
    const { state, outcome, failed, errorCode } = jobOutcome(status);
    jobSignals?.record({ kind: 'job_run', at: finishedAt ?? startedAt, jobId: id, name: handler,
      queue: 'schedule', state, attempt: 1, maxAttempts: null,
      enqueuedAt: run.slotAt, startedAt, endedAt: finishedAt, errorCode, traceId: tracker?.traceIds?.()?.traceId });
    if (!tracker) return;
    if (status === 'running') active.set(id, tracker);
    else {
      active.delete(id);
      tracker.end({ outcome, failed });
    }
  };
  const run: RuntimePorts['run'] = (input) => {
    const tracker = active.get(input.context.runId);
    return tracker ? tracker.run(() => execute(input)) : execute(input);
  };
  const reportError: RuntimePorts['reportError'] = ({ error, runId }) => {
    const record = () => report?.({ operation: 'schedule.settle', error });
    const tracker = runId && active.get(runId);
    if (tracker) tracker.run(record);
    else record();
  };
  return { observeRun, run, reportError };
}

export function createDesktopSchedules(ports: Ports): DesktopSchedules {
  const { db, tasks, trash } = ports;
  const changed = bindNotifications({ publish: ports.changed });
  const { nowMs: now } = createSystemClock();
  initializeWatchStorage({ db });
  upgradeDesktopSchedules({ db, packages: ports.packages });
  const feedWatch = bindFeedWatch(db, ports.packages, ports.feedReader ?? ports.readWeb);
  const watch = bindScheduleWatch({ ...ports, read: ports.readWeb, feed: feedWatch });
  const delivery = ports.createDelivery();
  const approvals = bindScheduleApprovals({ db, now, changed, notifyApproval: ports.notifyApproval,
    find: (id): DesktopSchedule | undefined => scheduler.list().find((item) => item.id === id) as DesktopSchedule | undefined });
  const scheduler = createScheduler({ ports: {
    store: createSqliteSchedulerStore({ db }), now, newId: randomUUID, changed,
    ...observeScheduledRuns(ports, bindJobs({ ...ports, watch, feedWatch, approvals })),
    settle: ({ run, schedule, result }) => {
      const desktop = schedule as DesktopSchedule;
      const route = desktop.delivery;
      const label = route?.kind === 'channel'
        ? ports.packages.list().find(({ id }) => route.id === id)?.name ?? route.id
        : 'Desktop notification';
      delivery.record({ run, schedule: desktop, text: result?.deliveryText, posts: result?.deliveryPosts, label });
    },
    after: ({ ms, fire }) => { const timer = setTimeout(fire, ms); timer.unref(); return () => clearTimeout(timer); },
  } });
  bindScheduleTrash({ db, trash, changed, remove: scheduler.remove, purge: approvals.purge });
  const validate = ({ input }: { input: DesktopScheduleInput }) => {
    nextOccurrence({ ...input, after: now() });
    validateScheduleJob({ input, tasks, watch, engines: ports.engines, skills: ports.skills, createDocument: ports.createDocument });
    const route = input.delivery;
    if (input.enabled && route?.kind === 'channel' && !ports.deliveryTargets().some(({ id, pairingId }) => id === route.id && pairingId === route.pairingId)) {
      throw new Error('Choose a paired delivery channel.');
    }
  };
  const save = bindScheduleSave(scheduler, validate, approvals);
  const creation = bindScheduleCreation(scheduler, save);
  const proposals: ReturnType<typeof bindScheduleProposals> = bindScheduleProposals({ now, newId: randomUUID, changed, validate, save: creation.create,
    validateConfirmation: (proposal) => recipes.validate(proposal) });
  const recipes = bindScheduleRecipes({ packages: ports.packages, proposals, now, hasTool: ports.recipeToolAvailable,
    defaultEngine: () => ports.engines().find(({ id }) => id !== fastApiId)?.id });
  const workspace = bindScheduleWorkspace({ ...ports, changed, readers: watch.readers });
  const pause = ({ id, paused }: { id: string; paused: boolean }) => {
    const schedule = scheduler.list().find((item) => item.id === id);
    if (!paused && schedule) validate({ input: { ...schedule, enabled: true } as DesktopScheduleInput });
    return scheduler.pause({ id, paused });
  };
  const history = (input: Parameters<typeof scheduler.history>[0]) => scheduler.history(input).map((run) => ({ ...run, delivery: delivery.status(run) }));
  return { ...scheduler, ...workspace, ...creation, moveToTrash: trash.move, report: ports.report, save, approvals, proposals, recipes, pause, history, deliveryTargets: ports.deliveryTargets, channelName: ports.channelName, locale: ports.locale,
    retryDelivery: delivery.retry, deliveryRevision: delivery.revision, deliveryPreview: delivery.preview, readFeed: feedWatch.read, primeFeed: feedWatch.prime };
}
