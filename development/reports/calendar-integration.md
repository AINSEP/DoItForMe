# Calendar events on Jini's store

The store is `createSqliteCalendarStore` / `createSqliteCalendarCore` from the published
`@jini-ai/agent-plugins` 0.7.69, the version main pins. Nothing is laid over the install.

## What happens to saved events

- Startup runs the original app ledger, opens Jini's store, and runs the separate carry-over ledger. Commands,
  Trash and links open after the import transaction commits.
- The first carry copies active and trashed events with Jini's `importEvents`, preserving IDs, revisions, times
  and Trash state. One transaction covers Jini's writes and the marker. A failed import or marker write rolls
  back the copy. The next start reads the legacy table again, including edits and purges made since the failure.
- Each refusal keeps the event ID and a reason. Later starts retry those IDs against the current legacy rows.
  A successful retry clears its refusal. The Calendar page still shows refusal titles and reasons, plus the
  older-app warning. Assistant calls to `calendar.read`, `calendar.refresh`, and `calendar.range` return the
  normal range response without migration notices. Main's read path had no notices and its event query
  filtered by both active state and range overlap.
- Permanent purge through the existing Trash flow deletes the Jini tombstone and the matching legacy row in
  the Trash transaction. A legacy-only tombstone can also be purged. The purge clears its refusal and
  removes its legacy row from the comparison baseline. The older app can recover a refused event while
  its legacy row remains. Edits, moves to Trash, restores and carry-over do not write to
  the legacy table. The released app still opens that table using its original ledger.
- The older-app warning compares event IDs and checksums of their complete legacy rows. A replacement at the
  same count and maximum revision triggers the warning. Edits to previously carried events stay in the app
  version where they were made.
- Timed events retain UTC offsets such as `+02:00`. All-day events retain their saved time zone.

## Calendar behavior

- The current Jini release refuses UTC offsets as `timeZone` in `calendar.create` and `calendar.update`.
  Zone names and offsets in `start` and `end` still work.
- A range covering part of a day includes that day's all-day events.
- Older app versions read the legacy table. They show neither Jini-only events nor Jini edits.

## Earlier draft databases

Earlier draft markers contain refusal titles and reasons without event IDs or a row snapshot. Existing Jini
events and refusal notices stay in place for these databases, and the older-version warning is conservative
because the original snapshot is unavailable. Retrying based on titles could reintroduce an event a user
already purged in an earlier draft. If an earlier draft ran against a real profile, the owner needs to decide
how to recover those rows. The new transaction also cannot roll back a partial copy already written by an
earlier draft. Released-app profiles use the new transactional carry on first start.

## Jini abilities still not reachable in the app
None of these is wiring only, so none was added.

| Ability | Why not |
| --- | --- |
| Repeating events (series, one moved or cancelled date) | `calendar.create`/`update` take no recurrence. The store's and sync core's lists return the series row, not its dates. Jini's `calendar_*` tools expand them but have other ids, and their delete shows no app approval card and makes no Trash entry. The page and editor have no series/one-date choice. |
| Free/busy and find-a-time | Jini has it only for remote calendars. With Google connected the app already has `calendar.free_busy` from its own Google Calendar plugin. Nothing covers the workspace calendar. |
| plan-my-day, find-a-meeting-time skills | Jini's copies call `calendar_remote_*` tools the app does not serve. The app's Google Calendar plugin already ships skills with these names for its own tools. |
| Remote calendar server (list, draft, create, update) | Needs its own access token and approval grant; the Google Calendar entry in `development/jini-queued.json` records the gap. |
| Jini's calendar screen | Swapping it in replaces the app's page and needs a bridge from Jini's tool names to the app's commands. |
| Publishing an events page, `calendar.event-source` provider | Nothing in the app hosts plugin export templates or reads this provider. |

## Needs Jini
- A store or core listing that returns the dates of a repeating event.
- Free/busy and find-a-time over the workspace calendar, and skills that use it.

## Regression tests

`calendar-carry.test.ts` uses a synthetic fixture created by main's commands and Trash, plus targeted SQLite
cases. It covers deletion from both stores, rollback during purge, a refused Trash item, retry after a legacy
edit, rollback on import or marker failure, and older-app replacement with unchanged row count and revision.
The review regression covers a refused Trash event and a refused event starting at the exclusive end. Both
titles are visible on the Calendar page, and assistant reads, refreshes and range calls return only the
active in-range entry.

