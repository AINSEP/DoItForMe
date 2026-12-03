# Durable schedules

Automatic runs use a unique SQLite claim for each schedule and slot. The migration backfills claims from existing history, and admission advances the schedule in the same transaction. Opted-in schedules catch up once after wake or relaunch. Interrupted runs show **Check result** and preserve their log. New schedules start with catch-up off. Reminders can repeat without a model.

The approval-backed `schedule.background` command changes tray residency and login startup. `schedule.context` reads those settings and their availability. Paged `schedule.overview` and `schedule.history` supply schedule IDs and run cursors, and `schedule.openRun` opens a specific result. Proposal review reads the stored configuration and creates the schedule after one explicit confirmation.

## Verification

`npm ci`, `npm run build --workspace @difm/sortable-nav`, scheduler lint and typecheck, and `npm run gates` passed. Parity classified 353 routes and actions. No automated suites or AI evals ran.

The browser hand-check used Playwright MCP's bundled Chromium on `http://localhost:5263` with throwaway SQLite profiles. A loopback fixture supplied desktop background settings and suspend/resume signals. At launch and simulated wake, an enabled schedule ran once and an opted-out schedule recorded one skipped run. Rewinding to an already claimed slot left one claim and one run. Recovery kept an interrupted run and its persisted log entry. An 08:30 Los Angeles reminder retained its local time across both DST changes.

| Control | Result | Observed |
| --- | --- | --- |
| New and Edit schedule | Pass | Filled name, reminder text, time zone, one-time date, local time and time limit. Selected weekday and weekly timing, a weekday and desktop delivery. Toggled Enabled and Catch up. Declined and then approved creation. Saved an edit. |
| Close and Escape | Pass | Closed schedule and review dialogs. Escape returned focus to the proposal review icon. |
| Run now, Pause and Resume | Pass | Approved and ran a reminder manually. Paused it and approved resuming it. |
| Move to Trash | Pass | Closed the confirmation once, reopened it, confirmed, and checked that the schedule disappeared from the list. |
| Review, Confirm and create, Dismiss | Pass | Reviewed the exact proposal, confirmed once and observed persistence with no second approval. Dismissed a separate proposal. |
| Schedule page arrows | Pass | Advanced and returned through 508 schedules at 14 rows per page. |
| History tab, filter and page arrows | Pass | Filtered a schedule, cleared the filter and paged through 507 runs at 15 rows per page. |
| Run details, log and Back | Pass | Opened the interrupted run, expanded its log and returned to the list. |
| Settings, Keep running and Start at login | Pass | Opened settings. Decline kept both preferences unchanged. Approval persisted each toggle through the same command. |
| Retention chat search | Pass | Expanded the existing chat controls and typed a search in the throwaway profile. |
| Translated action tooltips | Pass | Checked the English and Spanish labels, including the translated Check result badge. |

Inspected light and dark screenshots at 1280 and 1440 pixels. Shortened cadence text to fit the compact columns. [Light schedule list](schedules-2026-12-02/light-1280.png), [reminder editor](schedules-2026-12-02/light-1440-reminder.png), [proposal review](schedules-2026-12-02/light-1440-proposal.png), [dark interrupted run](schedules-2026-12-02/dark-1280-interrupted.png), [dark background approval](schedules-2026-12-02/dark-1440-background-approval.png).

## Remaining

Native tray, login startup, physical sleep, and real-engine turns need desktop verification. Coordinator eval cases cover reminder creation, background discovery and run navigation. The agy dependency is recorded separately. [Jini request](jini-requests-schedules.md)

GitHub reported the same `origin/main` commit as the worktree base. The sandbox blocked writes to the linked Git index and CLI fetch could not authenticate, so the local commits use an alternate index. The browser test fixture stopped by PID. The original dev launcher detached PID 15631 and the sandbox denied signaling it. Its throwaway schedules are paused and no runs were in flight.

## Verification (Sonnet)

Gates exit 0 (before and after fixes). Ran on the bundled Chromium, port 5249, throwaway data dirs, fake data only.

**Evals** (`--page schedules`, 5 cases x 2 engines): first run Codex 5/5, Claude 3/5. Claude failures: `schedules-create` (it passed `timezone: "local"`, schedule.create rejected it, and it could not find the zone) and `schedules-open-history` (one invalid first guess at schedule.history input). After the fixes below, Claude passed `schedules-create` 2/2 and `schedules-open-history` 2/2.

**Real chat flow** (create "every weekday at 9am, summarize my overdue to-dos", list, pause, resume, delete), approvals auto-accepted:

| Surface | Engine | Result | Failed tools |
| --- | --- | --- | --- |
| Main chat | Claude | pass, 75 s | 0 |
| Main chat | Codex | pass, 460 s | 0 (6 known Jini 404s) |
| Side panel | Claude | pass, 82 s | 0 |
| Side panel | Codex | schedule deleted, 459 s | 1: schedule.delete (invalid, self-corrected) |

**"Run it in the background"** (side panel, both engines): the tool refuses in browser mode ("Background preferences are available in the desktop app"), and both engines reported that honestly and did not enable anything. The approval card itself needs the desktop app, so it is not verified here. One schedule.background (invalid) per engine, which is the refusal. A deny-all variant stalled the create approval for 10 to 20 minutes, so it proved nothing.

**Catch-up and duplicates** (real stop, wait past the slot, restart on the same data dir, no fake clock): the slot was due 08:09, relaunch at 08:11. "CU on" ran once as a `catch-up` run and "CU off" recorded one `skipped` run ("set to skip missed runs"). A second relaunch left 2 runs and 2 slot claims.

**UI** (500 schedules, run history, Check result, light and dark): [light list](schedules-2026-12-02/check/light-list.png), [dark list](schedules-2026-12-02/check/dark-list.png), [light Check result](schedules-2026-12-02/check/light-checkresult.png), [dark Check result](schedules-2026-12-02/check/dark-checkresult.png). Rows are aligned, the badge is readable in both themes and the run details read well. The run was marked interrupted by a direct DB edit.

**Fixes:** `schedule.context` now returns the user's IANA `timeZone`, and its description tells agents to use it. `schedule.history` now documents its inputs (id, before; no name or limit).

**Left:** the background approval card, tray and login startup need the desktop app. Codex takes 75 to 105 s per turn. Codex's first schedule.delete call in the side panel was invalid before it recovered.
