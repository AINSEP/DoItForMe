// Jini ships these two constructors without their own declarations.
declare module '@jini-ai/agent-plugins/calendar/lib/sqlite-store.mjs' {
  import type {
    CalendarHostStore, CalendarSyncCore, SqliteCalendarCoreOptions, SqliteCalendarStoreOptions,
  } from '@jini-ai/agent-plugins/calendar/lib/types.d.ts';

  export function createSqliteCalendarCore(options: SqliteCalendarCoreOptions): CalendarSyncCore;
  export function createSqliteCalendarStore(
    options: SqliteCalendarStoreOptions & { report?: (error: unknown) => void },
  ): CalendarHostStore;
}
