import { z } from 'zod';
import {
  calendarPanelTab, calendarSelection, createEvent, empty, eventTarget, localEvent, moveTask, navigateCalendar,
  openCalendar, readCalendar, sourceVisibility, updateEvent, visibleRange,
} from '../core/schemas.mts';
import { calendarHash, type CalendarCarryOver, type Bounds, type CalendarContext, type CalendarRefusal } from '@difm/contracts/calendar';
import type { TrashActor } from '@difm/contracts';
import type { CalendarEvent } from '@jini-ai/agent-plugins/calendar/lib/types.d.ts';
import { agentDestructive, revisionBinding, trashingInverse, trashReview, type Caller, type CommandRegistry, type defineCommand } from '@difm/commands';
import { collection, eventOf, fieldsOf, type CalendarStore } from '../adapters/store.mts';
import { localEntries, type LocalSources } from '../core/sources.mts';

export type CalendarCaller = Caller & { timeZone?: string };
export type CalendarTrash = {
  move(name: string, ids: readonly string[], actor: TrashActor): void;
  idFor(name: string, id: string): string | undefined;
  restore(ids: string[], actor?: TrashActor['actor']): { completed: string[] };
};
type Ports = {
  registry: Pick<CommandRegistry<CalendarCaller>, 'register' | 'invoke'>;
  command: ReturnType<typeof defineCommand<CalendarCaller>>;
  stale(): Error;
  refuse(code: CalendarRefusal['code']): Error;
  store: CalendarStore; trash: CalendarTrash; local: LocalSources; carried: CalendarCarryOver;
  changed(): void; newId(): string;
  show(href: string | undefined, caller: CalendarCaller): void;
};

const systemZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function eventLabel(event: CalendarEvent, caller: CalendarCaller) {
  if (event.allDay) return `${event.title}, ${event.start}`;
  const timeZone = event.timeZone ?? caller.timeZone ?? systemZone();
  const start = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(event.start));
  return `${event.title}, ${start} (${timeZone})`;
}

/** An edit merges over the saved event, so undo removes what the saved event did not have. */
const restoredFields = (event: CalendarEvent) => ({
  ...fieldsOf(event), timeZone: event.timeZone ?? null, location: event.location ?? null, notes: event.notes ?? null,
});

