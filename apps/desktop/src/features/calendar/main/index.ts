import { randomUUID } from 'node:crypto';
import { CommandRefusal, defineCommand, type Command } from '@difm/commands';
import { z } from 'zod';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { CommandCaller, DesktopRegistry } from '../../../main/commands/service.ts';
import {
  calendarChannel, calendarHash, calendarPanelTab, calendarSelection, CalendarRefusal, createEvent, empty, googleEvent, moveTask,
  navigateCalendar, openCalendar, readCalendar, updateEvent, visibleRange,
  type Bounds, type CalendarContext,
} from '../contracts/index.ts';
import { draftId } from './provider.ts';
import type { CalendarProvider } from '@difm/contracts';
import type { LocalSources } from './sources.ts';
import { calendarData } from './data.ts';

const command = defineCommand<CommandCaller>();
const appliedEvent = z.object({ event: googleEvent });
const writeStatus = z.object({ google: z.enum(['unavailable', 'read', 'write']), canCreate: z.boolean(), canUpdate: z.boolean() });

type Ports = {
  registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void; user: () => CommandCaller;
  changed: () => void; show: (href: string | undefined, caller: CommandCaller) => void; provider: CalendarProvider<AbortSignal>; local: LocalSources;
  mayWrite: (caller: CommandCaller) => boolean;
  report?: (incident: { operation: string; error: unknown }) => void;
};

async function restoreCalendar(provider: Ports['provider'], signal: AbortSignal) {
  if (provider.access().level !== 'unavailable') return;
  try { await provider.restore(signal); }
  catch (error) {
    if (signal.aborted) throw error;
    throw new CalendarRefusal('RECONNECT');
  }
}

const commandSignal = (caller: CommandCaller) => caller.signal ?? AbortSignal.timeout(30_000);

function prepareWrite({ provider, mayWrite }: Ports, write: Command<CommandCaller>): Command<CommandCaller> {
  return { ...write, prepare: (input, caller) => {
    const prepared = write.prepare(input, caller);
    return { ...prepared, quote: async () => {
      if (!mayWrite(caller)) throw new CalendarRefusal('READ_ONLY');
      await restoreCalendar(provider, commandSignal(caller));
      return { description: write.info.description, payload: input };
    } };
  } };
}

function bindWrites({ provider, mayWrite, report }: Ports, data: ReturnType<typeof calendarData>, currentBounds: () => Bounds | null) {
  const validate = (caller: CommandCaller, name: 'create' | 'update') => {
    if (!mayWrite(caller)) throw new CalendarRefusal('READ_ONLY');
    const access = provider.access();
    if (access.level === 'unavailable') throw new CalendarRefusal('CONNECT');
    if (!access[name === 'create' ? 'canCreate' : 'canUpdate']) throw new CalendarRefusal('WRITE');
  };
  // Each approved action binds to the live account session. Reconnecting requires a new review.
  let binding: unknown;
  let revision = 0;
  const accessRevision = (name: 'create' | 'update') => (_: unknown, caller: CommandCaller) => {
    validate(caller, name);
    const access = provider.access();
    if (access.binding !== binding) { revision++; binding = access.binding; }
    return String(revision);
  };
  const apply = async (name: 'create' | 'update', args: Record<string, unknown>, caller: CommandCaller, draft = false) => {
    const signal = commandSignal(caller);
    // The Calendar editor already obtained confirmation. Chat restores before showing its approval.
    if (caller.actor === 'user') await restoreCalendar(provider, signal);
    validate(caller, name);
    const access = provider.access().binding;
    let request = args;
    if (draft) {
      const result = z.object({ draft: draftId }).parse(await provider.propose(args, signal));
      request = { ...args, ...result.draft };
    }
    validate(caller, name);
    if (provider.access().binding !== access) throw new CommandRefusal('CHANGED');
    const { event } = appliedEvent.parse(await provider.call(name, request, signal));
    data.written(event);
    void data.refresh(currentBounds()).catch((error: unknown) => report?.({ operation: 'calendar.refresh_after_write', error }));
    return event;
  };
  return { accessRevision, apply };
}

