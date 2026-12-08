import { z } from 'zod';
import {
  advancedCalendar, calendarApproval, calendarPanelTab, calendarSelection, connectCalendar,
  connectResult, connectionStatus, createEvent, empty, eventTarget, localEvent, moveTask, navigateCalendar,
  openCalendar, readCalendar, syncTarget, updateEvent, visibleRange,
} from '../core/schemas.mts';
import { calendarHash, type Bounds, type CalendarContext, type CalendarRefusal } from '@difm/contracts/calendar';
import type { CalendarEventFields, TrashActor } from '@difm/contracts';
import type { Caller, CommandRegistry, defineCommand } from '@difm/commands';
import { collection, eventOf, fieldsOf, revisionOf, type CalendarStore, type Row } from '../adapters/store.mts';
import type { startSync } from '../adapters/sync.mts';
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
  store: CalendarStore; trash: CalendarTrash; sync: ReturnType<typeof startSync>; local: LocalSources;
  changed(): void; newId(): string;
  show(href: string | undefined, caller: CalendarCaller): void;
};

function timing({ start, end }: { start: string; end: string }) {
  return { start, end, allDay: start.length === 10 };
}

function findActive(store: CalendarStore, id: string) {
  const row = store.get(id);
  return row && !row.deleted ? row : undefined;
}

function registerWrites({ registry, command, store, sync, trash, changed, stale, refuse }: Ports) {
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
  const touched = () => { changed(); sync.kick(); };
  const output = (row: Row) => eventOf(row, sync.linked());
  const inverseTarget = (event: { eventId: string; etag: string }) => {
    const row = findActive(store, event.eventId);
    if (!row || revisionOf(row) !== event.etag) throw stale();
    return row;
  };

  registry.register(command({
    id: 'calendar.create', risk: 'local-reversible', input: createEvent, output: localEvent,
    description: 'Save an appointment, meeting, call or other event locally in the in-app Calendar, from any page. Use RFC 3339 times with offsets, or two dates with an exclusive end for all-day. When googleConnected is false, say it was saved here and offer to connect Google Calendar to sync it. Do not use tasks or schedules as substitutes.',
    apply: ({ sendUpdates, ...input }, caller) => {
      const row = store.create({ ...input, ...timing(input), timeZone: input.timeZone ?? caller.timeZone }, sendUpdates);
      touched();
      return output(row);
    },
    inverse: (_, caller) => (event) => () => { remove(inverseTarget(event), caller); },
  }));
  registry.register(command({
    id: 'calendar.update', risk: 'local-reversible', input: updateEvent, output: localEvent,
    description: 'Edit a local Calendar event by eventId and etag from calendar.read or calendar.refresh. Title, notes, location and timezone are optional. If changing the time give both start and end. A connected Google account will sync the edit.',
    apply: ({ eventId, etag, sendUpdates, ...changes }) => {
      const row = forTarget({ eventId, etag });
      const fields: CalendarEventFields = { ...fieldsOf(row), ...changes };
      const next = store.update(row, { ...fields, ...timing(fields) }, sendUpdates);
      touched();
      return output(next);
    },
    inverse: (input) => {
      const previous = fieldsOf(forTarget(input));
      return (event) => () => { store.update(inverseTarget(event), previous, 'none'); touched(); };
    },
  }));
  registry.register(command({
    id: 'calendar.delete', risk: 'local-reversible', input: eventTarget, output: z.object({ trashId: z.string() }),
    description: 'Move a local Calendar event to Trash by eventId and etag from calendar.read. Undo or restore it with trash.restore. A connected Google account will sync the deletion.',
    apply: (input, caller) => ({ trashId: remove(forTarget(input), caller) }),
    inverse: (_, caller) => ({ trashId }) => () => {
      if (!trash.restore([trashId], caller.actor).completed.length) throw stale();
    },
  }));
}

