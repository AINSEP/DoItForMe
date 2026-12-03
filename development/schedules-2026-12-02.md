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
