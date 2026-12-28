# Calendar events on Jini's store

The store is `createSqliteCalendarStore` / `createSqliteCalendarCore` from the published
`@jini-ai/agent-plugins` 0.7.60, the version `main` pins. Nothing is laid over the install.

## What happens to saved events

- Startup runs the original app ledger, opens Jini's store, then runs a separate carry-over ledger. Commands, Trash
  and links open only after the import transaction commits.
- The first start copies active and trashed events with Jini's `importEvents`, keeping IDs, revisions, times, time
  zones (all-day events too) and Trash state. One transaction covers the copy and its marker. A failure rolls back
  both, leaves the Calendar closed with a message, and the next start reads the old table again.
- A second start copies nothing again.
- The old table is not written by the copy, edits, moves to Trash or restores. The older app still opens it.
- Permanently deleting an event from Trash also deletes its row in the old table.
- An event Jini refuses stays in the old table. The Calendar page shows its title and reason, and later starts retry it.

## What a user would lose or see differently

- An older app version shows the old table: no events made or changed after the switch.
- A range that covers only part of a day now includes that day's all-day events.
- A saved compact offset such as `+0200` or `+02` is stored as `+02:00`, the same zone. Jini takes only that spelling,
  and `calendar.create`/`update` rewrite it the same way.

The 0.7.57 gaps for UTC-offset time zones and all-day time zones are closed in 0.7.60.

## In Jini but not in the app

`main` has none of these, so none was added.

- Repeating events: `calendar.create`/`update` take no recurrence, and the page has no series or single-date choice.
- Free/busy and find-a-time: 0.7.60 has tools for the workspace calendar. The app registers its own `calendar.*`
  commands and does not expose them yet.
- Jini's calendar screen, skills, remote calendar server, export template and event source.

## Earlier draft databases

A profile that ran an earlier draft of this work has a marker without event IDs. Its Jini events and refusal notices
stay as they are. Released-app profiles never ran a draft.

## Tests

`calendar-carry.test.ts` reads a database written by the released app's own commands and Trash
(`fixtures/calendar-before-jini.sql`), plus targeted SQLite cases: second start, rollback on a failed copy or marker,
retry, purge, offsets and all-day zones.

One-off, against `main` at `18b6ab25`: `main`'s calendar commands wrote five events (all-day, three zone spellings,
one edited, one in Trash). The branch started twice on that database, then `main` again. Five Jini rows, the old table
and schema unchanged, and `main` read exactly what it read before.
