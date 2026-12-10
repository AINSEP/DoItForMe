import { registerRecipeCatalog } from './recipes.ts';
import { CommandRefusal } from '@difm/commands';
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
const scheduleCreate = z.union([z.strictObject({ input: z.strictObject({ ...scheduleInput.shape, timezone: scheduleInput.shape.timezone.optional() }) }), reminderCreate]);

function scheduleToSave(request: z.output<typeof scheduleCreate>, timeZone?: string) {
  const timezone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  if ('input' in request) {
    if (request.input.recipe) throw new CommandRefusal('INPUT', 'Use schedule.previewRecipe and schedule.createFromRecipe for recipes.');
    return scheduleInput.parse({ ...request.input, timezone: request.input.timezone ?? timezone });
  }
  return scheduleInput.parse({
    name: request.name ?? request.text.slice(0, 120), timezone, severity: request.severity,
    timing: { kind: 'once', at: typeof request.at === 'number' ? request.at : Date.parse(request.at) },
    job: { kind: 'model-free', handler: 'reminder', input: { text: request.text } },
    delivery: { kind: 'desktop' }, enabled: true, catchUp: true, limits: { timeMs: 30_000, tokens: 0, costMicros: 0 },
  });
}

function scheduleApproval(input: DesktopScheduleInput, title: string, confirmLabel: string) {
  if (input.job.handler !== 'run-prompt') return { title, confirmLabel, detail: JSON.stringify(input, null, 2) };
  return { title, confirmLabel, detail: JSON.stringify(input, null, 2),
    browserAccess: input.job.input.browserAccess ?? defaultBrowserAccess };
}

function registerScheduleCreate(registry: DesktopRegistry, schedules: Schedules) {
  registry.register(command({ output: jsonOutput, id: 'schedule.create', description: 'Save a new schedule or update a matching one with owner approval. For a new one-time desktop reminder with a known message and time, pass text and at directly (ISO date-time with offset or epoch milliseconds). The card asks for consent, so do not ask for separate confirmation. Look up existing schedules with schedule.overview when asked to change one and use schedule.update with its ID. For prompt jobs, one-time or recurring, use input with timing (timing.kind once with at in epoch milliseconds runs it once), job and limits from schedule.context. Use job.input.skill for a user-approved skill from skill.learned and job.input.documentTitle to save the output as an Office Doc. Prompt jobs need a total token budget, including input context and engine overhead. If the user gives no budget, allow 80000 tokens for Codex prompt runs. Time zone defaults to the workspace. Optionally set notification severity to critical, high, normal or low. For a prompt schedule set job.input.browserAccess to read-only (default), full, or none. The owner can change it on the approval card.',
    approvalCopy: { title: 'Save a schedule', summary: 'Save this schedule with the timing, job and delivery shown below.', actionVerb: 'Save schedule' },
    input: scheduleCreate, example: { text: 'Water the herbs', at: '2030-05-12T09:00:00-07:00' },
    risk: 'external', riskFor: (request) => !('input' in request) || request.input.job.kind === 'model-free' ? 'destructive' : 'external',
    revision: (request, { timeZone }) => JSON.stringify(schedules.equivalent(scheduleToSave(request, timeZone))?.schedule ?? null),
    selectBrowserAccess: (request, browserAccess, { timeZone }) => 'input' in request
      ? { input: scheduleBrowserAccess(scheduleToSave(request, timeZone), browserAccess) } : request,
    approval: (request, { timeZone }) => scheduleApproval(scheduleToSave(request, timeZone), 'Save a schedule', 'Save schedule'),
    approvalDetails: (request, { timeZone }) => {
      const input = scheduleToSave(request, timeZone);
      const existing = schedules.equivalent(input);
      return existing ? { id: existing.id, input } : { input };
    },
    background: true, apply: (request, { timeZone }) => schedules.create({ input: scheduleToSave(request, timeZone) }) }));
}

function registerScheduleUpdate(registry: DesktopRegistry, schedules: Schedules) {
  const save = scheduleAction.options[3];
  const currentSchedule = (id?: string) => schedules.list().find((item) => item.id === id) as DesktopSchedule | undefined;
  const revision = ({ id }: { id?: string }) => JSON.stringify(currentSchedule(id) ?? null);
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
  registry.register(command({ output: jsonOutput, id: 'schedule.update', description: 'Change an existing schedule. To detach a skill, remove only job.input.skill and preserve the prompt, timing, output and other settings. Pass severity in input to set notification severity. For non-recipe prompt schedules use job.input.browserAccess with owner approval. For recipe schedules change browser access separately with work.setBrowserAccess.',
    approvalCopy: { title: 'Change the schedule', summary: 'Save these changes to the existing schedule.', actionVerb: 'Save changes' }, risk: 'external', revision,
    input: save.omit({ action: true }).required({ id: true }), background: true,
    selectBrowserAccess: (request, browserAccess) => currentSchedule(request.id)?.recipe ? request : ({ ...request, input: scheduleBrowserAccess(request.input, browserAccess) }),
    approval: ({ id, input }) => {
      const current = currentSchedule(id);
      if (current?.recipe) return { title: 'Change the schedule', confirmLabel: 'Save changes', detail: JSON.stringify(recipeEdit(id, input), null, 2) };
      const access = current?.job.handler === 'run-prompt' ? current.job.input.browserAccess : undefined;
      const reviewed = input.job.handler === 'run-prompt' ? scheduleBrowserAccess(input, input.job.input.browserAccess ?? access ?? defaultBrowserAccess) : input;
      return scheduleApproval(reviewed, 'Change the schedule', 'Save changes');
    }, apply: ({ id, input }) => schedules.save({ id, input: recipeEdit(id, input) }) }));
}

function registerScheduleChanges(registry: DesktopRegistry, schedules: Schedules) {
  const [, , pin, , confirm, dismiss, pause, run, remove, retry] = scheduleAction.options;
  const revision = ({ id }: { id?: string }) => JSON.stringify(schedules.list().find((item) => item.id === id) ?? null);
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
    input: retry.omit({ action: true }), risk: 'external', apply: schedules.retryDelivery }));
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