function registerWrites(ports: Ports, data: ReturnType<typeof calendarData>, currentBounds: () => Bounds | null) {
  const { accessRevision, apply } = bindWrites(ports, data, currentBounds);
  const register = (write: Command<CommandCaller>) => ports.registry.register(prepareWrite(ports, write));
  register(command({
    id: 'calendar.create', risk: 'external', input: createEvent, output: googleEvent,
    description: 'Add, put, book or schedule an appointment, meeting, lunch or call on my Calendar from any page. Saves to the primary Google Calendar after approval. Check calendar.status when access is unclear. Use RFC 3339 times with offsets, or two dates with an exclusive end for all-day events. Include a location when specified.',
    revision: accessRevision('create'), approval: (input) => ({
      title: 'Create on Google Calendar', detail: JSON.stringify({ calendar: 'primary', ...input }, null, 2), confirmLabel: 'Approve',
    }),
    apply: (args, caller) => apply('create', args, caller, true),
  }));
  register(command({
    id: 'calendar.update', risk: 'external', input: updateEvent, output: googleEvent,
    description: 'Move, resize or rename a primary Google Calendar event after approval. Use calendar.read or calendar.refresh to find its eventId and ETag. End dates for all-day events are exclusive.',
    revision: accessRevision('update'), approval: (input) => ({
      title: 'Update Google Calendar event', detail: JSON.stringify({ calendar: 'primary', ...input }, null, 2), confirmLabel: 'Approve',
    }),
    apply: (args, caller) => apply('update', args, caller),
  }));
}

function registerSelection({ registry, changed }: Ports, context: CalendarContext) {
  registry.register(command({
    id: 'calendar.select', risk: 'local-reversible', input: calendarSelection, output: z.null(),
    description: 'Select an entry in the Calendar Events tab by its calendar.read ID, or pass null to clear it.',
    apply: ({ id }) => { context.selected = id; if (id) context.tab = 'events'; changed(); return null; },
  }));
  registry.register(command({
    id: 'calendar.tab', risk: 'local-reversible', input: z.strictObject({ tab: calendarPanelTab }), output: z.null(),
    description: 'Switch the Calendar side panel between events and sources.',
    apply: ({ tab }) => { context.tab = tab; changed(); return null; },
  }));
  registry.register(command({
    id: 'calendar.moveTask', risk: 'local-reversible', input: moveTask, output: z.unknown(), outputSchema: {},
    description: 'Move a task due date to a calendar day. Get taskId from calendar.read. Use YYYY-MM-DD.',
    apply: async ({ id, date }, caller) => {
      const result = await registry.invoke('task.update', { id, fields: { 'due-date': date } }, caller);
      changed();
      return result;
    },
  }));
}

function localBoundary(day: Date) {
  const stamp = new Date(day.getTime() - day.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
  const offset = Math.abs(day.getTimezoneOffset());
  const digits = (n: number) => String(n).padStart(2, '0');
  return stamp + (day.getTimezoneOffset() <= 0 ? '+' : '-') + digits(Math.floor(offset / 60)) + ':' + digits(offset % 60);
}

function registerReads({ registry, provider, mayWrite }: Ports, data: ReturnType<typeof calendarData>, context: CalendarContext) {
  registry.register(command({
    id: 'calendar.status', risk: 'read', input: empty, output: writeStatus,
    description: 'Check from any page whether Google Calendar is connected and whether this chat can add or change events. Calendar displays local tasks and schedules but has no standalone local events.',
    apply: async (_, caller) => {
      await restoreCalendar(provider, commandSignal(caller));
      const { level: google, canCreate, canUpdate } = provider.access();
      const allowed = mayWrite(caller);
      return { google, canCreate: allowed && canCreate, canUpdate: allowed && canUpdate };
    },
  }));
  registry.register(command({
    id: 'calendar.today', risk: 'read', input: empty, output: z.json(),
    description: 'Read today’s synced calendar events as table rows in workspace time. Bind a Custom page DataTable rows slot to calendar.today with empty args and select [rows]. Columns: Event, Start, End, Location.',
    apply: async (_, { signal }) => {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const result = await data.refresh({ start: localBoundary(start), end: localBoundary(end), timeZone }, signal);
      if (result.sync === 'error') throw new Error('Calendar could not refresh today’s events. Check the Calendar connection.');
      const format = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone });
      return { rows: result.entries.flatMap((entry) => entry.source === 'google'
        ? [[entry.title, entry.allDay ? entry.start : format.format(new Date(entry.start)),
          entry.allDay ? entry.end ?? '' : entry.end ? format.format(new Date(entry.end)) : '', entry.location ?? '']] : []),
        date: localBoundary(start).slice(0, 10), google: result.google };
    },
  }));
  const target = (input: z.infer<typeof readCalendar>) => 'start' in input ? input : input.bounds ?? context.range?.bounds ?? null;
  registry.register(command({
    id: 'calendar.read', risk: 'read', input: readCalendar, output: z.json(),
    description: 'Read tasks with due dates, scheduled occurrences, and the latest synced Google events. Dense schedules appear as one all-day marker per day with a recurrence field. Omit bounds to read the visible range. Use schedule.overview for schedule definitions and calendar.refresh for fresh Google data.',
    apply: (input) => data.read(target(input)),
  }));
  registry.register(command({
    id: 'calendar.refresh', risk: 'read', input: readCalendar, output: z.json(),
    description: 'Read all pages of Google events plus tasks and scheduled occurrences. Pass {start, end} with RFC 3339 offsets and an exclusive end, or {} for the visible Calendar range. The {bounds: {start, end}} form also works.',
    apply: (input, caller) => data.refresh(target(input), caller.signal),
  }));
}

