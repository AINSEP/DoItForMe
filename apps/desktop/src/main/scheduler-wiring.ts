import { bindFeedWatch } from './scheduler/feed-watch.ts';
import { isFeedWatch, registerWatchCommands } from './scheduler/watch-commands.ts';
import { feedWatchJobInput } from '../contracts/watches.ts';
import { liveRecord, type TrashService } from './trash/service.ts';
import { registerTrashTable } from './trash/sql.ts';
import { jsonOutput, command } from './commands/actions.ts';
import { userCall, type DesktopCommands, type DesktopRegistry } from './commands/service.ts';
import { fastApiId } from '../contracts/fast-api.ts';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { createScheduler, nextOccurrence, runChatRetention, type Job, type JobContext, type JobResult, type Schedule } from '@difm/scheduler';
import { createSqliteSchedulerStore } from '@difm/scheduler/sqlite';
import { redactError, redactSecrets } from '../contracts/redaction.ts';
import { createSystemClock } from '@jini-ai/platform/system';
import { scheduleAction, scheduleChannel, scheduleInput, chatRetentionInput, reminderInput, scheduledPromptInput, watchInput, type DesktopScheduleInput, type DesktopSchedule, type BackgroundPreferences, type ScheduleContext, type ScheduleEngine } from '../contracts/schedules.ts';
import { bindScheduleDelivery } from './scheduler/delivery.ts';
import type { createDesktopNotifications } from './notifications-wiring.ts';
import type { ChatDatabasePorts } from './chat-database.ts';
import type { TaskService } from './tasks/service.ts';
import { bindChatRetention } from './scheduler/chat-retention.ts';
import { bindScheduleProposals } from './scheduler/proposals.ts';
import { bindScheduledPrompt, scheduledSkill, templateFor, type ScheduledEngine } from './scheduler/run-prompt.ts';
import { bindScheduleWatch, initializeWatchStorage } from './scheduler/watch.ts';
import { upgradeDesktopSchedules } from './scheduler/upgrades.ts';
import { equivalentSchedule } from './scheduler/equivalent.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { LocalPluginMcp } from './plugins/local-mcp.ts';

type Ports = {
  db: DatabaseSync; trash: TrashService; chats: ChatDatabasePorts; historyReady: Promise<unknown>; tasks: TaskService;
  packages: PluginPackages; call: LocalPluginMcp; runEngine: ScheduledEngine;
  skills?: Parameters<typeof bindScheduledPrompt>[0]['skills'];
  createDocument?: Parameters<typeof bindScheduledPrompt>[0]['createDocument'];
  engines: () => ScheduleEngine[];
  protectedChat: () => string | undefined; changed: () => void;
  notifications: ReturnType<typeof createDesktopNotifications>; deliveryTargets: () => ScheduleContext['deliveryTargets'];
  feedReader?: Parameters<typeof bindFeedWatch>[2];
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
    deliveryText: redactSecrets({ input: items.join('\n') }), commit: () => {
      for (const text of items) recordText({ context, text: redactSecrets({ input: text }) });
      commit();
    } };
}

function bindJobs({ chats, historyReady, tasks, protectedChat, runEngine, watch, feedWatch, trash, skills, createDocument }: Ports & { watch: ReturnType<typeof bindScheduleWatch>; feedWatch: ReturnType<typeof bindFeedWatch> }) {
  const agent = bindScheduledPrompt({ tasks, runEngine, watch, skills, createDocument });
  return async ({ job, context: original }: { job: Job; context: JobContext }): Promise<JobResult> => {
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
    const retention = bindChatRetention({ db: chats.db, protectedChat, trash, runId: context.runId });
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

function bindScheduleTrash({ db, trash, changed, remove }: Pick<Ports, 'db' | 'trash' | 'changed'> & { remove: (input: { id: string }) => void }) {
  const resumePaused = db.prepare("UPDATE scheduler_schedules SET deleted = 0, input = json_set(input, '$.enabled', json('false')) WHERE id = ?");
  const running = db.prepare("SELECT 1 FROM scheduler_runs WHERE schedule_id = ? AND status = 'running'");
  const removeRunEntries = db.prepare('DELETE FROM scheduler_run_entries WHERE run_id IN (SELECT id FROM scheduler_runs WHERE schedule_id = ?)');
  const removeRuns = db.prepare('DELETE FROM scheduler_runs WHERE schedule_id = ?');
  const removeLatest = db.prepare('DELETE FROM scheduler_watch_snapshot WHERE schedule_id = ?');
  const removeSeen = db.prepare('DELETE FROM scheduler_watch_seen WHERE schedule_id = ?');
  const removeUpgrade = db.prepare('DELETE FROM scheduler_input_upgrades WHERE id = ?');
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
      removeUpgrade.run(id);
    },
  });
  const legacy = db.prepare(`SELECT id FROM scheduler_schedules WHERE deleted = 1 AND ${liveRecord('schedule', 'scheduler_schedules.id')}`);
  trash.move('schedule', (legacy.all() as { id: string }[]).map(({ id }) => id), { actor: 'system', turn: 'Legacy Trash migration' });
}