function registerWrites({ registry, command, store, trash, changed, stale, refuse }: Ports) {
  const forTarget = ({ eventId, etag }: z.infer<typeof eventTarget>) => {
    const found = store.get(eventId);
    if (!found) throw refuse('NOT_FOUND');
    if (found.etag !== etag) throw refuse('CHANGED');
    return found;
  };
  const remove = ({ id }: CalendarEvent, caller: CalendarCaller) => {
    trash.move(collection, [id], caller);
    return trash.idFor(collection, id)!;
  };
  const inverseTarget = (event: { eventId: string; etag: string }) => {
    const found = store.get(event.eventId);
    if (!found || found.etag !== event.etag) throw stale();
    return found;
  };

  registry.register(command({
    id: 'calendar.create', risk: 'local-reversible', input: createEvent, output: localEvent,
    description: 'Create and save a local event in the in-app Calendar.\nUse when: the user asks to add, schedule, or book an event, appointment, or meeting on the local Calendar.\nDon\'t use when: editing an existing event — use calendar.update instead; adding a to-do — use task.create instead; creating a reminder or recurring job — use schedule.create instead.\nArguments: title (1-160 chars), start (YYYY-MM-DD for all-day, local date-time in timeZone, or RFC 3339 timestamp with offset), optional end (exclusive; defaults to 1 hour for timed events or 1 day for all-day), optional location, notes, and IANA timeZone (defaults to workspace zone).\nReturns: LocalEvent with eventId, etag, title, start, end, allDay, and optional location, notes, timeZone; pass eventId and etag to calendar.update or calendar.delete.\nSide effects: inserts a row into agent_plugin_calendar_events and notifies the Calendar view (undoable); does NOT sync external calendars or create tasks or reminders.\nFails when: input schema fails (INPUT), a local wall-clock time falls in a DST gap (TIME_GAP) or ambiguous fold (TIME_AMBIGUOUS), end does not follow start or mixes date and timed formats (INVALID_SPAN), or an undo is running (BUSY).\nKeywords: add calendar event, schedule appointment, book meeting. Examples: "Put my dentist appointment on the calendar tomorrow at 3pm"; "Add an all-day holiday this Friday".',
    apply: async (input, caller) => {
      const timeZone = input.timeZone ?? caller.timeZone ?? systemZone();
      const created = await store.create({ ...input, timeZone });
      changed();
      return eventOf(created);
    },
    inverse: (_, caller) => (event) => trashingInverse(`Event: ${event.title}`, () => { remove(inverseTarget(event), caller); }),
  }));
  registry.register(command({
    id: 'calendar.update', risk: 'local-reversible', input: updateEvent, output: localEvent,
    description: 'Edit fields or reschedule an existing local Calendar event.\nUse when: the user wants to rename, move, extend, or update the location, notes, or time zone of a local Calendar event.\nDon\'t use when: creating a new event — use calendar.create instead; removing an event — use calendar.delete instead; moving a task due date — use calendar.moveTask instead.\nArguments: eventId and etag (from calendar.read or calendar.refresh), plus optional title, start (supply only start to move and preserve duration), end (supply both start and end to switch between timed and all-day), location, notes, and timeZone (defaults to workspace or existing event zone).\nReturns: updated LocalEvent with eventId, new etag, title, start, end, allDay, and optional location, notes, timeZone.\nSide effects: updates the row in agent_plugin_calendar_events, bumps its revision, and notifies the Calendar view (undoable); does NOT alter tasks, schedules, or external calendars.\nFails when: input is invalid (INPUT), the event is missing or trashed (NOT_FOUND), etag is stale (CHANGED), a local time hits a DST gap (TIME_GAP) or fold (TIME_AMBIGUOUS), or endpoints are invalid (INVALID_SPAN).\nKeywords: edit event, reschedule appointment, move meeting. Examples: "Move Friday lunch to 1pm"; "Update the address on tomorrow\'s dentist appointment".',
    apply: async ({ eventId, etag, ...changes }, caller) => {
      const current = forTarget({ eventId, etag });
      const timeZone = changes.timeZone ?? (changes.start || changes.end ? caller.timeZone : undefined)
        ?? current.timeZone ?? caller.timeZone ?? systemZone();
      const next = await store.update(current, { ...changes, timeZone });
      changed();
      return eventOf(next);
    },
    inverse: (input) => {
      const previous = restoredFields(forTarget(input));
      return (event) => async () => { await store.update(inverseTarget(event), previous); changed(); };
    },
  }));
  registry.register(command({
    id: 'calendar.delete', risk: 'local-reversible', input: eventTarget, output: z.object({ trashId: z.string() }),
    riskFor: agentDestructive,
    approvalBinding: revisionBinding('1', 'calendar.delete', eventTarget, (input) => JSON.stringify(forTarget(input))),
    approval: (input, caller) => trashReview('event', eventLabel(forTarget(input), caller)),
    description: 'Move a local Calendar event to Trash (after owner approval in chat).\nUse when: the user asks to cancel, delete, or remove a local Calendar event.\nDon\'t use when: rescheduling or editing an event — use calendar.update instead; removing a task or scheduled job — use task.delete or schedule.delete instead.\nArguments: eventId and etag (obtain current values from calendar.read or calendar.refresh).\nReturns: object with trashId (string) to pass to trash.restore if recovering it later.\nSide effects: marks the event deleted in agent_plugin_calendar_events and records a Trash entry (undoable or restorable via trash.restore); does NOT permanently purge it or affect tasks or schedules. Assistant calls ask the owner for approval first.\nFails when: input is invalid (INPUT), the event does not exist or is already trashed (NOT_FOUND), etag does not match the current revision (CHANGED), or an undo is in progress (BUSY).\nKeywords: delete event, cancel meeting, remove appointment. Examples: "Cancel tomorrow\'s dentist appointment"; "Delete the team sync from my calendar".',
    apply: (input, caller) => ({ trashId: remove(forTarget(input), caller) }),
    inverse: (_, caller) => ({ trashId }) => () => {
      if (!trash.restore([trashId], caller.actor).completed.length) throw stale();
    },
  }));
}

