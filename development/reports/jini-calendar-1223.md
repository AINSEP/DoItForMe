# Calendar events on Jini's store (branch feat/jini-calendar-1223)

The store is `createSqliteCalendarStore` / `createSqliteCalendarCore` from the published
`@jini-ai/agent-plugins` 0.7.57, the version main pins. Nothing is laid over the install.

## What happens to saved events
- Order at start: the app's first ledger, Jini's tables, a second ledger (`difm_calendar_carry_migrations`),
  then the marker. Commands, Trash and links open only afterwards.
- Without a marker every old row, deleted ones too, is copied with `importEvents` into
  `agent_plugin_calendar_events` (workspace `difm`), keeping id, revision, times and Trash state.
- `difm_calendar_events` is never changed, emptied or dropped, and the first ledger keeps its three steps,
  so the released app still opens the Calendar and lists every old event.
- With a marker nothing is copied. A change made by an older app version is reported on the Calendar page and
  in `calendar.read` (`carryOver.olderVersionChanged`).
- A row Jini refuses is listed with a reason (`carryOver.refused`). A copy or marker failure keeps the Calendar
  closed and says why.
- All-day events keep no time zone. A timed event whose saved zone is a UTC offset (`+02:00`) is carried at the
  same instant without the zone; the old table still has it.

## What a user would lose or see differently
- `calendar.create` and `calendar.update` now refuse a UTC offset as `timeZone` (`INVALID_TIME_ZONE`). Main
  accepted it. Zone names and offsets written in `start`/`end` work as before.
- All-day and back to timed: the event takes the zone of whoever makes the change.
- A range covering part of a day now includes that day's all-day events (Jini's rule).
- An older app version does not show events made or changed after the switch.
- A refused event already in Trash keeps an entry that can be neither restored nor purged.
- If a copy stops half-way and an older app is used before the next start, its edits are listed as refused, its
  purges are not noticed, and no older-version warning appears.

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
- Accept a UTC offset as an event time zone (`validate.mjs` `timeZone` requires a leading letter).
- A store or core listing that returns the dates of a repeating event.
- Free/busy and find-a-time over the workspace calendar, and skills that use it.

## Tests of the carry-over
`apps/desktop/src/main/fixtures/calendar-before-jini.sql` is a database written by main's own commands and
Trash (main at e9958d3) with made-up events: edits, all-day events, events in Trash, one restored, one purged,
an undone edit, an offset zone and readable links. `calendar-carry.test.ts` carries it over, starts twice,
compares every row, restores and purges the old Trash entries, and checks the old table is unchanged.
Other cases there use hand-written rows for refused, half-copied and older-version states.

## Checks
Run with Node 24 and main at e9958d3 merged in. A draft gets no GitHub CI, so each workflow step ran here.

| Check | Result |
| --- | --- |
| Frozen install, `jini-host-checks ci-workflow`, React hook check | exit 0 |
| `pnpm run gates`, `guards:fixtures` | exit 0 |
| `pnpm run tool-coverage` | exit 0, 562 of 562 executable covered, 0 failures |
| `pnpm test` | exit 0, 0 failed |
| `pnpm run coverage` | exit 0 |
| Linux package, `check-asar-deps`, boot of the packaged app | exit 0 |

The pinned Chromium build could not be downloaded (network policy), so browser tests ran on the preinstalled,
slightly older build. The first tool-coverage run had one temp-folder cleanup error (`ENOTEMPTY`) in
`behavior-h.test.mjs`; the rerun passed.

Browser check: main's app started a throwaway profile, the fixture's events and Trash entries were added to it,
then this branch started on the same profile. All ten events carried over with none refused; week, day, list,
edit, move to Trash and restore of an old Trash entry worked with no page errors.

Not run: AI evals, scripted journeys, chat with a real engine, macOS/Windows packaging, real accounts.
