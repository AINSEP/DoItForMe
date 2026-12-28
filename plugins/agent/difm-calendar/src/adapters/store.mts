import type { DatabaseSync } from 'node:sqlite';
import { createSqliteCalendarCore, createSqliteCalendarStore } from '@jini-ai/agent-plugins/calendar/lib/sqlite-store.mjs';
import type { CalendarEvent, CalendarEventInput, CalendarEventPatch } from '@jini-ai/agent-plugins/calendar/lib/types.d.ts';
import type { CalendarEventFields } from '@difm/contracts';
import type { Bounds, CalendarRefusal, CalendarSource, LocalEvent } from '@difm/contracts/calendar';

export const collection = 'calendarEvent';
/** The id the app already gives its other Jini stores. */
export const workspaceId = 'difm';

export const fieldsOf = (event: CalendarEvent): CalendarEventFields => ({
  title: event.title, start: event.start, end: event.end, allDay: event.allDay,
  ...(event.timeZone ? { timeZone: event.timeZone } : {}), ...(event.location ? { location: event.location } : {}),
  ...(event.notes ? { notes: event.notes } : {}),
});
export function eventOf(event: CalendarEvent): LocalEvent {
  return { ...fieldsOf(event), eventId: event.id, etag: event.etag };
}

type Refuse = (code: CalendarRefusal['code']) => Error;
const shared = ['NOT_FOUND', 'CHANGED', 'TIME_GAP', 'TIME_AMBIGUOUS', 'INVALID_SPAN'] as const;

function translated(error: unknown, refuse: Refuse) {
  const { name, code } = error as { name?: unknown; code?: unknown };
  const known = name === 'CalendarRefusal' && shared.find((item) => item === code);
  return known ? refuse(known) : error;
}

/** Jini refuses a key that is present and undefined. */
function defined<T extends object>(event: T) {
  return Object.fromEntries(Object.entries(event).filter(([, value]) => value !== undefined)) as T;
}

function sourceVisibility(db: DatabaseSync) {
  const visibility = db.prepare('SELECT source, visible FROM difm_calendar_visibility');
  const setVisibility = db.prepare(`INSERT INTO difm_calendar_visibility (source, visible) VALUES (?, ?)
    ON CONFLICT(source) DO UPDATE SET visible = excluded.visible`);
  return {
    visibility: () => {
      const flags: Record<CalendarSource, boolean> = { task: true, event: true, schedule: false };
      for (const row of visibility.all()) flags[row.source as CalendarSource] = Boolean(row.visible);
      return flags;
    },
    setVisibility: (source: CalendarSource, visible: boolean) => { setVisibility.run(source, Number(visible)); },
  };
}

/** Reads and Trash changes are synchronous, so they join the caller's transaction. */
function trashStore(core: ReturnType<typeof createSqliteCalendarCore>, refuse: Refuse) {
  const sync = <T,>(work: () => T) => {
    try { return work(); }
    catch (error) { throw translated(error, refuse); }
  };
  const found = (event: CalendarEvent | undefined) => {
    if (!event) throw refuse('NOT_FOUND');
    return { id: event.id, etag: event.etag };
  };
  return {
    get: (id: string) => sync(() => core.get({ id })),
    list: (bounds: Bounds) => sync(() => core.list(bounds)),
    remove: (id: string) => { sync(() => core.remove(found(core.get({ id })))); },
    restore: (id: string) => { sync(() => core.restore(found(core.tombstone({ id })))); },
    purge: (id: string, legacyTombstone: boolean) => {
      sync(() => {
        const tombstone = core.tombstone({ id });
        if (!tombstone && legacyTombstone && !core.get({ id })) return;
        core.purge(found(tombstone));
      });
    },
  };
}

/** Opening the Jini store prepares its tables, so build this once and never inside a transaction. */
export function calendarStore(db: DatabaseSync, { refuse, report }: { refuse: Refuse; report(error: unknown): void }) {
  const core = createSqliteCalendarCore({ db, workspaceId, report });
  const store = createSqliteCalendarStore({ db, workspaceId, report });
  const settle = async <T,>(work: Promise<T>) => {
    try { return await work; }
    catch (error) { throw translated(error, refuse); }
  };
  return {
    ...trashStore(core, refuse),
    ...sourceVisibility(db),
    importEvents: store.importEvents,
    create: (event: CalendarEventInput) => settle(store.create({ event: defined(event) })),
    update: ({ id, etag }: { id: string; etag: string }, event: CalendarEventPatch) =>
      settle(store.update({ id, etag, event: defined(event) })),
  };
}

export type CalendarStore = ReturnType<typeof calendarStore>;