type CalendarState = Omit<CalendarContext, 'visibility'>;

function registerNavigation({ registry, command, store, show, changed, newId }: Ports, context: CalendarState) {
  const navigate = (input: z.infer<typeof navigateCalendar>, caller: CalendarCaller) => {
    context.navigation = { ...input, token: newId() };
    show(undefined, caller);
    changed();
    return null;
  };
  registry.register(command({
    id: 'calendar.open', risk: 'local-reversible', input: openCalendar, output: z.null(),
    description: 'Open the Calendar page, optionally focused on a specific view, date, or entry.\nUse when: the user asks to open or view the Calendar, jump to a specific day/week/month/list view, or focus a specific calendar entry.\nDon\'t use when: reading events without changing the screen — use calendar.read or calendar.today instead; stepping prev/next/today — use calendar.navigate instead.\nArguments: optional view (month, week, day, or list), optional date (YYYY-MM-DD), optional id (entry ID from calendar.read; requires date when set).\nReturns: null.\nSide effects: navigates the workspace to the Calendar view (with date and event hash when id and date are given, or updates navigation context); does NOT modify stored events.\nFails when: id is given without date or any argument fails validation (INPUT).\nKeywords: open calendar, show calendar view, jump to date. Examples: "Open my calendar to next Monday"; "Show the week view in Calendar".',
    apply: ({ id, date, view }, caller) => {
      if (id && date) { show(calendarHash(date, id), caller); return null; }
      return date || view ? navigate({ date, view }, caller) : (show(undefined, caller), null);
    },
  }));
  registry.register(command({
    id: 'calendar.navigate', risk: 'local-reversible', input: navigateCalendar, output: z.null(),
    description: 'Change the Calendar view, jump to a date, or step backward, forward, or to today.\nUse when: the user wants to switch between month, week, day, or list views, go to the next or previous period, or jump to today or a date.\nDon\'t use when: focusing a specific entry by ID — use calendar.open instead; reading events without navigating — use calendar.read instead.\nArguments: optional direction (prev, next, or today), optional view (month, week, day, or list), optional date (YYYY-MM-DD).\nReturns: null.\nSide effects: updates Calendar navigation context with a fresh token, shows Calendar, and emits a change event; does NOT alter stored events.\nFails when: direction, view, or date is invalid or unknown fields are passed (INPUT).\nKeywords: switch calendar view, next week, go to today. Examples: "Go to next month on the calendar"; "Switch Calendar to day view".', apply: navigate,
  }));
  registerPanel({ registry, command, store, changed }, context);
}

