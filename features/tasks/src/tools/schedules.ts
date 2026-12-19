import { registerRecipeCatalog } from './recipes.ts';
import { revisionBinding, CommandRefusal } from '@difm/commands';
import { scheduleBrowserAccess } from './browser-access.ts';
import { z } from 'zod';
import { command, jsonOutput, type TaskCommandSink as DesktopRegistry } from './shared.ts';
import type { ApprovalPreview } from '@difm/commands';
import { isFeedWatch, registerWatchCommands } from './watch.ts';
import { defaultBrowserAccess, scheduleAction, scheduleInput, reminderInput, type DesktopSchedule, type DesktopScheduleInput } from '@difm/contracts';
import type { createDesktopSchedules } from '../adapters/schedule/service.ts';

type Ports = { registry: DesktopRegistry; navigate: (input: { page: string }) => void; watchTrashPreview: (title: string) => ApprovalPreview };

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
      if (caller.actor !== 'user') return { ...options, timeZone };
      const recipeTitles = Object.fromEntries((schedules.recipes?.list({ includeDisabled: true }) ?? [])
        .map(({ source, recipe }) => [`${source}/${recipe.id}`, recipe.title]));
      return { ...options, chats, timeZone, recipeTitles };
    } }));
  registry.register(command({ output: jsonOutput, id: 'schedule.history', description: 'Read the latest 31 runs and their cursors, newest first, from one or all schedules. Optional input: id (schedule id, from schedule.overview) and before (run cursor, for the next older page). There is no name or limit field.',
    input: history.omit({ action: true }), risk: 'read', background: true,
    apply: (request) => schedules.history({ ...request, limit: 31 }) }));
}

