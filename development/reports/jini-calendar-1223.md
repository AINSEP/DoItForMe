# Calendar events on Jini's store (branch feat/jini-calendar-1223)

**Do not merge yet.** Two things are missing:

1. Saved events are not carried over, so a person's existing events would not show. The old table is untouched.
2. The store needs `@jini-ai/agent-plugins` with `createSqliteCalendarCore`, which is not on npm. 0.7.49 does not have it.

## Part 1: done
- Events live in `agent_plugin_calendar_events` through Jini's store. Workspace id: `difm`, the id the app already uses.
- Reads, delete, restore and purge use the synchronous core inside the Trash transaction. Create and edit use the store.
  Undo of an edit is asynchronous for that reason; undo of a create or delete stays synchronous.
- `difm_calendar_events` is left as it is. Its migration steps stay, and so do the visibility choices.
- All-day events no longer keep a time zone. This is intended.
- A range that ends part way through a day now includes that day's all-day events (Jini's rule).
- Readable event addresses capture the new table under a second key, so existing databases get them too.
- `calendar.d.mts` declares the two Jini constructors, which ship without declarations.
- Deleted: `core/timing.mts` and the old event SQL. No tests were deleted.
- Changed test expectations: an all-day row now has no time zone (`calendar-time.test.ts`); the fake row in
  `delete-cards.test.ts` has the new shape.

## Part 2: stopped, needs a decision
The settled design puts the copy marker's table in a new `difm_calendar_migrations` step. Today's code runs that
ledger without `allowUnknownApplied`, so after going back it fails with
`UnknownAppliedMigrationError: the database has migrations this runtime does not know (0004_carry_over)` and the
Calendar does not open. Reproduced with today's `migrateCalendar` and one extra ledger row. This contradicts
"going back: today's code still reads the old table".

Suggested change: keep the marker table in its own ledger (for example `difm_calendar_carry_migrations`), which
older code never reads. Nothing of Part 2 was built: no copy, marker, warning, refused list or its tests.

Until then, a Trash entry for an event deleted before this change can be neither restored nor purged.

## Jini gaps (commit e8b77ecd2b, `packages/agent-plugins/calendar/lib/`)
- `sqlite-store.mjs:125,133`: the two SQLite constructors have no declaration file; `types.d.ts` declares only their shapes.
- `types.d.ts`: `SqliteCalendarStoreOptions` lacks `publish` and `report`, which `sqlite-store.mjs:125` accepts.
- `schemas.mjs:54` and `timing.mjs:75`: an update merges over the saved event, so it cannot remove a time zone.
  Cleared location and notes are saved as empty strings, which the app leaves out when reading.

## How it was checked
The packed `@jini-ai/agent-plugins` from e8b77ecd2b was laid over the installed copy. Nothing of it is committed.
The lockfile gains only the plugin's link to the already locked 0.7.49.

| Check | Result |
| --- | --- |
| Jini calendar tests (`node --test calendar/__tests__/*.test.mjs`) | exit 0, 135 passed, 0 failed |
| `pnpm run gates` | exit 0 |
| `pnpm run guards`, `guards:fixtures`, `features:check` | exit 0 each |
| `pnpm test` | first run: 2 failures in `delete-cards.test.ts` (old row shape); after the fix exit 0, 1472 passed |
| `pnpm run tool-coverage` | exit 0, 527 of 527 executable covered, 0 failures |

Browser check at 960 and 760 px, light and dark: month, week, day and list; create, edit, drag, delete and restore
from Trash in the month view; no page errors. Undo is covered by tests, not by hand.

Not run: AI evals, scripted journeys, Electron, sign-ins or real calendar accounts.