function registerPanel({ registry, command, store, changed }: Pick<Ports, 'registry' | 'command' | 'store' | 'changed'>, context: CalendarState) {
  registry.register(command({
    id: 'calendar.context', risk: 'read', input: empty, output: z.json(),
    description: 'Read the current Calendar UI state including view, visible date range, selection, side panel tab, and source visibility.\nUse when: checking what date range, view mode, selected entry, or side panel tab is currently shown in Calendar.\nDon\'t use when: listing actual events, task due dates, or schedules — use calendar.read or calendar.today instead.\nArguments: none; pass an empty object {}.\nReturns: CalendarContext with range ({ view, date, bounds } or null), selected (entry ID or null), tab (events or sources), visibility (task, event and schedule booleans), and navigation ({ direction?, view?, date?, token } or null).\nSide effects: none (read-only); does NOT navigate or modify stored data.\nFails when: unexpected fields are provided (INPUT).\nKeywords: calendar state, visible date range, current calendar view. Examples: "What week is open in Calendar right now?"; "Which calendar item is selected?".',
    apply: () => ({ ...context, visibility: store.visibility() }),
  }));
  registry.register(command({
    id: 'calendar.select', risk: 'local-reversible', input: calendarSelection, output: z.null(),
    description: 'Select an entry in the Calendar UI or clear the current selection.\nUse when: highlighting a specific event, task, or schedule entry in Calendar, or clearing the active selection.\nDon\'t use when: jumping to a date or view — use calendar.open or calendar.navigate instead; reading entry details — use calendar.read instead.\nArguments: id (string entry ID from calendar.read up to 1024 chars, or null to clear selection).\nReturns: null.\nSide effects: updates in-memory selected entry, switches the side panel tab to events when id is non-null, and notifies the Calendar view; does NOT modify stored events.\nFails when: id is missing, too long, or has an invalid type (INPUT).\nKeywords: select event, highlight calendar item, clear selection. Examples: "Select that meeting on my calendar"; "Clear the selected calendar entry".',
    apply: ({ id }) => { context.selected = id; if (id) context.tab = 'events'; changed(); return null; },
  }));
  registry.register(command({
    id: 'calendar.tab', risk: 'local-reversible', input: z.strictObject({ tab: calendarPanelTab }), output: z.null(),
    description: 'Switch the Calendar side panel between the Events and Sources tabs.\nUse when: the user wants to view the Calendar side panel\'s Events list or Sources tab.\nDon\'t use when: showing or hiding tasks, events, or schedules — use calendar.visibility instead; changing the main Calendar grid between month, week, day, or list — use calendar.navigate instead.\nArguments: tab (required: events or sources).\nReturns: null.\nSide effects: updates the side panel tab in Calendar context and emits a change notification; does NOT change the main grid or modify stored events.\nFails when: tab is missing or not events or sources (INPUT).\nKeywords: calendar sidebar tab, calendar sources panel, events panel. Examples: "Open the Sources tab in Calendar"; "Show the Events list beside the calendar".',
    apply: ({ tab }) => { context.tab = tab; changed(); return null; },
  }));
  registry.register(command({
    id: 'calendar.visibility', risk: 'local-reversible', input: sourceVisibility, output: z.null(),
    description: 'Show or hide one kind of entry (tasks, events, or schedules) in every Calendar view.\nUse when: the user wants tasks, events, or scheduled jobs to appear on or disappear from the Calendar.\nDon\'t use when: opening the Sources tab — use calendar.tab instead; pausing or deleting a scheduled job — use the schedule commands instead; deleting an event — use calendar.delete instead.\nArguments: source (required: task, event, or schedule) and visible (required boolean).\nReturns: null.\nSide effects: saves the choice for the next start, clears the selection when its kind is hidden, and emits a change notification; does NOT change the entries themselves or what calendar.read returns.\nFails when: source or visible is missing or invalid (INPUT).\nKeywords: show or hide schedules, calendar filter, calendar sources. Examples: "Hide schedules on my calendar"; "Show my tasks on the calendar again".',
    apply: ({ source, visible }) => {
      store.setVisibility(source, visible);
      if (!visible && context.selected?.startsWith(source + ':')) context.selected = null;
      changed();
      return null;
    },
  }));
  registry.register(command({
    id: 'calendar.moveTask', risk: 'local-reversible', input: moveTask, output: z.unknown(), outputSchema: {},
    description: 'Move a task\'s due date to a specific day on the Calendar.\nUse when: the user asks to reschedule a task\'s due date shown on the Calendar to another day.\nDon\'t use when: moving a local Calendar event — use calendar.update instead; editing other task fields besides due-date — use task.update instead.\nArguments: id (required task UUID; obtain taskId from calendar.read or task.list) and date (required YYYY-MM-DD).\nReturns: the updated task result returned by task.update.\nSide effects: updates the task\'s due-date via task.update and notifies the Calendar view; does NOT modify local Calendar events.\nFails when: id is not a valid UUID or date is not YYYY-MM-DD (INPUT), or the delegated task.update fails (UNAVAILABLE, BUSY, or task errors).\nKeywords: move task due date, reschedule task, change due day. Examples: "Move the tax filing task to next Tuesday"; "Push that task due date on my calendar to May 10".',
    apply: async ({ id, date }, caller) => {
      const result = await registry.invoke('task.update', { id, fields: { 'due-date': date } }, caller);
      changed();
      return result;
    },
  }));
}

