import { z } from 'zod';
import {
  calendarPanelTab, calendarSelection, createEvent, empty, eventTarget, localEvent, moveTask, navigateCalendar,
  openCalendar, readCalendar, updateEvent, visibleRange,
} from '../core/schemas.mts';
import { calendarHash, type Bounds, type CalendarContext, type CalendarRefusal } from '@difm/contracts/calendar';
import type { CalendarEventFields, TrashActor } from '@difm/contracts';
import type { Caller, CommandRegistry, defineCommand } from '@difm/commands';
import { collection, eventOf, fieldsOf, revisionOf, type CalendarStore, type Row } from '../adapters/store.mts';
import { localEntries, type LocalSources } from '../core/sources.mts';
import { eventTiming } from '../core/timing.mts';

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
  store: CalendarStore; trash: CalendarTrash; local: LocalSources;
  changed(): void; newId(): string;
  show(href: string | undefined, caller: CalendarCaller): void;
};

const systemZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function findActive(store: CalendarStore, id: string) {
  const row = store.get(id);
  return row && !row.deleted ? row : undefined;
}

function registerWrites({ registry, command, store, trash, changed, stale, refuse }: Ports) {
  const forTarget = ({ eventId, etag }: z.infer<typeof eventTarget>) => {
    const row = findActive(store, eventId);
    if (!row) throw refuse('NOT_FOUND');
    if (revisionOf(row) !== etag) throw refuse('CHANGED');
    return row;
  };
  const remove = (row: Row, caller: CalendarCaller) => {
    trash.move(collection, [row.id], caller);
    return trash.idFor(collection, row.id)!;
  };
  const inverseTarget = (event: { eventId: string; etag: string }) => {
    const row = findActive(store, event.eventId);
    if (!row || revisionOf(row) !== event.etag) throw stale();
    return row;
  };

  registry.register(command({
    id: 'calendar.create', risk: 'local-reversible', input: createEvent, output: localEvent,
    description: 'Save an event locally in the in-app Calendar. Use local date-times in timeZone (default: workspace zone), explicit offset timestamps, or dates with an exclusive end for all-day. Omit end for a one-hour event or one all-day date. Confirm the local save without substituting a task or reminder.',
    apply: (input, caller) => {
      const timeZone = input.timeZone ?? caller.timeZone ?? systemZone();
      const row = store.create({ ...input, ...eventTiming(input, timeZone, refuse) });
      changed();
      return eventOf(row);
    },
    inverse: (_, caller) => (event) => () => { remove(inverseTarget(event), caller); },
  }));
  registry.register(command({
    id: 'calendar.update', risk: 'local-reversible', input: updateEvent, output: localEvent,
    description: 'Edit a local Calendar event by eventId and etag from calendar.read or calendar.refresh. Pass only start to move the event and keep its duration. Pass both start and end to change between timed and all-day. Local date-times use timeZone or the workspace zone.',
    apply: ({ eventId, etag, ...changes }, caller) => {
      const row = forTarget({ eventId, etag });
      const timeZone = changes.timeZone ?? (changes.start || changes.end ? caller.timeZone : undefined)
        ?? row.time_zone ?? caller.timeZone ?? systemZone();
      const fields: CalendarEventFields = { ...fieldsOf(row), ...changes, ...eventTiming(changes, timeZone, refuse, row) };
      const next = store.update(row, fields);
      changed();
      return eventOf(next);
    },
    inverse: (input) => {
      const previous = fieldsOf(forTarget(input));
      return (event) => () => { store.update(inverseTarget(event), previous); changed(); };
    },
  }));
  registry.register(command({
    id: 'calendar.delete', risk: 'local-reversible', input: eventTarget, output: z.object({ trashId: z.string() }),
    description: 'Move a local Calendar event to Trash by eventId and etag from calendar.read. Undo or restore it with trash.restore.',
    apply: (input, caller) => ({ trashId: remove(forTarget(input), caller) }),
    inverse: (_, caller) => ({ trashId }) => () => {
      if (!trash.restore([trashId], caller.actor).completed.length) throw stale();
    },
  }));
}

