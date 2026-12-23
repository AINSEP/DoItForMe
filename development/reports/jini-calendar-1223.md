# Calendar events on Jini's store (branch feat/jini-calendar-1223)

**Do not merge yet.** The store needs `@jini-ai/agent-plugins` with `createSqliteCalendarCore` and `importEvents`,
which is not on npm (0.7.49 has neither). The branch merges once a published version has this store.

## The store
- Events live in `agent_plugin_calendar_events` through Jini's store. Workspace id: `difm`.
- Reads, delete, restore and purge use the synchronous core inside the Trash transaction. Create and edit use the store.
  Undo of an edit is asynchronous for that reason; undo of a create or delete stays synchronous.
- All-day events no longer keep a time zone. This is intended.
- A range that ends part way through a day includes that day's all-day events (Jini's rule).
- Readable event addresses capture the new table under a second key, so existing databases get them too.
- `calendar.d.mts` declares the two Jini constructors, which ship without declarations.
- Deleted: `core/timing.mts` and the old event SQL. No tests were deleted.

## Saved events are carried over
- Order at start: first ledger, Jini's tables, second ledger (`difm_calendar_carry_migrations`), then the marker.
  Commands, Trash and links open only afterwards.
- Without a marker every old row, deleted ones too, is copied with `importEvents`, then the marker is written
  (`difm_calendar_carry`: finished time, old row count, newest old `updated`, refused count and the refused titles
  with their reasons). A stop before the marker makes the next start copy again; copied rows are skipped.
- With a marker nothing is copied. A changed row count or newest `updated` warns on the Calendar page and in
  `calendar.read` (`carryOver.olderVersionChanged`).
- Refused events are listed on the page and in `calendar.read` (`carryOver.refused`), also after a restart.
- If the copy or the marker fails, the Calendar stays closed. The page and the assistant's turn guidance say why.
- `difm_calendar_events` is never changed, emptied or dropped. `difm_calendar_migrations` keeps its three steps,
  so the released app still opens the Calendar and lists every old event.

## Limits
- A time zone cannot be removed by an update (Jini merges). The app offers no way to remove one today either.
- All-day and back to timed: the event takes the time zone of whoever makes the change, because the all-day event
  no longer has one. In the editor the zone field then shows the local zone, where today it shows the saved one.
- A refused event that was already in Trash keeps its Trash entry, which can be neither restored nor purged
  (`NOT_FOUND`). Other entries are not affected.
- If a copy stops half-way and an older app version is used before the next start: a row edited or deleted there is
  listed as refused (the copy keeps the earlier version), and a row purged there stays in the new Calendar.
  No older-version warning appears, because no marker existed yet.

## Jini gaps (commit e8b77ecd2b, `packages/agent-plugins/calendar/lib/`)
- `sqlite-store.mjs:125,133`: the two SQLite constructors have no declaration file; `types.d.ts` declares only shapes.
- `types.d.ts:1`: `SqliteCalendarStoreOptions` lacks `publish` and `report`, which `sqlite-store.mjs:125` accepts.
- `schemas.mjs:54` and `timing.mjs:75`: an update merges over the saved event, so it cannot remove a time zone.
  Cleared location and notes are saved as empty strings, which the app leaves out when reading.

## How it was checked
The packed `@jini-ai/agent-plugins` from e8b77ecd2b was laid over the installed copy. Nothing of it is committed.

Run on the branch with `origin/main` at 2f0d0d3c merged in:

| Check | Result |
| --- | --- |
| Jini calendar tests (`node --test calendar/__tests__/*.test.mjs`) | exit 0, 135 passed, 0 failed |
| `pnpm run gates` | exit 0 |
| `pnpm run guards`, `guards:fixtures`, `features:check` | exit 0 each |
| `pnpm test` | exit 0, 1512 passed, 0 failed, 0 skipped |
| `pnpm run tool-coverage` | exit 0, 527 of 527 executable covered, 0 failures |

Part 2 tests are in `apps/desktop/src/main/calendar-carry.test.ts`; the rolled-back Trash move is covered in
`calendar-store.test.ts`. The committed going-back test runs the unchanged first ledger and the released query.

Browser check of the carry-over at 960 and 760 px, light and dark, on made-up rows in a throwaway profile: month,
week, day and list; create, edit, drag, delete, restore from Trash; the refused notice closes and reopens; the
older-version warning shows; no page errors and no sideways scroll. Undo is covered by tests, not by hand.

Going back was also run once with `schema.mts` and `store.mts` taken from `origin/main` against a database the new
code had carried over and changed: it opened and listed every old event.

Not run: AI evals, scripted journeys, Electron, sign-ins or real calendar accounts.
