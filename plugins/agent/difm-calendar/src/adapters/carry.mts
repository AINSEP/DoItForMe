import { withOwnedKernelTransaction } from '@jini-ai/db/kernel';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { sourceChecksum } from '@jini-ai/db/migrate';
import type { DatabaseSync } from 'node:sqlite';
import type { CalendarImportEvent, CalendarImportResult } from '@jini-ai/agent-plugins/calendar/lib/types.d.ts';
import type { CalendarCarryOver } from '@difm/contracts/calendar';
import { longOffset } from '../core/schemas.mts';
import { migrateCalendarCarry } from './schema.mts';
import { workspaceId } from './store.mts';

type OldRow = {
  id: string; title: string; start: string; end: string; all_day: number; time_zone: string | null;
  location: string | null; notes: string | null; deleted: number; updated: string;
};
type Refused = CalendarCarryOver['refused'][number] & { id?: string };
type Snapshot = [id: string, checksum: string][];
type Marker = { legacy_snapshot: string | null; refused_events: string };
type Ports = {
  db: DatabaseSync; client: Parameters<typeof migrateCalendarCarry>[0];
  importEvents(input: { events: readonly CalendarImportEvent[] }): Promise<CalendarImportResult>;
};

const failed = 'The Calendar could not open because your saved events could not be carried over. Nothing was lost. Restart the app to try again.';
const badDetails = 'Some of its details are not valid.';
const reasons: Record<string, string> = {
  INVALID_TIME_ZONE: 'Its time zone is not supported yet.',
  INVALID_SPAN: 'Its start and end do not make a valid time range.',
  CHANGED: 'A different version of it had already been copied.',
};
const lastDate = Date.parse('9999-12-31T23:59:59.999Z');

function imported(row: OldRow): CalendarImportEvent | undefined {
  const at = Number(row.updated);
  if (!Number.isSafeInteger(at) || at <= 0 || at > lastDate) return;
  const updatedAt = new Date(at).toISOString();
  return {
    id: row.id, etag: row.updated, updatedAt, title: row.title, start: row.start, end: row.end, allDay: Boolean(row.all_day),
    ...(row.time_zone ? { timeZone: longOffset(row.time_zone) } : {}), ...(row.location ? { location: row.location } : {}),
    ...(row.notes ? { notes: row.notes } : {}), ...(row.deleted ? { deletedAt: updatedAt } : {}),
  };
}

function oldRows(db: DatabaseSync) {
  // A time can be too large for a JavaScript number, so it is read as text.
  return db.prepare(`SELECT id, title, start, end, all_day, time_zone, location, notes, deleted,
    CAST(updated AS TEXT) AS updated FROM difm_calendar_events ORDER BY id`).all() as OldRow[];
}

function snapshot(rows: OldRow[]): Snapshot {
  return rows.map((row) => [row.id, sourceChecksum({ text: JSON.stringify(row) })]);
}

function readMarker(db: DatabaseSync) {
  return db.prepare('SELECT legacy_snapshot, refused_events FROM difm_calendar_carry WHERE workspace_id = ?')
    .get(workspaceId) as Marker | undefined;
}

function refusals(marker: Marker): Refused[] {
  return JSON.parse(marker.refused_events) as Refused[];
}

async function copy(rows: OldRow[], importEvents: Ports['importEvents']) {
  const events: CalendarImportEvent[] = [];
  const refused: Refused[] = [];
  for (const row of rows) {
    const event = imported(row);
    if (event) events.push(event);
    else refused.push({ id: row.id, title: row.title, reason: 'Its last change date is not valid.' });
  }
  for (const { index, code } of (await importEvents({ events })).reasons) {
    const { id, title } = events[index]!;
    refused.push({ id, title, reason: reasons[code] ?? badDetails });
  }
  return refused;
}

async function carry({ db, client, importEvents }: Ports) {
  await migrateCalendarCarry(client);
  const kernel = sqliteKernel({ source: client });
  return withOwnedKernelTransaction({ kernel, work: async () => {
    const marker = readMarker(db);
    const rows = oldRows(db);
    const current = JSON.stringify(snapshot(rows));
    if (!marker) {
      const refused = await copy(rows, importEvents);
      const state = db.prepare('SELECT CAST(max(updated) AS TEXT) AS newest FROM difm_calendar_events').get();
      db.prepare(`INSERT INTO difm_calendar_carry
        (workspace_id, finished_at, old_rows, newest_updated, refused, refused_events, legacy_snapshot)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(workspaceId, new Date().toISOString(), rows.length,
        state?.['newest'] ?? null, refused.length, JSON.stringify(refused), current);
      return false;
    }
    // Draft markers recorded titles only. They cannot identify which ids are safe to retry.
    const pending = refusals(marker);
    const retry = new Set(pending.flatMap(({ id }) => id === undefined ? [] : [id]));
    if (retry.size) {
      const refused = [...pending.filter(({ id }) => id === undefined),
        ...await copy(rows.filter(({ id }) => retry.has(id)), importEvents)];
      saveRefusals(db, refused);
    }
    return marker.legacy_snapshot !== current;
  } });
}

function saveRefusals(db: DatabaseSync, refused: Refused[]) {
  db.prepare('UPDATE difm_calendar_carry SET refused = ?, refused_events = ? WHERE workspace_id = ?')
    .run(refused.length, JSON.stringify(refused), workspaceId);
}

function currentRefusals(db: DatabaseSync): CalendarCarryOver['refused'] {
  const marker = readMarker(db);
  return marker ? refusals(marker).map(({ title, reason }) => ({ title, reason })) : [];
}

/** Called inside Trash's transaction, after the Jini tombstone has been purged or found absent. */
export function purgeLegacyEvent(db: DatabaseSync, id: string) {
  if (!db.prepare('DELETE FROM difm_calendar_events WHERE id = ?').run(id).changes) return;
  const marker = readMarker(db);
  if (!marker) return;
  saveRefusals(db, refusals(marker).filter((item) => item.id !== id));
  if (marker.legacy_snapshot === null) return;
  const remaining = (JSON.parse(marker.legacy_snapshot) as Snapshot).filter(([savedId]) => savedId !== id);
  db.prepare('UPDATE difm_calendar_carry SET legacy_snapshot = ? WHERE workspace_id = ?')
    .run(JSON.stringify(remaining), workspaceId);
}

/** A failure rolls back the import and leaves the Calendar closed until the next start. */
export async function carryOverEvents(ports: Ports): Promise<CalendarCarryOver> {
  try {
    const olderVersionChanged = await carry(ports);
    return { olderVersionChanged, get refused() { return currentRefusals(ports.db); } };
  } catch (error) {
    throw Object.assign(new Error(failed, { cause: error }), { name: 'CalendarCarryError' });
  }
}
