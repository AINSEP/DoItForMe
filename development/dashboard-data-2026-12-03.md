# Dashboard data verification

Browser-mode hand-check run December 4, 2026 on port 5294 with throwaway profiles and bundled Chromium through Playwright MCP. The populated profile was created with `npm run seed:demo -- --user-data <tmp>` and used the repo's existing Calendar fixture host. Automated test suites and evals were skipped.

| Check | Result | Evidence |
| --- | --- | --- |
| `npm run build --workspace @difm/sortable-nav && npm run gates` | Pass | Exit 0. Lint, typecheck and production build passed. Parity reported 577 routes and IPC actions with zero errors. Vite emitted its chunk-size advisory. |
| Translation check | Pass | `npm run i18n:check` exited 0 independently and in gates. The Spanish browser session showed “Panel,” translated section labels and empty copy, and localized dates and times. |
| Seeded Dashboard sections | Pass | At first load the app showed 1 urgent alert, 4 Action Items, 11 overdue To-dos, 5 To-dos due today, 8 calendar entries, 1 failed run, 1 signing draft and 22 waiting inbox tasks. |
| Empty Dashboard sections | Pass | All eight cards showed their own empty message and a zero count in a fresh browser profile. |
| Create and open an urgent schedule alert | Pass | Created an enabled one-time critical reminder in the Schedule editor. It fired while the Dashboard was open and moved above the seeded high alert without a reload. Opened the high alert and read the exact failed East Ramp run and its error. The alert became read while the recent run stayed listed. |
| Change a saved schedule's severity | Pass | Codex changed Dry Store closeout to high after browser approval. It stayed paused at 5:45 p.m. daily. A separate edit through the schedule bridge omitted severity and preserved the saved value. An earlier Codex attempt lost its browser stream. Restarting the isolated host cleared the pending run and the retry succeeded. |
| Review an Action Item | Pass | Opened the welcome desk printout proposal from Dashboard, approved it, and verified the To-do was created and the pending queue went from 4 to 3. |
| Find today's event details | Pass | Opened the Moonpool gate handoff from Dashboard at the named Calendar event. Confirmed the day, 3:00–3:30 p.m. time and East Ramp location. |
| Get to a waiting document | Pass | Opened the Moonpool Studio Lease pending draft and verified the Sign tab and seeded signer. Codex also opened the exact draft from Dashboard. |
| Work an inbox item | Pass | Opened the West Basin checklist task, saved it as In progress, verified the saved state, and saw the waiting count fall from 22 to 21. |
| Real dock Codex | Pass | “What's most urgent?” put the critical reminder first. “Mark the overdue confirm-entry to-do done” changed the exact West Basin To-do to `done` and removed it from Dashboard without reloading. Codex also used `dashboard.open` and marked only the requested critical notification read. |
| Live chat approval | Pass | Asked Codex to dismiss a proposal. While it waited for confirmation, the Dashboard count increased and its link opened the original chat card. Declined on the card. The chat approval disappeared and the proposal remained pending. |
| Reschedule from the dock | Pass | Codex moved the overdue West Basin volunteer-list To-do to December 5. The saved due date matched, and Codex opened the selected Moonpool gate handoff in Calendar. |
| Migration and notification reads | Pass | Manual SQLite check confirmed an idempotent legacy backfill to `normal`, critical ranking beyond the bell's 30 results, exact item lookup, mark one and mark all. |
| Responsive design review | Pass | Reviewed light and dark at 1440×900 and 1024×700. Checked widths of 320, 360, 390, 430 and 844 in Chromium. The Dashboard had no horizontal overflow and the first alert remained reachable. Underlined links and a consistent breakpoint were corrected and recaptured. |

## Screenshots

| View | Evidence |
| --- | --- |
| Before the Dashboard sidebar entry | [Chat and sidebar](dashboard-data-2026-12-03/01-before-chat.png) |
| Dashboard at 1440×900 | [Light](dashboard-data-2026-12-03/02-dashboard-light-1440.png) · [Dark](dashboard-data-2026-12-03/03-dashboard-dark-1440.png) |
| Dashboard at 1024×700 | [Light](dashboard-data-2026-12-03/05-dashboard-light-1024.png) · [Dark](dashboard-data-2026-12-03/04-dashboard-dark-1024.png) |
| Workflows | [Create a critical reminder](dashboard-data-2026-12-03/06-schedule-severity.png) · [Open today's Calendar event](dashboard-data-2026-12-03/07-calendar-event.png) · [Codex completes the To-do](dashboard-data-2026-12-03/08-codex-dock.png) |
| Other states | [390×844 Dashboard](dashboard-data-2026-12-03/09-dashboard-390.png) · [Lower sections](dashboard-data-2026-12-03/10-dashboard-lower-sections.png) · [Spanish with no unread urgent alerts](dashboard-data-2026-12-03/11-dashboard-spanish.png) · [All empty states](dashboard-data-2026-12-03/12-dashboard-empty.png) |

Browser verification used the standard Codex runtime and the fixture Calendar account. The scope left for a separate run includes applying a signature, a real Google account, an active paired-phone review, native Electron notifications, and physical touch devices. [Implementation and gstack review notes](dashboard-data-2026-12-04.md)

Stopped each dev server by PID and removed the throwaway profiles. The linked worktree used its regular writable Git index.
