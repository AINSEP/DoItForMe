import type { DatabaseSync } from 'node:sqlite';
import type { CalendarEventFields } from '@difm/contracts';
import type { Bounds, CalendarSource, LocalEvent } from '@difm/contracts/calendar';
import { dayBounds } from '../core/sources.mts';

export const collection = 'calendarEvent';
export type Row = {
  id: string; title: string; start: string; end: string; all_day: number;
  time_zone: string | null; location: string | null; notes: string | null; updated: number;
  deleted: number;
};
export const revisionOf = (row: Row) => String(row.updated);
export const fieldsOf = (row: Row): CalendarEventFields => ({
  title: row.title, start: row.start, end: row.end, allDay: Boolean(row.all_day),
  ...(row.time_zone ? { timeZone: row.time_zone } : {}), ...(row.location ? { location: row.location } : {}),
  ...(row.notes ? { notes: row.notes } : {}),
});
export function eventOf(row: Row): LocalEvent {
  return { ...fieldsOf(row), eventId: row.id, etag: revisionOf(row) };
}
function values(event: CalendarEventFields) {
  return [event.title, event.start, event.end, Number(event.allDay), event.timeZone || null, event.location || null, event.notes || null] as const;
}
const tick = (previous: number) => Math.max(previous + 1, Date.now());

export function calendarStore(db: DatabaseSync, newId: () => string) {
  const byId = db.prepare('SELECT * FROM difm_calendar_events WHERE id = ?');
  const active = db.prepare('SELECT * FROM difm_calendar_events WHERE deleted = 0 AND ((all_day = 1 AND start < ? AND end > ?) OR (all_day = 0 AND julianday(start) < julianday(?) AND julianday(end) > julianday(?)))');
  const insert = db.prepare(`INSERT INTO difm_calendar_events (id, title, start, end, all_day, time_zone, location, notes, updated)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const update = db.prepare(`UPDATE difm_calendar_events SET title = ?, start = ?, end = ?, all_day = ?, time_zone = ?,
    location = ?, notes = ?, updated = ? WHERE id = ?`);
  const drop = db.prepare('UPDATE difm_calendar_events SET deleted = 1, updated = ? WHERE id = ?');
  const restore = db.prepare('UPDATE difm_calendar_events SET deleted = 0, updated = ? WHERE id = ?');
  const discard = db.prepare('DELETE FROM difm_calendar_events WHERE id = ?');
  const visibility = db.prepare('SELECT source, visible FROM difm_calendar_visibility');
  const setVisibility = db.prepare(`INSERT INTO difm_calendar_visibility (source, visible) VALUES (?, ?)
    ON CONFLICT(source) DO UPDATE SET visible = excluded.visible`);
  const get = (id: string) => byId.get(id) as Row | undefined;
  return {
    get,
    visibility: () => {
      const flags: Record<CalendarSource, boolean> = { task: true, event: true, schedule: false };
      for (const row of visibility.all()) flags[row.source as CalendarSource] = Boolean(row.visible);
      return flags;
    },
    setVisibility: (source: CalendarSource, visible: boolean) => { setVisibility.run(source, Number(visible)); },
    list: (bounds: Bounds) => {
      const [start, end] = dayBounds(bounds);
      return active.all(end, start, bounds.end, bounds.start) as Row[];
    },
    create: (event: CalendarEventFields) => {
      const id = newId();
      insert.run(id, ...values(event), Date.now());
      return get(id)!;
    },
    update: (row: Row, event: CalendarEventFields) => {
      update.run(...values(event), tick(row.updated), row.id);
      return get(row.id)!;
    },
    remove: (row: Row) => { drop.run(tick(row.updated), row.id); },
    restore: (row: Row) => { restore.run(tick(row.updated), row.id); },
    purge: (row: Row) => { discard.run(row.id); },
  };
}

export type CalendarStore = ReturnType<typeof calendarStore>;