function todayBounds(timeZone?: string) {
  // Compute today's label in the workspace zone, then locate both local midnights across DST.
  const zone = timeZone ?? systemZone();
  const dayFormat = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: zone });
  const day = dayFormat.format(new Date());
  const utc = Date.parse(day + 'T00:00:00Z');
  const midnight = (target: string, guess: number) => {
    let low = guess - 86_400_000, high = guess + 86_400_000;
    while (high - low > 1) {
      const mid = Math.floor((high + low) / 2);
      if (dayFormat.format(mid) < target) low = mid;
      else high = mid;
    }
    return new Date(high).toISOString();
  };
  const tomorrow = new Date(utc + 86_400_000).toISOString().slice(0, 10);
  return { start: midnight(day, utc), end: midnight(tomorrow, utc + 86_400_000), timeZone: zone, date: day };
}

function registerReads({ registry, command, store, local, carried }: Ports, context: CalendarState) {
  const read = (bounds: Bounds | null) => {
    const entries = bounds ? localEntries(local, bounds) : [];
    if (bounds) entries.push(...store.list(bounds).map((event) => ({
      ...eventOf(event), id: 'event:' + event.id, source: 'event' as const,
    })));
    const { refused, olderVersionChanged } = carried;
    const notice: Record<string, CalendarCarryOver> = refused.length || olderVersionChanged
      ? { carryOver: { refused, olderVersionChanged } } : {};
    return { bounds, entries, canCreate: true, canUpdate: true, ...notice };
  };
  const target = (input: z.infer<typeof readCalendar>) => 'start' in input ? input : input.bounds ?? context.range?.bounds ?? null;
  registry.register(command({
    id: 'calendar.read', risk: 'read', input: readCalendar, output: z.json(),
    description: 'Read local Calendar events, task due dates, and scheduled job occurrences for a date range.\nUse when: checking what is on the user\'s Calendar or getting eventId and etag before calling calendar.update or calendar.delete.\nDon\'t use when: needing only today\'s compact event rows for a DataTable — use calendar.today instead; reading only UI state — use calendar.context instead; updating the published visible range — use calendar.range instead.\nArguments: either direct bounds { start, end, timeZone? } or { bounds?: { start, end, timeZone? } }; start and end are RFC 3339 timestamps with explicit offsets (exclusive end, at most 50 days); omit bounds to use the visible range.\nReturns: object with bounds, entries (local events with eventId/etag/id/source:"event", tasks with taskId/source:"task", and schedules with scheduleId/source:"schedule"), canCreate, canUpdate, and, only when something needs attention, carryOver { refused: saved events that could not be carried over, each with title and reason; olderVersionChanged: true when an older app version changed its own calendar afterwards, and those changes are not shown here } — tell the user about either.\nSide effects: none (read-only); does NOT navigate or modify stored records.\nFails when: timestamps lack offsets, end is not after start, range exceeds 50 days, or timeZone is invalid (INPUT).\nKeywords: check calendar, list events, view schedule. Examples: "What is on my calendar this week?"; "Am I free tomorrow afternoon?".',
    apply: (input) => read(target(input)),
  }));
  registry.register(command({
    id: 'calendar.refresh', risk: 'read', input: readCalendar, output: z.json(),
    description: 'Reload the latest local Calendar events, task due dates, and scheduled occurrences for a date range.\nUse when: re-fetching fresh Calendar entries and current etags after updates or before editing an event.\nDon\'t use when: updating the published Calendar UI range — use calendar.range instead; reading only today\'s table rows — use calendar.today instead.\nArguments: direct bounds { start, end, timeZone? } or { bounds?: { start, end, timeZone? } } with offset-aware RFC 3339 timestamps (exclusive end, at most 50 days); omit to use the visible range.\nReturns: object with bounds, entries (events with eventId/etag, tasks, and schedules), canCreate, and canUpdate.\nSide effects: none (read-only); does NOT change UI context or stored events.\nFails when: bounds are malformed, end is not after start, span exceeds 50 days, or timeZone is invalid (INPUT).\nKeywords: refresh calendar, reload events, latest schedule. Examples: "Refresh my calendar"; "Reload my events for this week".',
    apply: (input) => read(target(input)),
  }));
  registry.register(command({
    id: 'calendar.range', risk: 'read', input: visibleRange.extend({ token: z.string().optional() }), output: z.json(),
    example: { view: 'day', date: '2026-01-01', bounds: { start: '2026-01-01T00:00:00Z', end: '2026-01-02T00:00:00Z' } },
    description: 'Read Calendar entries for a rendered range and publish that range as the active Calendar context.\nUse when: syncing the Calendar UI\'s visible view, anchor date, and bounds while fetching entries for that window.\nDon\'t use when: reading events without altering Calendar UI context — use calendar.read or calendar.refresh instead.\nArguments: view (month, week, day, or list), date (YYYY-MM-DD), bounds ({ start, end, timeZone? } with offset-aware timestamps spanning at most 50 days), and optional token (clears matching pending navigation).\nReturns: object with bounds, entries (events, tasks, schedules), canCreate, and canUpdate.\nSide effects: updates in-memory Calendar context.range and clears matching context.navigation; does NOT modify stored events.\nFails when: view, date, or bounds are invalid or span exceeds 50 days (INPUT).\nKeywords: set calendar range, sync visible range, load calendar window. Examples: "Load the visible week on my calendar"; "Sync the calendar range for March".',
    apply: ({ token, ...range }) => {
      context.range = range;
      if (token && context.navigation?.token === token) context.navigation = null;
      return read(range.bounds);
    },
  }));
  registry.register(command({
    id: 'calendar.today', risk: 'read', input: empty, output: z.json(),
    description: 'Read today\'s local Calendar events formatted as table rows in the workspace time zone.\nUse when: summarizing today\'s local events or binding a Custom page DataTable to today\'s schedule.\nDon\'t use when: reading multi-day ranges, task due dates, schedules, or eventId/etag for editing — use calendar.read instead.\nArguments: none; pass an empty object {}.\nReturns: object with date (YYYY-MM-DD in workspace time zone) and rows (array of [title, start, end, location] tuples for local events only).\nSide effects: none (read-only); does NOT modify stored events or UI state.\nFails when: unexpected fields are supplied (INPUT).\nKeywords: today\'s events, daily agenda, today schedule. Examples: "What is on my calendar today?"; "Show me today\'s appointments".',
    apply: (_, caller) => {
      const { date, ...bounds } = todayBounds(caller.timeZone);
      const result = read(bounds);
      const format = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: bounds.timeZone });
      return { date, rows: result.entries.flatMap((entry) => entry.source === 'event'
        ? [[entry.title, entry.allDay ? entry.start : format.format(new Date(entry.start)),
          entry.allDay ? entry.end : format.format(new Date(entry.end)), entry.location ?? '']] : []) };
    },
  }));
  return { read, findEvent: (id: string) => {
    const event = store.get(id.replace(/^event:/u, ''));
    return event && eventOf(event);
  } };
}

export function registerCalendar(ports: Ports) {
  const context: CalendarState = { range: null, navigation: null, selected: null, tab: 'events' };
  registerWrites(ports);
  registerNavigation(ports, context);
  return registerReads(ports, context);
}
