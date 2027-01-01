import { registerScheduleProposalReview } from './schedule-proposal-review.ts';
import { registerRecipeCatalog } from './recipes.ts';
import { retryCard, scheduleCard } from './schedule-preview.ts';
import { agentDestructive, revisionBinding, CommandRefusal, trashReview } from '@difm/commands';
import { scheduleBrowserAccess } from './browser-access.ts';
import { z } from 'zod';
import { command, jsonOutput, type TaskCommandSink as DesktopRegistry } from './shared.ts';
import type { ApprovalPreview } from '@difm/commands';
import { isFeedWatch, registerWatchCommands } from './watch.ts';
import { defaultBrowserAccess, scheduleApprovalActions, scheduleAction, scheduleInput, reminderInput, type DesktopSchedule, type DesktopScheduleInput } from '@difm/contracts';
import type { createDesktopSchedules } from '../adapters/schedule/service.ts';

type Ports = { registry: DesktopRegistry; navigate: (input: { page: string }) => void; watchTrashPreview: (title: string) => ApprovalPreview };

type Schedules = ReturnType<typeof createDesktopSchedules>;

function registerScheduleReads(registry: DesktopRegistry, schedules: Schedules) {
  const [list, context, , , , , , , , , , history] = scheduleAction.options;
  registry.register(command({ output: jsonOutput, id: 'schedule.overview', description: 'List saved schedules, total count, and pending schedule proposals.\nUse when: Inspecting existing reminders and scheduled jobs (or pending proposals) to find a schedule ID before calling schedule.update, schedule.setPaused, schedule.run, schedule.delete, or schedule.history.\nDon\'t use when: Listing only RSS/webpage watches — use watch.list instead; reading run history — use schedule.history instead; getting engines, templates, delivery routes, or timezone — use schedule.context instead.\nArguments: Optional offset (non-negative integer, defaults to 0) and limit (integer, max schedulePageSize; omit for all remaining).\nReturns: Object with schedules (array of DesktopSchedule), total (integer count), and proposals (array of ScheduleProposal).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid offset/limit, or UNAVAILABLE if disabled.\nKeywords: list schedules, scheduled jobs, reminders list, pending proposals. Examples: "What reminders and scheduled jobs do I have?"; "Check if I already have a morning briefing schedule".', input: list.omit({ action: true }), risk: 'read',
    apply: ({ offset = 0, limit }, caller) => {
      const all = (schedules.list() as DesktopSchedule[]).filter((schedule) => caller.actor !== 'user' || !isFeedWatch(schedule));
      return { schedules: all.slice(offset, limit === undefined ? undefined : offset + limit), total: all.length, proposals: schedules.proposals.list() };
    } }));
  registry.register(command({ output: jsonOutput, id: 'schedule.context', description: 'Read available engines, schedule templates, feed readers, delivery routes, background preferences, and the workspace IANA timeZone.\nUse when: Gathering valid engines, models, templates, delivery targets, skills, or the user\'s IANA timeZone before creating or editing a prompt schedule.\nDon\'t use when: Listing existing schedules or proposals — use schedule.overview or schedule.list instead; listing ready-made recipes — use schedule.recipes instead.\nArguments: None (empty object {}).\nReturns: Object with timeZone (IANA string), engines, templates, deliveryTargets, readers, optional skills and background preferences (plus chats and recipeTitles for user callers).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if extra fields are supplied, or UNAVAILABLE if disabled.\nKeywords: schedule options, timezone, delivery routes, schedule engines. Examples: "What timezone and engines can I use for a scheduled job?"; "Check what delivery channels are available for reminders".',
    input: context.omit({ action: true }), risk: 'read', background: true,
    apply: async (_input, caller) => {
      const { chats, ...options } = await schedules.context(caller.actor);
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (caller.actor !== 'user') return { ...options, timeZone };
      const recipeTitles = Object.fromEntries((schedules.recipes?.list({ includeDisabled: true }) ?? [])
        .map(({ source, recipe }) => [`${source}/${recipe.id}`, recipe.title]));
      return { ...options, chats, timeZone, recipeTitles };
    } }));
  registry.register(command({ output: jsonOutput, id: 'schedule.history', description: 'Read up to the 31 most recent schedule runs and their cursors, newest first.\nUse when: Checking recent run outcomes, finding a run cursor for schedule.openRun, or finding a run id for schedule.retryDelivery.\nDon\'t use when: Listing the schedules themselves — use schedule.overview instead; opening a specific run in the UI — use schedule.openRun instead.\nArguments: Optional id (schedule UUID from schedule.overview to filter to one schedule) and optional before (positive integer cursor to fetch the next older page). Does not accept name or limit.\nReturns: Array of up to 31 ScheduleHistory run entries (newest first), each with id, cursor, scheduleName, status, timestamps, and optional delivery status.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid id/before or unknown fields, or UNAVAILABLE if disabled.\nKeywords: schedule run history, past runs, check failed runs. Examples: "Did my morning briefing run today?"; "Show me the last few runs of my weekly summary schedule".',
    input: history.omit({ action: true }), risk: 'read', background: true,
    apply: (request) => schedules.history({ ...request, limit: 31 }) }));
}

