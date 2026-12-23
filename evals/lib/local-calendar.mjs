// Reads the bundled local Calendar the app stores in app.db. Checks use this, never state the harness wrote itself.
import { query } from './db.mjs';

/** Read persisted rows, including trashed events for change detection. */
export function readCalendarRows(dataDir) {
  if (!query({ dataDir, sql: "SELECT 1 FROM sqlite_master WHERE type='table' AND name='agent_plugin_calendar_events'" }).length) {
    throw new Error('The local Calendar table is missing from app.db. Check the Calendar plugin setup.');
  }
  return query({ dataDir, sql: `SELECT id, title, start, end, all_day, time_zone, location, notes, etag, updated_at,
    deleted_at IS NOT NULL AS deleted FROM agent_plugin_calendar_events ORDER BY start, id` });
}

/** Active (not trashed) local Calendar events: start/end are YYYY-MM-DD for all-day rows, otherwise timestamps. */
export function readLocalCalendar(dataDir) {
  // A missing table must fail the check: an empty list would let "no such event" pass without a Calendar.
  return readCalendarRows(dataDir).filter(({ deleted }) => deleted === 0)
    .map((row) => ({ ...row, allDay: row.all_day === 1 }));
}

/** Milliseconds for a stored start or end. An all-day date counts from local midnight. */
export const eventMs = (value) => Date.parse(value.length === 10 ? value + 'T00:00:00' : value);

const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/u;
/** A plain timestamp pattern matches the same instant in any offset; other patterns use textMatch. */
export function timeMatch(textMatch, pattern, value) {
  if (typeof pattern === 'string' && timestamp.test(pattern) && timestamp.test(value ?? '')) return Date.parse(pattern) === Date.parse(value);
  return textMatch(pattern, value);
}
