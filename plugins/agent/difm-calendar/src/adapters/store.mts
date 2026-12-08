import type { DatabaseSync } from 'node:sqlite';
import type { CalendarEventFields, CalendarWrite, RemoteCalendarChange } from '@difm/contracts';
import type { Bounds, LocalEvent } from '@difm/contracts/calendar';
import { dayBounds } from '../core/sources.mts';

export const collection = 'calendarEvent';
export type Row = {
  id: string; title: string; start: string; end: string; all_day: number;
  time_zone: string | null; location: string | null; notes: string | null; updated: number;
  deleted: number; purged: number; local_only: number; provider: string | null; remote_id: string | null;
  remote_etag: string | null; remote_updated: string | null; last_synced: number | null;
  pending: CalendarWrite['kind'] | null; notify: 'none' | 'all' | 'externalOnly';
};
export const revisionOf = (row: Row) => String(row.updated);
export const fieldsOf = (row: Row): CalendarEventFields => ({
  title: row.title, start: row.start, end: row.end, allDay: Boolean(row.all_day),
  ...(row.time_zone ? { timeZone: row.time_zone } : {}), ...(row.location ? { location: row.location } : {}),
  ...(row.notes ? { notes: row.notes } : {}),
});
export function eventOf(row: Row, connected: boolean): LocalEvent {
  return { ...fieldsOf(row), eventId: row.id, etag: revisionOf(row), googleConnected: connected,
    syncState: !connected || row.local_only ? 'not-synced' : row.pending ? 'pending' : row.last_synced ? 'synced' : 'not-synced' };
}
function values(event: CalendarEventFields) {
  return [event.title, event.start, event.end, Number(event.allDay), event.timeZone || null, event.location || null, event.notes || null] as const;
}
const tick = (previous: number) => Math.max(previous + 1, Date.now());