function registerConnection({ registry, command, sync, show, changed }: Ports, context: CalendarContext) {
  registry.register(command({
    id: 'calendar.connect', risk: 'local-reversible', input: connectCalendar, output: connectResult,
    description: 'Connect Google Calendar using Sign in with Google. Open the browser consent screen only after the user asks to connect. If needs-upload-choice is returned, ask once whether to upload the existing local events and call again with uploadExisting true or false. Explain the user completes Google consent in the browser.',
    apply: (input) => sync.connect(input),
  }));
  registry.register(command({
    id: 'calendar.connectAdvanced', risk: 'secret', input: advancedCalendar, output: connectResult, uiOnly: true,
    humanStep: { reason: 'human-secret', hint: 'Enter the Desktop OAuth credentials in Calendar → Sources → Advanced. Do not paste them in chat.', assistedBy: 'calendar.setup' },
    description: 'Sign in with your own Desktop OAuth client using the Advanced Calendar form.',
    apply: ({ uploadExisting, ...advanced }) => sync.connect({ advanced, uploadExisting }),
  }));
  registry.register(command({
    id: 'calendar.setup', risk: 'local-reversible', input: empty, output: z.null(),
    description: 'Open the Calendar Sources side panel for connection settings and Advanced setup.',
    apply: (_, caller) => { context.tab = 'sources'; show(undefined, caller); changed(); return null; },
  }));
  registry.register(command({
    id: 'calendar.disconnect', risk: 'external', input: empty, output: z.null(),
    description: 'Disconnect Google Calendar and stop sync, keeping local event copies. This requires owner approval in chat.',
    apply: async () => { await sync.disconnect(); return null; },
  }));
  registry.register(command({
    id: 'calendar.cancelConnect', risk: 'local-reversible', input: empty, output: z.null(),
    description: 'Cancel an in-progress Google Calendar sign-in without changing local events.',
    apply: () => { sync.cancelConnect(); return null; },
  }));
  registry.register(command({
    id: 'calendar.setApproval', risk: 'external', input: calendarApproval, output: z.null(),
    description: 'Change whether Google Calendar outbound sync batches require approval. Never change this setting without the owner asking.',
    apply: ({ required }) => { sync.setApproval(required); return null; },
  }));
  registry.register(command({
    id: 'calendar.approveSync', risk: 'external', input: syncTarget, output: z.null(), requiresRendererApproval: true,
    description: 'Review and approve the currently pending Google Calendar writes. Use the revision from calendar.status.',
    revision: () => sync.status().revision,
    approval: () => ({ title: 'Sync changes to Google Calendar', confirmLabel: 'Sync',
      detail: sync.pending().map((row) => [row.pending, row.title || 'Deleted event', row.start].join(' · ')).join('\n') }),
    apply: async ({ revision }) => { await sync.approve(revision); return null; },
  }));
  registry.register(command({
    id: 'calendar.status', risk: 'read', input: empty, output: connectionStatus,
    description: 'Check Calendar Google sync connection, upload choice, approval policy and pending count. Events can always be saved locally.',
    apply: sync.status,
  }));
}

function registerNavigation({ registry, command, show, changed, newId }: Ports, context: CalendarContext) {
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
    description: 'Read the current Calendar view, visible date range, selection, and side panel tab.',
    apply: () => ({ ...context }),
  }));
  registry.register(command({
    id: 'calendar.select', risk: 'local-reversible', input: calendarSelection, output: z.null(),
    description: 'Select an entry by calendar.read ID or pass null to clear it.',
    apply: ({ id }) => { context.selected = id; if (id) context.tab = 'events'; changed(); return null; },
  }));
  registry.register(command({
    id: 'calendar.tab', risk: 'local-reversible', input: z.strictObject({ tab: calendarPanelTab }), output: z.null(),
    description: 'Switch the Calendar side panel between Events and Sources.',
    apply: ({ tab }) => { context.tab = tab; changed(); return null; },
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
  const zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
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

function registerReads({ registry, command, store, sync, local }: Ports, context: CalendarContext) {
  const read = (bounds: Bounds | null) => {
    const entries = bounds ? localEntries(local, bounds) : [];
    if (bounds) entries.push(...store.list(bounds).map((row) => ({
      ...eventOf(row, sync.linked()), id: 'event:' + row.id, source: 'event' as const,
    })));
    return { ...sync.status(), bounds, entries, sync: sync.health(), canCreate: true, canUpdate: true };
  };
  const refresh = async (bounds: Bounds | null, signal?: AbortSignal) => { await sync.run(); signal?.throwIfAborted(); return read(bounds); };
  const target = (input: z.infer<typeof readCalendar>) => 'start' in input ? input : input.bounds ?? context.range?.bounds ?? null;
  registry.register(command({
    id: 'calendar.read', risk: 'read', input: readCalendar, output: z.json(),
    description: 'Read local Calendar events, task due dates and schedule occurrences. Use offset-aware bounds (at most 50 days), or omit for the visible range. Get eventId and etag here for editing.',
    apply: (input) => read(target(input)),
  }));
  registry.register(command({
    id: 'calendar.refresh', risk: 'read', input: readCalendar, output: z.json(),
    description: 'Refresh sync if connected and read local Calendar events, tasks and schedules. Accepts direct or nested bounds with an exclusive end.',
    apply: (input, caller) => refresh(target(input), caller.signal),
  }));
  registry.register(command({
    id: 'calendar.range', risk: 'read', input: visibleRange.extend({ token: z.string().optional() }), output: z.json(),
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
      return { date, google: result.google, rows: result.entries.flatMap((entry) => entry.source === 'event'
        ? [[entry.title, entry.allDay ? entry.start : format.format(new Date(entry.start)),
          entry.allDay ? entry.end : format.format(new Date(entry.end)), entry.location ?? '']] : []) };
    },
  }));
  return { read, refresh, findEvent: (id: string) => {
    const row = findActive(store, id.replace(/^event:/u, ''));
    return row && eventOf(row, sync.linked());
  } };
}

export function registerCalendar(ports: Ports) {
  const context: CalendarContext = { range: null, navigation: null, selected: null, tab: 'events' };
  registerWrites(ports);
  registerConnection(ports, context);
  registerNavigation(ports, context);
  return registerReads(ports, context);
}
