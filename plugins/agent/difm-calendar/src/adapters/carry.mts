import type { DatabaseSync } from 'node:sqlite';
import type { CalendarImportEvent, CalendarImportResult } from '@jini-ai/agent-plugins/calendar/lib/types.d.ts';
import type { CalendarCarryOver } from '@difm/contracts/calendar';
import { migrateCalendarCarry } from './schema.mts';
import { workspaceId } from './store.mts';

/** Carries the events saved in the older table into Jini's store, once. The older table is only read. */
type OldRow = {
  id: string; title: string; start: string; end: string; all_day: number; time_zone: string | null;
  location: string | null; notes: string | null; deleted: number; updated: string;
};
type Refused = CalendarCarryOver['refused'][number];
type Ports = {
  db: DatabaseSync; client: Parameters<typeof migrateCalendarCarry>[0];
  importEvents(input: { events: readonly CalendarImportEvent[] }): Promise<CalendarImportResult>;
};

const failed = 'The Calendar could not open because your saved events could not be carried over. Nothing was lost. Restart the app to try again.';
const badDetails = 'Some of its details are not valid.';
const reasons: Record<string, string> = {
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
    ...(row.time_zone && !row.all_day ? { timeZone: row.time_zone } : {}), ...(row.location ? { location: row.location } : {}),
    ...(row.notes ? { notes: row.notes } : {}), ...(row.deleted ? { deletedAt: updatedAt } : {}),
  };
}

/** A change made by an older app version moves the row count or the newest time. Both are read as text-safe values. */
function oldState(db: DatabaseSync) {
  return db.prepare('SELECT count(*) AS total, CAST(max(updated) AS TEXT) AS newest FROM difm_calendar_events')
    .get() as { total: number; newest: string | null };
}

/**
 * A timed event is saved as an instant, so a zone name Jini does not accept (the old app took offsets such as
 * +02:00) is left behind rather than the whole event. The older table keeps it.
 */
async function importAll(importEvents: Ports['importEvents'], events: readonly CalendarImportEvent[]) {
  const pass = async (batch: readonly CalendarImportEvent[]) => (await importEvents({ events: batch }))
    .reasons.map(({ index, code }) => ({ event: batch[index]!, code }));
  const first = await pass(events);
  const unzoned = first.filter(({ code }) => code === 'INVALID_TIME_ZONE').map(({ event: { timeZone: _, ...event } }) => event);
  return [...first.filter(({ code }) => code !== 'INVALID_TIME_ZONE'), ...await pass(unzoned)];
}

async function copy({ db, importEvents }: Ports): Promise<Refused[]> {
  const state = oldState(db);
  // A time can be too large for a JavaScript number, so it is read as text.
  const rows = db.prepare(`SELECT id, title, start, end, all_day, time_zone, location, notes, deleted,
    CAST(updated AS TEXT) AS updated FROM difm_calendar_events ORDER BY rowid`).all() as OldRow[];
  const events: CalendarImportEvent[] = [];
  const refused: Refused[] = [];
  for (const row of rows) {
    const event = imported(row);
    if (event) events.push(event);
    else refused.push({ title: row.title, reason: 'Its last change date is not valid.' });
  }
  for (const { event, code } of await importAll(importEvents, events)) {
    refused.push({ title: event.title, reason: reasons[code] ?? badDetails });
  }
  db.prepare(`INSERT INTO difm_calendar_carry (workspace_id, finished_at, old_rows, newest_updated, refused, refused_events)
    VALUES (?, ?, ?, ?, ?, ?)`).run(workspaceId, new Date().toISOString(), state.total, state.newest,
    refused.length, JSON.stringify(refused));
  return refused;
}

async function carry(ports: Ports): Promise<CalendarCarryOver> {
  await migrateCalendarCarry(ports.client);
  const marker = ports.db.prepare('SELECT old_rows, newest_updated, refused_events FROM difm_calendar_carry WHERE workspace_id = ?')
    .get(workspaceId) as { old_rows: number; newest_updated: string | null; refused_events: string } | undefined;
  if (!marker) return { refused: await copy(ports), olderVersionChanged: false };
  const { total, newest } = oldState(ports.db);
  return {
    refused: JSON.parse(marker.refused_events) as Refused[],
    olderVersionChanged: total !== marker.old_rows || newest !== marker.newest_updated,
  };
}

/** A failure keeps the Calendar closed; the next start copies again and skips what is already there. */
export async function carryOverEvents(ports: Ports) {
  try { return await carry(ports); }
  catch (error) {
    throw Object.assign(new Error(failed, { cause: error }), { name: 'CalendarCarryError' });
  }
}
