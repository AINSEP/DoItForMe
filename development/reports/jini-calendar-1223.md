# Calendar events on Jini's store (branch feat/jini-calendar-1223)

The store is `createSqliteCalendarStore` / `createSqliteCalendarCore` from the published
`@jini-ai/agent-plugins` 0.7.57, the version main pins. Nothing is laid over the install.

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
- Timed events with UTC-offset time zones such as `+02:00` remain in the legacy table and are reported as
  refused. Main accepts those zones. Keep this PR in draft until the Jini release supports them.

## Calendar behavior

- The current Jini release refuses UTC offsets as `timeZone` in `calendar.create` and `calendar.update`.
  Zone names and offsets in `start` and `end` still work.
- Main saved the zone of each all-day event and reused it when a conversion supplied explicit-offset
  endpoints and neither the input nor the caller supplied a zone. The published Jini calendar normalizer
  omits the zone from all-day events on import and write. A direct import with `Europe/Berlin` succeeded
  and persisted a null zone. When converting an all-day event to a timed event, the branch falls back
  to the system zone if the input and caller omit the zone.
  Jini's scheduler stores zones for routines and offers no calendar event storage for this field. The
  app's legacy table is a carry-over source and can diverge after the copy. It cannot reliably supply
  the current zone after calendar edits. Preserving the zone requires support in Jini's calendar store.
  A range covering part of a day includes that day's all-day events.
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
- JINI GAP: Retain an all-day event’s zone on import and write so it can be reused when converting the event to timed.
- Accept a UTC offset as an event time zone (`validate.mjs` `timeZone` requires a leading letter).
- A store or core listing that returns the dates of a repeating event.
- Free/busy and find-a-time over the workspace calendar, and skills that use it.

## Regression tests

`calendar-carry.test.ts` uses a synthetic fixture created by main's commands and Trash, plus targeted SQLite
cases. It covers deletion from both stores, rollback during purge, a refused Trash item, retry after a legacy
edit, rollback on import or marker failure, and older-app replacement with unchanged row count and revision.
The review regression covers a refused Trash event and a refused event starting at the exclusive end. Both
titles are visible on the Calendar page, and assistant reads, refreshes and range calls return only the
active in-range entry.

## Checks before review fixes

Checked after merging `origin/main` at `c81fd35d`. The PR is in draft, so the applicable CI
commands were attempted locally with Node 24 and the pinned pnpm 10.33.2.

| PR CI step | Local result |
| --- | --- |
| Checkout | Pass. Verified the PR ref and merged base in a non-shallow checkout. |
| Setup Node | Pass. The environment provides Node 24. |
| Install headless system dependencies | Failed. The Cloud user lacks privileged package installation. |
| Enable pnpm and locate store | The default Corepack shim setup failed. A local copy of the pinned pnpm passed its registry integrity check, reported 10.33.2 and located its store. |
| Cache pnpm store | GitHub Actions only. Local pnpm used its own store. |
| Frozen install | Pass with pinned pnpm. |
| Workflow continuation check | Pass. |
| React hooks | Pass, 0 new findings. |
| Gates | Pass on rerun after fixing the Calendar notice return type. |
| Guard fixtures | Pass. |
| Install pinned Chromium for coverage and tests | Failed. Cloud network policy returned HTTP 403. |
| Run tool coverage | The workflow command could not start without `xvfb-run`. The headless Chromium 156 run completed with two failed suites during overlapping builds. Both suites passed on the isolated rerun. The coverage gate passed with the recovered evidence, covering 562 of 562 executable tools. |
| Upload tool-coverage diagnostics | Diagnostics were produced and verified locally. Artifact upload requires a GitHub Actions run. |
| Install FFmpeg | Failed because sudo is unavailable. The preinstalled FFmpeg worked. |
| Full test suite | Failed locally. All 1,978 tests ran, with 1,972 passing. Six browser tests require the missing pinned binary. All six passed when rerun with preinstalled Chromium 156. |

The first headless coverage run completed all suites. After the two failed suites passed on rerun, the
repository coverage gate checked their evidence together with the completed run. The remaining duplicate
rerun was stopped.

All 40 focused Calendar carry-over, store and time tests passed. The pre-push `check:quick` passed.
The Coverage, Package smoke and savant-task workflows have no pull-request trigger.

## Review verification

The Calendar comparison used `origin/main` at `c81fd35d`. Main advanced to `35f59a63` during the
checks. The new tip was merged and its Calendar files matched the comparison base.

| PR CI step | Local result |
| --- | --- |
| Checkout | Pass. Verified the PR head and both main revisions in a non-shallow checkout. |
| Setup Node | Pass with Node 24.22.3. |
| Install headless system dependencies | Failed. The Cloud environment lacks privileged package installation. |
| Enable pnpm and locate its store | Default Corepack shim setup failed. Local pinned pnpm 10.33.2 and its store worked. |
| Cache pnpm store | GitHub Actions only. The merged checkout reused the local pnpm store. |
| Install workspace dependencies | Pass with the frozen lockfile. |
| Workflow continuation check | Pass. |
| React hooks | Pass. |
| Gates | Pass. |
| Guard fixtures | Pass. |
| Install pinned Playwright Chromium, both jobs | Failed. The Cloud network returned HTTP 403 for the pinned download. |
| Run tool coverage | The workflow command could not start because `xvfb-run` was unavailable. The full headless fallback before the second main merge passed with installed Chromium 156 and covered 562 of 562 executable tools. |
| Upload tool coverage diagnostics | GitHub Actions only. The headless run produced local coverage diagnostics. |
| Install FFmpeg | Failed because `sudo` was unavailable. The installed FFmpeg 7.1.5 worked. |
| Run full test suite | The initial run completed 1,979 tests, with 14 browser launch failures because the pinned Chromium was unavailable. On the merged checkout with installed Chromium 156, 2,015 of 2,016 passed. The packaged-app boot fixture missed a simulated crash during the full run. All five boot fixture tests passed in isolation. |

All 27 Calendar carry-over tests passed on the merged checkout. The Calendar tool-coverage suite passed on the merged checkout using installed Chromium 156. Pre-push `check:quick` passed.
The Coverage, Package smoke and savant-task workflows have no pull-request trigger.