function registerScheduleNavigation({ registry, navigate }: Pick<Ports, 'registry' | 'navigate'>, schedules: Schedules) {
  const openRun = scheduleAction.options[12];
  registry.register(command({ output: jsonOutput, id: 'schedule.openRun', description: 'Open a specific schedule run by its cursor from schedule.history.',
    input: openRun.omit({ action: true }),
    risk: 'local-reversible', background: true, apply: ({ cursor }, caller) => {
      const [run] = schedules.history({ before: cursor + 1, limit: 1 });
      if (run?.cursor !== cursor) throw new CommandRefusal('INPUT', 'This schedule run is unavailable.');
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
const createTiming = z.union([scheduleInput.shape.timing, scheduleInput.shape.timing.options[0].partial()]).optional()
  .describe('Prompt runs default to once. Supply at in epoch milliseconds for a one-time run. Specify recurring timing only when requested.');
const createScheduleInput = z.strictObject({
  ...scheduleInput.shape, timezone: scheduleInput.shape.timezone.optional(), timing: createTiming,
});
const scheduleCreate = z.union([z.strictObject({ input: createScheduleInput }), reminderCreate]);

function resolveCreateTiming(input: z.output<typeof createScheduleInput>) {
  const { job, timing } = input;
  if (job.handler !== 'run-prompt') return timing;
  if (timing?.kind && timing.kind !== 'once') return timing;
  if (timing?.at === undefined) throw new CommandRefusal('INPUT', 'What local date and time should this prompt run once?');
  return { kind: 'once', at: timing.at };
}

function scheduleToSave(request: z.output<typeof scheduleCreate>, timeZone?: string) {
  const timezone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  if ('input' in request) {
    if (request.input.recipe) throw new CommandRefusal('INPUT', 'Use schedule.previewRecipe and schedule.createFromRecipe for recipes.');
    return scheduleInput.parse({ ...request.input, timing: resolveCreateTiming(request.input), timezone: request.input.timezone ?? timezone });
  }
  return scheduleInput.parse({
    name: request.name ?? request.text.slice(0, 120), timezone, severity: request.severity,
    timing: { kind: 'once', at: typeof request.at === 'number' ? request.at : Date.parse(request.at) },
    job: { kind: 'model-free', handler: 'reminder', input: { text: request.text } },
    delivery: { kind: 'desktop' }, enabled: true, catchUp: true, limits: { timeMs: 30_000, tokens: 0, costMicros: 0 },
  });
}

// Saving a job cannot grant wider browser access. The separate access command owns that choice.
function checkScheduleAccess({ input, previous }: { input: DesktopScheduleInput; previous: DesktopScheduleInput | undefined }) {
  if (input.job.handler !== 'run-prompt') return;
  const prior = previous?.job.handler === 'run-prompt' ? previous.job.input.browserAccess ?? defaultBrowserAccess : defaultBrowserAccess;
  const next = input.job.input.browserAccess ?? prior;
  if (next !== prior && (next === 'full' || prior === 'none')) {
    throw new CommandRefusal('INPUT', 'Save the schedule without changing browser access, then use work.setBrowserAccess to grant more access.');
  }
}

function registerScheduleCreate(registry: DesktopRegistry, schedules: Schedules) {
  registry.register(command({ output: jsonOutput, id: 'schedule.create', description: 'Save a new schedule or update a matching one. For a new one-time desktop reminder with a known message and time, pass text and at directly (ISO date-time with offset or epoch milliseconds). Look up existing schedules with schedule.overview when asked to change one and use schedule.update with its ID. For prompt jobs, use input with job and limits from schedule.context. A new prompt runs once by default. Pass timing.at in epoch milliseconds using the user\'s local date, time and time zone. Ask for any missing date or time. Supply recurring timing only when the user asks for a repeat (for example, daily for every morning). Use job.input.skill for a user-approved skill from skill.learned and job.input.documentTitle to save the output as an Office Doc. Prompt jobs need a total token budget, including input context and engine overhead. If the user gives no budget, allow 80000 tokens for Codex prompt runs. Time zone defaults to the workspace. Optionally set notification severity to critical, high, normal or low. For prompt jobs use read-only access by default or none. Use work.setBrowserAccess for wider access.',
    input: scheduleCreate, example: { text: 'Water the herbs', at: '2030-05-12T09:00:00-07:00' },
    risk: 'local-reversible', background: true, apply: (request, { timeZone, actor }) => {
      const input = scheduleToSave(request, timeZone);
      if (actor === 'agent' && input.job.handler === 'run-prompt') checkScheduleAccess({ input, previous: schedules.equivalent(input)?.input });
      return schedules.create({ input });
    } }));
}

function registerScheduleUpdate(registry: DesktopRegistry, schedules: Schedules) {
  const save = scheduleAction.options[3];
  const currentSchedule = (id?: string) => schedules.list().find((item) => item.id === id) as DesktopSchedule | undefined;
  function recipeEdit(id: string, input: DesktopScheduleInput) {
    const current = currentSchedule(id);
    if (!current?.recipe) return { ...input, recipe: undefined };
    if (current.job.handler !== 'run-prompt' || input.job.handler !== 'run-prompt') {
      throw new CommandRefusal('INPUT', 'Recipe schedules must remain prompt jobs.');
    }
    const access = current.job.input.browserAccess ?? defaultBrowserAccess;
    if (input.job.input.browserAccess && input.job.input.browserAccess !== access) {
      throw new CommandRefusal('INPUT', 'Change browser access separately with work.setBrowserAccess.');
    }
    return scheduleBrowserAccess({ ...input, recipe: current.recipe }, access);
  }
  registry.register(command({ output: jsonOutput, id: 'schedule.update', description: 'Change an existing schedule. To detach a skill, remove only job.input.skill and preserve the prompt, timing, output and other settings. Pass severity in input to set notification severity. Change browser access separately with work.setBrowserAccess.',
    risk: 'local-reversible', input: save.omit({ action: true }).required({ id: true }), background: true,
    apply: ({ id, input }, { actor }) => {
      const edited = recipeEdit(id, input);
      if (actor === 'agent' && edited.job.handler === 'run-prompt') checkScheduleAccess({ input: edited, previous: currentSchedule(id) });
      return schedules.save({ id, input: edited });
    } }));
}

function registerScheduleChanges(registry: DesktopRegistry, schedules: Schedules) {
  const [, , pin, , confirm, dismiss, pause, run, remove, retry] = scheduleAction.options;
  const revision = ({ id }: { id?: string }) => JSON.stringify(schedules.list().find((item) => item.id === id) ?? null);
  registry.register(command({ output: jsonOutput, id: 'schedule.setPaused', description: 'Pause or resume a schedule.',
    approvalCopy: { title: 'Resume the schedule', summary: 'Allow this schedule to run again.', actionVerb: 'Resume schedule' },
    input: pause.omit({ action: true }), risk: 'external', riskFor: ({ paused }) => paused ? 'local-reversible' : 'external',
    approvalBinding: revisionBinding('1', 'schedule.setPaused', pause.omit({ action: true }), revision), background: true, apply: schedules.pause }));
  registry.register(command({ output: jsonOutput, id: 'schedule.run', description: 'Run an existing schedule now. Pass wait true to wait for its settled output, for example when the user asks to generate and save a document now. Do not start another run while this one is running.',
    approvalCopy: { title: 'Run the schedule now', summary: 'Start one run of this schedule immediately.', actionVerb: 'Run now' }, input: run.omit({ action: true }).extend({ wait: z.boolean().optional() }),
    risk: 'external', approvalBinding: revisionBinding('1', 'schedule.run', run.omit({ action: true }).extend({ wait: z.boolean().optional() }), revision), apply: async ({ id, wait }) => {
      const started = schedules.runNow({ id });
      if (!started || !wait) return started;
      await schedules.waitForRun({ id });
      return schedules.history({ id, limit: 1 }).find((entry) => entry.id === started.id) ?? started;
    } }));
  registry.register(command({ output: jsonOutput, id: 'schedule.delete', description: 'Move a schedule and its run history to Trash.', input: remove.omit({ action: true }),
    risk: 'local-reversible', background: true, apply: ({ id }, caller) => {
      if (!schedules.list().some((item) => item.id === id)) throw new CommandRefusal('INPUT', 'This schedule is unavailable.');
      schedules.moveToTrash(id, caller);
    } }));
  registry.register(command({ output: jsonOutput, id: 'schedule.pin', description: 'Pin or unpin a chat from the schedule settings.', input: pin.omit({ action: true }),
    risk: 'local-reversible', background: true, apply: schedules.pin }));
  registry.register(command({ output: jsonOutput, id: 'schedule.confirm', description: 'Confirm a previously reviewed schedule proposal.',
    input: confirm.extend({ input: scheduleInput }), risk: 'local-reversible', uiOnly: true,
    apply: (request) => request.input.recipe ? schedules.recipes.confirm({ previewId: request.id }) : schedules.proposals.confirm(request) }));
  registry.register(command({ output: jsonOutput, id: 'schedule.retryDelivery', description: 'Retry only the failed or denied delivery of a saved run, using the run id (not the schedule id or cursor) from schedule.history. This does not run the schedule again.',
    approvalCopy: { title: 'Retry delivery', summary: 'Retry the original delivery without running the schedule again.', actionVerb: 'Retry delivery' },
    input: retry.omit({ action: true }), risk: 'external', approvalBinding: revisionBinding('1', 'schedule.retryDelivery', retry.omit({ action: true }), schedules.deliveryRevision), apply: schedules.retryDelivery }));
  registry.register(command({ output: jsonOutput, id: 'schedule.dismiss', description: 'Dismiss a pending schedule proposal.', input: dismiss,
    risk: 'local-reversible', uiOnly: true, apply: schedules.proposals.dismiss }));
}

export function registerScheduleCatalog(schedules: Schedules, ports: Ports) {
  registerWatchCommands(ports.registry, schedules, ports.watchTrashPreview);
  registerScheduleReads(ports.registry, schedules);
  registerScheduleNavigation(ports, schedules);
  registerScheduleCreate(ports.registry, schedules);
  registerScheduleUpdate(ports.registry, schedules);
  registerScheduleChanges(ports.registry, schedules);
  registerRecipeCatalog(ports.registry, schedules);
}