function registerNavigation({ registry, command, store, show, changed, newId }: Ports, context: CalendarContext) {
  const navigate = (input: z.infer<typeof navigateCalendar>, caller: CalendarCaller) => {
    context.navigation = { ...input, token: newId() };
    show(undefined, caller);
    changed();
    return null;
  };
  registry.register(command({
    id: 'calendar.open', risk: 'local-reversible', input: openCalendar, output: z.null(),
    description: 'Open Calendar. Optionally choose a view and date, or a date and entry ID from calendar.read.',
    apply: ({ id, date, view }, caller) => {
      if (id && date) { show(calendarHash(date, id), caller); return null; }
      return date || view ? navigate({ date, view }, caller) : (show(undefined, caller), null);
    },
  }));
  registry.register(command({
    id: 'calendar.navigate', risk: 'local-reversible', input: navigateCalendar, output: z.null(),
    description: 'Choose a Calendar view or date, or navigate prev, next or today.', apply: navigate,
  }));
  registry.register(command({
    id: 'calendar.context', risk: 'read', input: empty, output: z.json(),
    description: 'Read the current Calendar view, visible date range, selection, side panel tab, and visibility of tasks, events and schedules.',
    apply: () => ({ ...context }),
  }));
  registry.register(command({
    id: 'calendar.select', risk: 'local-reversible', input: calendarSelection, output: z.null(),
    description: 'Select an entry by calendar.read ID or pass null to clear it.',
    apply: ({ id }) => { context.selected = id; if (id) context.tab = 'events'; changed(); return null; },
  }));
  registry.register(command({
    id: 'calendar.tab', risk: 'local-reversible', output: z.null(),
    input: z.strictObject({
      tab: calendarPanelTab,
      visibility: z.strictObject({ source: z.enum(['task', 'event', 'schedule']), visible: z.boolean() }).optional(),
    }),
    description: 'Choose the Events or Sources tab and optionally show or hide one source. Visibility persists and does not filter calendar.read.',
    apply: ({ tab, visibility }) => {
      if (visibility) {
        const { source, visible } = visibility;
        store.setVisibility(source, visible);
        context.visibility = { ...context.visibility, [source]: visible };
        if (!visible && context.selected?.startsWith(source + ':')) context.selected = null;
      }
      context.tab = tab;
      changed();
      return null;
    },
  }));
  registry.register(command({
    id: 'calendar.moveTask', risk: 'local-reversible', input: moveTask, output: z.unknown(), outputSchema: {},
    description: 'Move a task due date to a Calendar day. Get its taskId from calendar.read.',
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

function registerReads({ registry, command, store, local }: Ports, context: CalendarContext) {
  const read = (bounds: Bounds | null) => {
    const entries = bounds ? localEntries(local, bounds) : [];
    if (bounds) entries.push(...store.list(bounds).map((row) => ({
      ...eventOf(row), id: 'event:' + row.id, source: 'event' as const,
    })));
    return { bounds, entries, canCreate: true, canUpdate: true };
  };
  const target = (input: z.infer<typeof readCalendar>) => 'start' in input ? input : input.bounds ?? context.range?.bounds ?? null;
  registry.register(command({
    id: 'calendar.read', risk: 'read', input: readCalendar, output: z.json(),
    description: 'Read local Calendar events, task due dates and schedule occurrences. Use offset-aware bounds (at most 50 days), or omit for the visible range. Get eventId and etag here for editing.',
    apply: (input) => read(target(input)),
  }));
  registry.register(command({
    id: 'calendar.refresh', risk: 'read', input: readCalendar, output: z.json(),
    description: 'Read the latest local Calendar events, tasks and schedules. Accepts direct or nested bounds with an exclusive end.',
    apply: (input) => read(target(input)),
  }));
  registry.register(command({
    id: 'calendar.range', risk: 'read', input: visibleRange.extend({ token: z.string().optional() }), output: z.json(),
    example: { view: 'day', date: '2026-01-01', bounds: { start: '2026-01-01T00:00:00Z', end: '2026-01-02T00:00:00Z' } },
    description: 'Read a rendered Calendar range and publish its visible context.',
    apply: ({ token, ...range }) => {
      context.range = range;
      if (token && context.navigation?.token === token) context.navigation = null;
      return read(range.bounds);
    },
  }));
  registry.register(command({
    id: 'calendar.today', risk: 'read', input: empty, output: z.json(),
    description: 'Read today’s local Calendar event rows in the workspace time zone. Bind a Custom page DataTable to calendar.today and select [rows].',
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
    const row = findActive(store, id.replace(/^event:/u, ''));
    return row && eventOf(row);
  } };
}

export function registerCalendar(ports: Ports) {
  const context: CalendarContext = { range: null, navigation: null, selected: null, tab: 'events', visibility: ports.store.visibility() };
  registerWrites(ports);
  registerNavigation(ports, context);
  return registerReads(ports, context);
}