export function registerCalendar(ports: Ports) {
  const { registry, show, changed } = ports;
  const context: CalendarContext = { range: null, navigation: null, selected: null, tab: 'events' };
  const data = calendarData(ports);
  const navigation = (input: z.infer<typeof navigateCalendar>, caller: CommandCaller) => {
    context.navigation = { ...input, token: randomUUID() };
    show(undefined, caller);
    changed();
    return null;
  };
  registry.register(command({
    id: 'calendar.open', risk: 'local-reversible', input: openCalendar, output: z.null(),
    description: 'Open the Calendar page. Optionally choose month, week, day or list view and a YYYY-MM-DD date. Pass the calendar.read entry ID and date to open that item in Day view.',
    apply: ({ id, date, view }, caller) => {
      if (id && date) { show(calendarHash(date, id), caller); return null; }
      return date || view ? navigation({ date, view }, caller) : (show(undefined, caller), null);
    },
  }));
  registry.register(command({
    id: 'calendar.navigate', risk: 'local-reversible', input: navigateCalendar, output: z.null(),
    description: 'Change the Calendar view or date, or navigate prev, next or today. Use calendar.context to see the visible date range.',
    apply: navigation,
  }));
  registry.register(command({
    id: 'calendar.range', risk: 'read', input: visibleRange.extend({ token: z.string().optional() }), output: z.json(),
    description: 'Read and refresh a rendered Calendar range. Give the view, anchor date and offset-aware bounds with an exclusive end. Use calendar.refresh for an arbitrary read without changing visible context.',
    apply: ({ token, ...range }, caller) => {
      context.range = range;
      if (token && context.navigation?.token === token) context.navigation = null;
      return data.refresh(range.bounds, caller.signal);
    },
  }));
  registry.register(command({
    id: 'calendar.context', risk: 'read', input: empty, output: z.json(),
    description: 'Read the current Calendar view, visible date range, selected entry ID, and Events or Sources tab.',
    apply: () => ({ ...context }),
  }));
  registerReads(ports, data, context);
  registerSelection(ports, context);
  registerWrites(ports, data, () => context.range?.bounds ?? null);
  registerIpc(ports);
  return data;
}

function registerIpc({ registry, ...ports }: Ports) {
  const action = z.enum(['open', 'navigate', 'range', 'context', 'read', 'refresh', 'select', 'tab', 'create', 'update', 'moveTask']);
  const request = z.strictObject({ action, input: z.unknown().optional() });
  ports.ipcMain.handle(calendarChannel, (event, raw: unknown) => {
    ports.assertSender({ event });
    const { action, input } = request.parse(raw);
    return registry.invoke('calendar.' + action, input ?? {}, ports.user());
  });
}