function registerScheduleNavigation({ registry, navigate }: Pick<Ports, 'registry' | 'navigate'>, schedules: Schedules) {
  const openRun = scheduleAction.options[12];
  registry.register(command({ output: jsonOutput, id: 'schedule.openRun', description: 'Open a specific schedule run in the Schedules view by its numeric cursor.\nUse when: Navigating the user directly to a past schedule run\'s detail view using a cursor obtained from schedule.history.\nDon\'t use when: Reading run history without navigating — use schedule.history instead; running a schedule now — use schedule.run instead.\nArguments: Required cursor (positive integer run cursor from schedule.history).\nReturns: Object with path ("/schedules?run=<cursor>") and run (the matching ScheduleHistory entry).\nSide effects: Navigates the workspace to the run view when invoked by an agent. Does not re-run the schedule or retry delivery.\nFails when: Throws CommandRefusal with code INPUT if cursor is invalid or the schedule run is unavailable; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: open schedule run, inspect past run, view run output. Examples: "Open the details of yesterday\'s briefing run"; "Show me that failed schedule run".',
    input: openRun.omit({ action: true }),
    risk: 'local-reversible', background: true, apply: ({ cursor }, caller) => {
      const [run] = schedules.history({ before: cursor + 1, limit: 1 });
      if (run?.cursor !== cursor) throw new CommandRefusal('INPUT', 'This schedule run is unavailable.');
      const page = 'schedules?run=' + cursor;
      if (caller.actor === 'agent') navigate({ page });
      return { path: '/' + page, run };
    } }));
}

const reminderCreate = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  text: reminderInput.shape.text,
  at: z.union([z.number().int().min(1).max(8_640_000_000_000_000), z.iso.datetime({ offset: true })]),
  severity: scheduleInput.shape.severity,
});
const onceCreate = scheduleInput.shape.timing.options[0].partial().extend({ at: reminderCreate.shape.at.optional() });
const createTiming = z.union([scheduleInput.shape.timing, onceCreate]).optional()
  .describe('Use an explicit cadence or set at to epoch milliseconds or an ISO datetime with offset for a one-time prompt.');
const createScheduleInput = z.strictObject({
  ...scheduleInput.shape, timezone: scheduleInput.shape.timezone.optional(), timing: createTiming,
});
const scheduleCreate = z.union([z.strictObject({ input: createScheduleInput }), reminderCreate]);

function resolveCreateTiming(input: z.output<typeof createScheduleInput>) {
  const { job, timing } = input;
  const kind = timing?.kind;
  if (kind && kind !== 'once') return timing;
  const at = timing?.at;
  if (job.handler === 'run-prompt' && at === undefined) {
    throw new CommandRefusal('INPUT', 'input.timing.at needs epoch milliseconds or an ISO datetime with offset. What local date and time should this prompt run once?');
  }
  // Only prompt jobs infer a cadence. Other jobs still need an explicit timing kind.
  if (job.handler !== 'run-prompt' && kind !== 'once') return timing;
  return { kind: 'once', at: typeof at === 'string' ? Date.parse(at) : at };
}