function bindScheduleWorkspace({ tasks, chats, historyReady, deliveryTargets, background, engines, changed, readers, skills }: Ports & {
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

export function createDesktopSchedules(ports: Ports) {
  const { db, tasks, trash } = ports;
  const changed = bindNotifications({ publish: ports.changed });
  const { nowMs: now } = createSystemClock();
  initializeWatchStorage({ db });
  upgradeDesktopSchedules({ db, packages: ports.packages });
  const watch = bindScheduleWatch(ports);
  const feedWatch = bindFeedWatch(db, ports.packages, ports.feedReader);
  const delivery = bindScheduleDelivery({ db, notifications: ports.notifications });
  const scheduler = createScheduler({ ports: {
    store: createSqliteSchedulerStore({ db }), now, newId: randomUUID, run: bindJobs({ ...ports, watch, feedWatch }), changed,
    settle: ({ run, schedule, result }) => {
      const desktop = schedule as DesktopSchedule;
      const route = desktop.delivery;
      const label = route?.kind === 'channel'
        ? ports.packages.list().find(({ id }) => route.id === id)?.name ?? route.id
        : 'Desktop notification';
      delivery.record({ run, schedule: desktop, text: result?.deliveryText, posts: result?.deliveryPosts, label });
    },
    after: ({ ms, fire }) => { const timer = setTimeout(fire, ms); timer.unref(); return () => clearTimeout(timer); },
    reportError: ({ error }) => console.error('[difm] Schedule settlement failed', redactError(error)),
  } });
  bindScheduleTrash({ db, trash, changed, remove: scheduler.remove });
  const validate = ({ input }: { input: DesktopScheduleInput }) => {
    nextOccurrence({ ...input, after: now() });
    validateScheduleJob({ input, tasks, watch, engines: ports.engines, skills: ports.skills, createDocument: ports.createDocument });
    const route = input.delivery;
    if (input.enabled && route?.kind === 'channel' && !ports.deliveryTargets().some(({ id, pairingId }) => id === route.id && pairingId === route.pairingId)) {
      throw new Error('Choose a paired delivery channel.');
    }
  };
  const save = (required: { id?: string; input: DesktopScheduleInput }) => {
    validate(required);
    const existing = required.id ? scheduler.list().find(({ id }) => id === required.id) as DesktopSchedule | undefined : undefined;
    const input = { ...required.input, severity: required.input.severity ?? existing?.severity };
    return scheduler.save({ ...required, input });
  };
  const creation = bindScheduleCreation(scheduler, save);
  const proposals = bindScheduleProposals({ now, newId: randomUUID, changed, validate, save: creation.create });
  const workspace = bindScheduleWorkspace({ ...ports, changed, readers: watch.readers });
  const pause = ({ id, paused }: { id: string; paused: boolean }) => {
    const schedule = scheduler.list().find((item) => item.id === id);
    if (!paused && schedule) validate({ input: { ...schedule, enabled: true } as DesktopScheduleInput });
    return scheduler.pause({ id, paused });
  };
  const history = (input: Parameters<typeof scheduler.history>[0]) => scheduler.history(input).map((run) => ({ ...run, delivery: delivery.status(run) }));
  return { ...scheduler, ...workspace, ...creation, trash: ports.trash, save, proposals, pause, history, deliveryTargets: ports.deliveryTargets,
    retryDelivery: delivery.retry, readFeed: feedWatch.read, primeFeed: feedWatch.prime };
}

type Schedules = ReturnType<typeof createDesktopSchedules>;

function registerScheduleReads(registry: DesktopRegistry, schedules: Schedules) {
  const [list, context, , , , , , , , , , history] = scheduleAction.options;
  registry.register(command({ output: jsonOutput, id: 'schedule.overview', description: 'List schedules and pending proposals. Use limit and offset to page through schedules.', input: list.omit({ action: true }), risk: 'read',
    apply: ({ offset = 0, limit }, caller) => {
      const all = (schedules.list() as DesktopSchedule[]).filter((schedule) => caller.actor !== 'user' || !isFeedWatch(schedule));
      return { schedules: all.slice(offset, limit === undefined ? undefined : offset + limit), total: all.length, proposals: schedules.proposals.list() };
    } }));
  registry.register(command({ output: jsonOutput, id: 'schedule.context', description: 'List available engines, schedule templates, readers, delivery routes, desktop background preferences, and the user\'s IANA timeZone (use it as the timezone of new schedules).',
    input: context.omit({ action: true }), risk: 'read', background: true,
    apply: async (_input, caller) => {
      const { chats, ...options } = await schedules.context();
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return caller.actor === 'user' ? { ...options, chats, timeZone } : { ...options, timeZone };
    } }));
  registry.register(command({ output: jsonOutput, id: 'schedule.history', description: 'Read the latest 31 runs and their cursors, newest first, from one or all schedules. Optional input: id (schedule id, from schedule.overview) and before (run cursor, for the next older page). There is no name or limit field.',
    input: history.omit({ action: true }), risk: 'read', background: true,
    apply: (request) => schedules.history({ ...request, limit: 31 }) }));
}

function registerScheduleNavigation({ registry, navigate }: DesktopCommands, schedules: Schedules) {
  const openRun = scheduleAction.options[12];
  registry.register(command({ output: jsonOutput, id: 'schedule.openRun', description: 'Open a specific schedule run by its cursor from schedule.history.',
    input: openRun.omit({ action: true }),
    risk: 'local-reversible', background: true, apply: ({ cursor }, caller) => {
      const [run] = schedules.history({ before: cursor + 1, limit: 1 });
      if (run?.cursor !== cursor) throw new Error('This schedule run is unavailable.');
      const page = 'schedules?run=' + cursor;
      if (caller.actor === 'agent') navigate({ page });
      return { path: '#/' + page, run };
    } }));
}

const reminderCreate = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  text: reminderInput.shape.text,
  at: z.union([z.number().int().min(1).max(8_640_000_000_000_000), z.iso.datetime({ offset: true })]),
  severity: scheduleInput.shape.severity,
});
const scheduleCreate = z.union([z.strictObject({ input: z.strictObject({ ...scheduleInput.shape, timezone: scheduleInput.shape.timezone.optional() }) }), reminderCreate]);