export function calendarStore(db: DatabaseSync, newId: () => string) {
  const byId = db.prepare('SELECT * FROM difm_calendar_events WHERE id = ?');
  const byRemote = db.prepare('SELECT * FROM difm_calendar_events WHERE provider = ? AND remote_id = ?');
  const active = db.prepare('SELECT * FROM difm_calendar_events WHERE deleted = 0 AND ((all_day = 1 AND start < ? AND end > ?) OR (all_day = 0 AND julianday(start) < julianday(?) AND julianday(end) > julianday(?)))');
  const queue = db.prepare('SELECT * FROM difm_calendar_events WHERE pending IS NOT NULL ORDER BY updated, id');
  const mapped = db.prepare('SELECT * FROM difm_calendar_events WHERE provider = ? AND remote_id IS NOT NULL');
  const existing = db.prepare("SELECT id FROM difm_calendar_events WHERE remote_id IS NULL AND pending = 'create' AND deleted = 0");
  const insert = db.prepare(`INSERT INTO difm_calendar_events (id, title, start, end, all_day, time_zone, location, notes, updated, pending, notify)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'create', ?)`);
  const update = db.prepare(`UPDATE difm_calendar_events SET title = ?, start = ?, end = ?, all_day = ?, time_zone = ?, location = ?, notes = ?, updated = ?, notify = ?,
    pending = CASE WHEN local_only = 1 THEN NULL WHEN remote_id IS NULL THEN 'create' ELSE 'update' END WHERE id = ?`);
  const drop = db.prepare(`UPDATE difm_calendar_events SET deleted = 1, updated = ?, notify = 'none',
    pending = CASE WHEN remote_id IS NULL THEN NULL ELSE 'delete' END WHERE id = ?`);
  const restore = db.prepare(`UPDATE difm_calendar_events SET deleted = 0, updated = ?, notify = 'none',
    pending = CASE WHEN local_only = 1 THEN NULL WHEN remote_id IS NULL THEN 'create' ELSE 'update' END WHERE id = ?`);
  const reserve = db.prepare('UPDATE difm_calendar_events SET provider = ?, remote_id = ? WHERE id = ?');
  const discard = db.prepare('DELETE FROM difm_calendar_events WHERE id = ?');
  const hide = db.prepare("UPDATE difm_calendar_events SET purged = 1, title = '', notes = NULL, location = NULL WHERE id = ?");
  const abandon = db.prepare('UPDATE difm_calendar_events SET provider = NULL, remote_id = NULL, remote_etag = NULL, remote_updated = NULL, last_synced = NULL, pending = NULL, local_only = 1 WHERE provider = ?');
  const optOut = db.prepare("UPDATE difm_calendar_events SET local_only = 1, pending = NULL WHERE id = ? AND remote_id IS NULL AND pending = 'create'");
  const metadata = db.prepare(`UPDATE difm_calendar_events SET remote_etag = ?, remote_updated = ?, last_synced = ?,
    pending = CASE WHEN updated = ? THEN NULL ELSE pending END WHERE id = ?`);
  const remoteInsert = db.prepare(`INSERT INTO difm_calendar_events (id, title, start, end, all_day, time_zone, location, notes,
    updated, provider, remote_id, remote_etag, remote_updated, last_synced) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const remoteReplace = db.prepare(`UPDATE difm_calendar_events SET title = ?, start = ?, end = ?, all_day = ?, time_zone = ?,
    location = ?, notes = ?, updated = ?, deleted = 0, remote_etag = ?, remote_updated = ?, last_synced = ?, pending = NULL WHERE id = ?`);
  const remoteDelete = db.prepare('UPDATE difm_calendar_events SET deleted = 1, updated = ?, remote_id = NULL, provider = NULL, remote_updated = NULL, remote_etag = NULL, last_synced = NULL, pending = NULL WHERE id = ?');
  const recreate = db.prepare(`UPDATE difm_calendar_events SET remote_id = NULL, provider = NULL, remote_etag = NULL, remote_updated = NULL,
    pending = CASE WHEN deleted = 1 THEN NULL ELSE 'create' END WHERE id = ?`);
  const state = db.prepare('SELECT value FROM difm_calendar_state WHERE key = ?');
  const set = db.prepare('INSERT INTO difm_calendar_state VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  const get = (id: string) => byId.get(id) as Row | undefined;
  const deleteRemote = (row: Row) => {
    if (!row.deleted || row.purged) discard.run(row.id);
    else remoteDelete.run(tick(row.updated), row.id);
  };

  return {
    get, remote: (provider: string, id: string) => byRemote.get(provider, id) as Row | undefined,
    list: (bounds: Bounds) => {
      const [start, end] = dayBounds(bounds);
      return active.all(end, start, bounds.end, bounds.start) as Row[];
    },
    pending: () => queue.all() as Row[], mapped: (provider: string) => mapped.all(provider) as Row[],
    existing: () => (existing.all() as { id: string }[]).map(({ id }) => id),
    onlyLocal: (ids: readonly string[]) => { for (const id of ids) optOut.run(id); },
    create: (event: CalendarEventFields, notify: Row['notify']) => {
      const id = newId();
      insert.run(id, ...values(event), Date.now(), notify);
      return get(id)!;
    },
    update: (row: Row, event: CalendarEventFields, notify: Row['notify']) => {
      update.run(...values(event), tick(row.updated), notify, row.id);
      return get(row.id)!;
    },
    remove: (row: Row) => { drop.run(tick(row.updated), row.id); },
    restore: (row: Row) => { restore.run(tick(row.updated), row.id); },
    purge: (row: Row) => { if (row.pending) hide.run(row.id); else discard.run(row.id); },
    reserve: (row: Row, provider: string, id: string) => { reserve.run(provider, id, row.id); return get(row.id)!; },
    mark: (row: Row, remote: RemoteCalendarChange) => {
      metadata.run(remote.etag ?? null, remote.updated ?? null, Date.now(), row.updated, row.id);
    },
    accept: (provider: string, remote: RemoteCalendarChange, row?: Row) => {
      if (!remote.event) { if (row) deleteRemote(row); return; }
      if (row?.purged) return;
      if (row) remoteReplace.run(...values(remote.event), tick(row.updated), remote.etag ?? null, remote.updated ?? null, Date.now(), row.id);
      else remoteInsert.run(newId(), ...values(remote.event), Date.now(), provider, remote.id, remote.etag ?? null, remote.updated ?? null, Date.now());
    },
    recreate: (row: Row) => { if (row.purged) discard.run(row.id); else recreate.run(row.id); },
    disconnect: (provider: string) => { abandon.run(provider); db.prepare('DELETE FROM difm_calendar_events WHERE purged = 1').run(); },
    readState: (key: string) => (state.get(key) as { value: string } | undefined)?.value,
    writeState: (key: string, value: string) => { set.run(key, value); },
  };
}

export type CalendarStore = ReturnType<typeof calendarStore>;