function scheduleToSave(request: z.output<typeof scheduleCreate>, timeZone?: string) {
  const timezone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  if ('input' in request) {
    if (request.input.recipe) throw new CommandRefusal('INPUT', 'For input.recipe, use schedule.previewRecipe and schedule.createFromRecipe.');
    const checked = scheduleInput.safeParse({ ...request.input, timing: resolveCreateTiming(request.input), timezone: request.input.timezone ?? timezone });
    if (!checked.success) throw new CommandRefusal('INPUT', z.prettifyError(checked.error));
    return checked.data;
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

/* Before the schedule catalog exposed listing and revocation */
// Only a person allows, lists and removes grants: every one of these is hidden from the assistant.

// Only the person can grant actions. Changes to a spending limit need their own card.
function registerScheduleLimit(registry: DesktopRegistry, schedules: Schedules) {
  const input = z.strictObject({ id: z.uuid(), limit: z.strictObject({
    currency: z.string().regex(/^[A-Z]{3}$/u), capMicros: z.number().int().nonnegative(),
  }).nullable() });
  const current = ({ id }: { id: string }) => schedules.list().find((schedule) => schedule.id === id);
  const revision = ({ id }: { id: string }) => JSON.stringify([current({ id }), schedules.approvals.list(id).limit]);
  registry.register(command({ id: 'schedule.setSpendLimit', input, output: jsonOutput, risk: 'external',
    description: 'Set or clear a scheduled job’s spending limit with owner approval.\nUse when: The owner specifies a maximum per run for quoted plugin reads.\nArguments: id (schedule UUID), limit (currency and capMicros in millionths of one currency unit, or null to clear).\nReturns: Updated schedule approvals.\nSide effects: Changes this schedule’s spending limit after approval. Payments and purchases still ask.\nFails when: The job is missing or approval is declined.\nKeywords: schedule spending budget, cap. Examples: "Limit this schedule to two dollars per run".',
    approvalBinding: revisionBinding('1', 'schedule.setSpendLimit', input, revision),
    approval: ({ id, limit }) => ({ title: 'Change scheduled spending?', confirmLabel: 'Change limit',
      detail: 'Only previously approved, quoted plugin reads may use this amount.',
      rows: [{ label: 'Schedule', value: current({ id })?.name ?? id },
        { label: 'Maximum per run', value: limit ? limit.currency + ' ' + (limit.capMicros / 1_000_000).toFixed(6) : 'Ask every time' }] }),
    apply: (input) => schedules.approvals.setLimit(input) }));
}


function registerScheduleApprovals(registry: DesktopRegistry, schedules: Schedules) {
  const [approvals, allow, remove, content, dismiss] = scheduleApprovalActions;
  registry.register(command({ output: jsonOutput, id: 'schedule.approvals', description: 'Read what a schedule may do without asking, and what its runs asked for.\nUse when: Review allowed actions and the spending limit.\nArguments: id (schedule UUID).\nReturns: The content setting, allowed requests and requests waiting for a decision.\nSide effects: None (read-only).\nFails when: The schedule is unavailable.\nKeywords: schedule approvals, allowed actions. Examples: "Show what this schedule may do by itself".',
    input: approvals.omit({ action: true }), risk: 'read', apply: ({ id }) => schedules.approvals.list(id) }));
  registry.register(command({ output: jsonOutput, id: 'schedule.allowApproval', description: 'Allow one request on a schedule\'s own runs, up to a number of calls per run.\nUse when: The owner presses Allow in the schedule editor.\nDon\'t use when: acting as the assistant — the assistant can never grant itself approval; run the schedule once so the request appears, then ask the owner to allow it.\nArguments: id (schedule UUID), requestId (from schedule.approvals), maxCallsPerRun (1 to 20).\nReturns: The updated approvals.\nSide effects: Scheduled runs stop asking for this request.\nFails when: The assistant calls it, or the request is gone or spends money.\nKeywords: allow scheduled action, preapprove. Examples: "Let the morning schedule send this without asking".',
    input: allow.omit({ action: true }), risk: 'local-reversible', uiOnly: true, apply: (input) => schedules.approvals.allow(input) }));
  registry.register(command({ output: jsonOutput, id: 'schedule.removeApproval', description: 'Remove one allowed request from a schedule.\nUse when: Revoke a saved schedule approval.\nArguments: id (schedule UUID), grantId (from schedule.approvals).\nReturns: The updated approvals.\nSide effects: Scheduled runs ask again for this request.\nFails when: The schedule is unavailable.\nKeywords: revoke approval, remove allowed action. Examples: "Stop letting that schedule send by itself".',
    input: remove.omit({ action: true }), risk: 'local-reversible', apply: (input) => schedules.approvals.remove(input) }));
  registry.register(command({ output: jsonOutput, id: 'schedule.dismissApproval', description: 'Dismiss a waiting approval request for a scheduled run.\nUse when: The owner presses Dismiss in the schedule editor.\nArguments: id (schedule UUID), requestId (from schedule.approvals).\nReturns: The updated approvals.\nSide effects: Clears the waiting request and keeps any existing allowance. A later run may ask again.\nFails when: The assistant calls it, or the request changed or is gone.\nKeywords: dismiss scheduled request, decline scheduled approval.',
    input: dismiss.omit({ action: true }), risk: 'local-reversible', uiOnly: true, apply: (input) => schedules.approvals.dismiss(input) }));
  registry.register(command({ output: jsonOutput, id: 'schedule.setApprovalContent', description: 'Choose whether allowed requests may change their content without asking again.\nUse when: The owner changes the setting in the schedule editor.\nDon\'t use when: acting as the assistant — only a person changes what a schedule may do by itself.\nArguments: id (schedule UUID), allow (boolean, on by default).\nReturns: The updated approvals.\nSide effects: Saves the setting for this schedule.\nFails when: The assistant calls it, or the schedule is unavailable.\nKeywords: content changes, ask again. Examples: "Ask me again when the message text changes".',
    input: content.omit({ action: true }), risk: 'local-reversible', uiOnly: true, apply: (input) => schedules.approvals.setContentChanges(input) }));
}

function registerScheduleCreate(registry: DesktopRegistry, schedules: Schedules) {
  registry.register(command({ output: jsonOutput, id: 'schedule.create', description: 'Create a new one-time reminder or scheduled prompt/automation job (or update an equivalent match).\nUse when: Saving a one-time desktop reminder directly (pass text and at) or creating a one-time/recurring prompt job with input (use schedule.context for engines and delivery routes).\nDon\'t use when: Editing an existing schedule by ID — use schedule.update instead; creating a recipe-based schedule — use schedule.previewRecipe and schedule.createFromRecipe instead; monitoring an RSS/web feed — use watch.create instead; widening browser access — use work.setBrowserAccess instead.\nArguments: Either reminder shorthand { text, at (ISO datetime with offset or epoch ms), optional name, optional severity ("critical"|"high"|"normal"|"low") } OR { input } with name, job, limits, enabled, catchUp, and timing. Use timing.kind and its fields for recurring jobs. For a one-time prompt, set timing.at to ISO datetime with offset or epoch ms and omit timing.kind to default to once. For clock times use 24-hour HH:mm. limits requires timeMs, tokens (positive for prompts, 0 for model-free jobs), and costMicros (0). timezone defaults to the workspace. Set delivery for reminders; severity is optional.\nReturns: Saved DesktopSchedule record with its id and schedule fields.\nSide effects: Saves the schedule locally and enables scheduling immediately. Does not grant wider browser access or run a recipe.\nFails when: Throws CommandRefusal with code INPUT on invalid arguments, missing timing.at for a one-time prompt, or an attempt to widen browser access; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: set reminder, schedule prompt, create recurring job, alarm. Examples: "Remind me tomorrow at 9am to water the herbs"; "Run a daily morning summary prompt at 8am".',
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
  registry.register(command({ output: jsonOutput, id: 'schedule.update', description: 'Update an existing schedule\'s timing, prompt, delivery, skill, or severity by ID.\nUse when: Modifying an existing schedule found via schedule.overview (preserve existing fields you do not intend to change; to detach a skill, omit only job.input.skill).\nDon\'t use when: Creating a new schedule — use schedule.create instead; changing a schedule\'s browser access — use work.setBrowserAccess instead; pausing/resuming — use schedule.setPaused instead; editing a feed watch — use watch.update instead.\nArguments: Required id (schedule UUID from schedule.overview) and input (complete valid scheduleInput with name, timing, timezone, enabled, catchUp, job, limits, optional delivery, and optional severity).\nReturns: Updated DesktopSchedule record.\nSide effects: Overwrites the stored schedule configuration locally. Does not execute the schedule immediately or widen browser access.\nFails when: Throws CommandRefusal with code INPUT if a recipe schedule changes handler away from run-prompt, tries to change browserAccess, or fails validation; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: edit schedule, change reminder time, update recurring job. Examples: "Move my daily briefing from 8am to 9am"; "Update the prompt on my weekly report schedule".',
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
  const saved = ({ id }: { id: string }) => {
    const item = (schedules.list() as DesktopSchedule[]).find((schedule) => schedule.id === id);
    if (!item) throw new CommandRefusal('INPUT', 'This schedule is unavailable.');
    return item;
  };
  const card = (id: string, confirmLabel: string) => scheduleCard(schedules, saved({ id }), confirmLabel);
  registry.register(command({ output: jsonOutput, id: 'schedule.setPaused', description: 'Pause or resume a saved schedule by ID.\nUse when: Temporarily suspending a scheduled job or reminder (paused: true) or resuming a paused schedule (paused: false).\nDon\'t use when: Deleting a schedule — use schedule.delete instead; pausing a feed watch — use watch.pause instead.\nArguments: Required id (schedule UUID from schedule.overview) and paused (boolean; true to pause, false to resume).\nReturns: Updated schedule record from the scheduler.\nSide effects: Updates the schedule\'s paused/enabled state (resuming requires owner confirmation as external risk; pausing is local-reversible). Does not delete history.\nFails when: Throws CommandRefusal with code INPUT on invalid id/arguments; CHANGED if schedule changed during approval; CommandApprovalError if resume is declined or cancelled; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: pause schedule, resume job, mute reminder. Examples: "Pause my weekday briefing while I am on vacation"; "Turn my weekly summary schedule back on".',
    approvalCopy: { title: 'Resume the schedule', summary: 'Allow this schedule to run again.', actionVerb: 'Resume schedule' },
    input: pause.omit({ action: true }), risk: 'external', riskFor: ({ paused }) => paused ? 'local-reversible' : 'external',
    approvalBinding: revisionBinding('1', 'schedule.setPaused', pause.omit({ action: true }), revision),
    approval: ({ id }) => card(id, 'Resume schedule'), background: true, apply: schedules.pause }));
  registry.register(command({ output: jsonOutput, id: 'schedule.run', description: 'Run an existing schedule immediately on demand.\nUse when: Triggering one immediate run of a saved schedule (set wait: true to wait for the settled output, e.g., to generate a document now; do not start another run while one is active).\nDon\'t use when: Running a feed watch now — use watch.run_now instead; retrying only a failed delivery without re-running — use schedule.retryDelivery instead.\nArguments: Required id (schedule UUID from schedule.overview) and optional wait (boolean; true waits for completion and returns the finished history entry).\nReturns: Started run handle, or the settled ScheduleHistory entry when wait is true.\nSide effects: Prompts for owner confirmation (external risk) and executes one run of the schedule now. Does not alter the schedule\'s recurring timing.\nFails when: Throws CommandRefusal with code INPUT on invalid id; CHANGED if schedule changed during approval; CommandApprovalError if declined or cancelled; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: run schedule now, trigger job, test reminder. Examples: "Run my morning digest schedule right now"; "Trigger the weekly report job and wait for the document".',
    approvalCopy: { title: 'Run the schedule now', summary: 'Start one run of this schedule immediately.', actionVerb: 'Run now' }, input: run.omit({ action: true }).extend({ wait: z.boolean().optional() }),
    risk: 'external', approvalBinding: revisionBinding('1', 'schedule.run', run.omit({ action: true }).extend({ wait: z.boolean().optional() }), revision),
    approval: ({ id }) => card(id, 'Run now'), apply: async ({ id, wait }) => {
      const started = schedules.runNow({ id });
      if (!started || !wait) return started;
      await schedules.waitForRun({ id });
      return schedules.history({ id, limit: 1 }).find((entry) => entry.id === started.id) ?? started;
    } }));
  registry.register(command({ output: jsonOutput, id: 'schedule.delete', description: 'Move a schedule and its run history to Trash.\nUse when: Removing a reminder or scheduled job from schedule.overview that the user no longer wants.\nDon\'t use when: Temporarily pausing a schedule — use schedule.setPaused instead; deleting a feed watch — use watch.delete instead.\nArguments: Required id (schedule UUID from schedule.overview).\nReturns: Undefined/null on success.\nSide effects: Moves the schedule and its run history to Trash (recoverable from Trash). Does not permanently erase Trash. Assistant calls ask the owner for approval first.\nFails when: Throws CommandRefusal with code INPUT if the schedule id is unavailable or invalid; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: delete schedule, remove reminder, cancel recurring job. Examples: "Delete my 9am reminder"; "Remove the old weekly summary schedule".', input: remove.omit({ action: true }),
    risk: 'local-reversible', riskFor: agentDestructive, background: true,
    approvalBinding: revisionBinding('1', 'schedule.delete', remove.omit({ action: true }), revision),
    approval: (input) => trashReview('schedule', saved(input).name),
    apply: (input, caller) => {
      const { id } = saved(input);
      schedules.moveToTrash(id, caller);
    } }));
  registry.register(command({ output: jsonOutput, id: 'schedule.pin', description: 'Pin or unpin a chat in schedule settings.\nUse when: Pinning a chat thread so it stays accessible in schedule settings or unpinning a previously pinned chat.\nDon\'t use when: Pinning a custom page or view — use page.pin or view.pin instead; pinning a sticky note — use stickies.pin instead.\nArguments: Required id (chat ID string, 1-120 chars) and pinned (boolean; true to pin, false to unpin).\nReturns: Updated pin state from the scheduler.\nSide effects: Updates the pinned state of the chat in schedule settings. Does not modify chat messages or schedules.\nFails when: Throws CommandRefusal with code INPUT on invalid id/pinned, or BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: pin schedule chat, unpin chat, keep chat in schedules. Examples: "Pin this chat in my schedule settings"; "Unpin that conversation from schedules".', input: pin.omit({ action: true }),
    risk: 'local-reversible', background: true, apply: schedules.pin }));
  registry.register(command({ output: jsonOutput, id: 'schedule.confirm', description: 'Confirm a pending schedule proposal so the reviewed schedule is saved and activated.\nUse when: The owner confirms an exact schedule proposal or recipe preview in Work > Scheduled Jobs (use the proposal id from schedule.overview or previewId from schedule.previewRecipe).\nDon\'t use when: The schedule is not yet reviewed or you want to create or save a schedule directly — use schedule.create or schedule.previewRecipe instead; rejecting a pending proposal — use schedule.dismiss instead.\nArguments: action ("confirm"), id (required UUID of the pending proposal from schedule.overview or previewId from schedule.previewRecipe), input (complete scheduleInput matching the proposal), and optional browserAccess (applies to a confirmed non-recipe run-prompt job).\nReturns: Saved DesktopSchedule record created from the confirmed proposal or recipe; confirmation consumes the proposal.\nSide effects: Saves the confirmed schedule in the local scheduler and removes its pending proposal. Does not run the schedule immediately or bypass recipe validation.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent (uiOnly), INPUT on invalid arguments or a missing/stale recipe preview, Error if the proposal expired or was already reviewed, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: confirm schedule, approve proposal, save reviewed schedule. Examples: "Confirm the schedule I was just shown"; "Yes, save that proposed reminder".',
    input: confirm.extend({ input: scheduleInput }), risk: 'local-reversible', uiOnly: true,
    apply: (request) => request.input.recipe ? schedules.recipes.confirm({ previewId: request.id }) : schedules.proposals.confirm(request) }));
  registry.register(command({ output: jsonOutput, id: 'schedule.retryDelivery', description: 'Retry only the failed or denied delivery of a completed schedule run.\nUse when: Resending the output of a past run whose delivery failed, using the run id from schedule.history.\nDon\'t use when: Executing the schedule\'s job again — use schedule.run instead; looking up the run id — use schedule.history instead.\nArguments: Required id (the run UUID from schedule.history — not the schedule id or numeric cursor).\nReturns: Delivery retry result from the scheduler.\nSide effects: Prompts for owner confirmation (external risk) and retries delivery of the already-saved run output. Does not re-run the schedule job.\nFails when: Throws CommandRefusal with code INPUT on invalid run id; CHANGED if delivery state changed during approval; CommandApprovalError if declined or cancelled; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: retry delivery, resend schedule alert, fix failed notification. Examples: "Retry sending the failed alert from this morning\'s run"; "Resend the output of that scheduled run without running it again".',
    approvalCopy: { title: 'Retry delivery', summary: 'Retry the original delivery without running the schedule again.', actionVerb: 'Retry delivery' },
    input: retry.omit({ action: true }), risk: 'external', approvalBinding: revisionBinding('1', 'schedule.retryDelivery', retry.omit({ action: true }), schedules.deliveryRevision),
    approval: (input) => retryCard(schedules.deliveryPreview(input)), apply: schedules.retryDelivery }));
  registry.register(command({ output: jsonOutput, id: 'schedule.dismiss', description: 'Dismiss a pending schedule proposal without saving it.\nUse when: Removing an unconfirmed schedule proposal or recipe preview from the Work > Scheduled Jobs proposals list so it no longer awaits the owner\'s review.\nDon\'t use when: Confirming and saving a reviewed proposal — use schedule.confirm instead; deleting an already saved schedule — use schedule.delete instead; previewing a recipe — use schedule.previewRecipe instead.\nArguments: action ("dismiss") and id (required UUID of the pending proposal from schedule.overview or previewId from schedule.previewRecipe).\nReturns: Nothing (undefined/null on success).\nSide effects: Removes the pending proposal from the in-memory proposals list and notifies listeners. Does not delete or change any saved schedule, recipe, or run history; an unknown id leaves the list unchanged.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent (uiOnly), INPUT on invalid arguments, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: dismiss proposal, discard schedule proposal, cancel pending schedule. Examples: "Dismiss that proposed schedule"; "Don\'t save the reminder proposal I was shown".', input: dismiss,
    risk: 'local-reversible', uiOnly: true, apply: schedules.proposals.dismiss }));
}

export function registerScheduleCatalog(schedules: Schedules, ports: Ports) {
  registerWatchCommands(ports.registry, schedules, ports.watchTrashPreview);
  registerScheduleReads(ports.registry, schedules);
  registerScheduleNavigation(ports, schedules);
  registerScheduleCreate(ports.registry, schedules);
  registerScheduleUpdate(ports.registry, schedules);
  registerScheduleChanges(ports.registry, schedules);
  registerScheduleApprovals(ports.registry, schedules);
  registerScheduleLimit(ports.registry, schedules);
  registerScheduleProposalReview(ports.registry, schedules);
  registerRecipeCatalog(ports.registry, schedules);
}