function scheduleToSave(request: z.output<typeof scheduleCreate>, timeZone?: string) {
  const timezone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  if ('input' in request) return scheduleInput.parse({ ...request.input, timezone: request.input.timezone ?? timezone });
  return scheduleInput.parse({
    name: request.name ?? request.text.slice(0, 120), timezone, severity: request.severity,
    timing: { kind: 'once', at: typeof request.at === 'number' ? request.at : Date.parse(request.at) },
    job: { kind: 'model-free', handler: 'reminder', input: { text: request.text } },
    delivery: { kind: 'desktop' }, enabled: true, catchUp: true, limits: { timeMs: 30_000, tokens: 0, costMicros: 0 },
  });
}

function registerScheduleChanges(registry: DesktopRegistry, schedules: Schedules) {
  const [, , pin, save, confirm, dismiss, pause, run, remove, retry] = scheduleAction.options;
  const revision = ({ id }: { id?: string }) => JSON.stringify(schedules.list().find((item) => item.id === id) ?? null);
  registry.register(command({ output: jsonOutput, id: 'schedule.create', description: 'Save a new schedule or update a matching one with owner approval. First find existing schedules with schedule.overview and use schedule.update when you have the ID. For a desktop reminder pass text and at (ISO date-time with offset or epoch milliseconds). For recurring prompts use input with timing, job and limits from schedule.context. Use job.input.skill for a user-approved skill from skill.learned and job.input.documentTitle to save the output as an Office Doc. Prompt jobs need a total token budget, including input context and engine overhead. If the user gives no budget, allow 80000 tokens for Codex prompt runs. Time zone defaults to the workspace. Optionally set notification severity to critical, high, normal or low.',
    approvalCopy: { title: 'Save a schedule', summary: 'Save this schedule with the timing, job and delivery shown below.', actionVerb: 'Save schedule' },
    input: scheduleCreate, example: { text: 'Water the herbs', at: '2030-05-12T09:00:00-07:00' },
    risk: 'external', riskFor: (request) => !('input' in request) || request.input.job.kind === 'model-free' ? 'destructive' : 'external',
    revision: (request, { timeZone }) => JSON.stringify(schedules.equivalent(scheduleToSave(request, timeZone))?.schedule ?? null),
    approvalDetails: (request, { timeZone }) => {
      const input = scheduleToSave(request, timeZone);
      const existing = schedules.equivalent(input);
      return existing ? { id: existing.id, input } : { input };
    },
    background: true, apply: (request, { timeZone }) => schedules.create({ input: scheduleToSave(request, timeZone) }) }));
  registry.register(command({ output: jsonOutput, id: 'schedule.update', description: 'Change an existing schedule. To detach a skill, remove only job.input.skill and preserve the prompt, timing, output and other settings. Pass severity in input to set its notification severity, or omit it to keep the current setting.',
    approvalCopy: { title: 'Change the schedule', summary: 'Save these changes to the existing schedule.', actionVerb: 'Save changes' }, risk: 'external', revision,
    input: save.omit({ action: true }).required({ id: true }), background: true, apply: schedules.save }));
  registry.register(command({ output: jsonOutput, id: 'schedule.setPaused', description: 'Pause or resume a schedule.',
    approvalCopy: { title: 'Resume the schedule', summary: 'Allow this schedule to run again.', actionVerb: 'Resume schedule' },
    input: pause.omit({ action: true }), risk: 'external', riskFor: ({ paused }) => paused ? 'local-reversible' : 'external',
    revision, background: true, apply: schedules.pause }));
  registry.register(command({ output: jsonOutput, id: 'schedule.run', description: 'Run an existing schedule now. Pass wait true to wait for its settled output, for example when the user asks to generate and save a document now. Do not start another run while this one is running.',
    approvalCopy: { title: 'Run the schedule now', summary: 'Start one run of this schedule immediately.', actionVerb: 'Run now' }, input: run.omit({ action: true }).extend({ wait: z.boolean().optional() }),
    risk: 'external', revision, apply: async ({ id, wait }) => {
      const started = schedules.runNow({ id });
      if (!started || !wait) return started;
      await schedules.waitForRun({ id });
      return schedules.history({ id, limit: 1 }).find((entry) => entry.id === started.id) ?? started;
    } }));
  registry.register(command({ output: jsonOutput, id: 'schedule.delete', description: 'Move a schedule and its run history to Trash.', input: remove.omit({ action: true }),
    risk: 'local-reversible', background: true, apply: ({ id }, caller) => {
      if (!schedules.list().some((item) => item.id === id)) throw new Error('This schedule is unavailable.');
      schedules.trash.move('schedule', [id], caller);
    } }));
  registry.register(command({ output: jsonOutput, id: 'schedule.pin', description: 'Pin or unpin a chat from the schedule settings.', input: pin.omit({ action: true }),
    risk: 'local-reversible', background: true, apply: schedules.pin }));
  registry.register(command({ output: jsonOutput, id: 'schedule.confirm', description: 'Confirm a previously reviewed schedule proposal.',
    input: confirm.extend({ input: scheduleInput }), risk: 'local-reversible', uiOnly: true,
    apply: (request) => schedules.proposals.confirm(request) }));
  registry.register(command({ output: jsonOutput, id: 'schedule.retryDelivery', description: 'Retry the original delivery of a saved schedule run.',
    input: retry.omit({ action: true }), risk: 'external', uiOnly: true, apply: schedules.retryDelivery }));
  registry.register(command({ output: jsonOutput, id: 'schedule.dismiss', description: 'Dismiss a pending schedule proposal.', input: dismiss,
    risk: 'local-reversible', uiOnly: true, apply: schedules.proposals.dismiss }));
}

export function registerScheduleIpc({ ipcMain, schedules, assertSender, commands }: {
  ipcMain: Pick<IpcMain, 'handle'>; schedules: Schedules; commands: DesktopCommands; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { registry } = commands;
  registerWatchCommands(registry, schedules);
  registerScheduleReads(registry, schedules);
  registerScheduleNavigation(commands, schedules);
  registerScheduleChanges(registry, schedules);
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
    if (action === 'list') return registry.invoke('schedule.overview', input, caller);
    if (action === 'dismiss') return registry.invoke('schedule.dismiss', request, caller);
    if (action === 'save') return registry.invoke(request.id ? 'schedule.update' : 'schedule.create', request.id ? input : { input: request.input }, caller);
    const changes = { 'retry-delivery': 'retryDelivery', 'open-run': 'openRun', pause: 'setPaused' } as const;
    return registry.invoke('schedule.' + (action in changes ? changes[action as keyof typeof changes] : action), input, caller);
  });
}
