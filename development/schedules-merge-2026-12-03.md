# Schedules integration · 2026-12-03

Merged `codex/schedules` into `integrate/schedules-merge`. The merged scheduler claims slots in SQLite, catches up once when enabled, and preserves interrupted logs for **Check result**. Schedule IPC uses the shared `userCall()` caller. Chat can page with `schedule.overview` and `schedule.history`, open a run with `schedule.openRun`, read the IANA zone in `schedule.context`, and request approval through `schedule.background`. [Branch verification](schedules-2026-12-02.md)

## Conflicts

| File | Resolution |
| --- | --- |
| `apps/desktop/src/main/local-services.ts` | Added schedule startup, power callbacks, and background command registration alongside Calendar, transcription, Tasks, and the typed command gate's `legacyInput` wiring. |
| `apps/desktop/src/renderer/App.tsx` | Kept the Calendar lazy route and loaded Schedules through the feature's public renderer entry. |
| `apps/desktop/src/renderer/components/WorkspaceDialog.tsx` | Used the native dialog hook for icon-close dialogs with a translated accessible label and optional alert role. Kept the shared form, confirmation, and standard dialog paths. |
| `apps/desktop/src/renderer/components/workspace-dialog.css` | Kept shared grid placement and token-based title clearance. The native icon-close dialog renders one close control. |
| `development/parity/route-tool-parity.json` | Kept integration classifications, added run-open and the History and Settings routes, expanded the list mapping, and replaced the background gap with approved command parity. |
| `development/scripts/check-route-tool-parity.ts` | Kept strict action-level inventory, visible command checks, and reason categories. The existing feature-main scan already inventories the new schedule command. |

The browser build surfaced a missing Zod import in the auto-merged scheduler wiring. Restored it in a separate commit.

## Verification

`npm ci`, `npm run build --workspace @difm/sortable-nav`, and `npm run gates` exited 0. The final gates run classified 514 routes and IPC actions with zero errors. Automated test suites and AI evals were skipped.

Playwright MCP used bundled Chromium on `http://localhost:5272` with a throwaway profile. The profile started with 503 schedules, 501 runs, and 500 To-dos. I inspected the light and dark screenshots at 1280 and 1440 pixels. A wider history pane and a narrower repeat column at compact widths kept the seeded titles visible in both lists at 1280 pixels. Confirmed the final CSS after a fresh host launch. [Screenshots](schedules-merge-2026-12-02/)

| Control | Result | Observation |
| --- | --- | --- |
| Schedule list paging | Pass | Next and previous showed 14 single-line rows at a time. |
| History paging, filter and reset | Pass | History paged at 15 single-line rows, scoped to the chosen schedule, and restored all runs on reset. |
| Check result, Run log and Back | Pass | Opened the interrupted run, expanded its persisted entry, and returned to Schedules. |
| Pause, Resume and Run now | Pass | Pause applied immediately. Declining resume kept it paused. Approving resume enabled the schedule. An approved manual reminder completed. |
| New and Edit schedule | Pass | Created a paused one-time reminder with catch-up enabled and then saved a weekly recurrence with a different weekday, local time, and IANA zone. Both saves went through approval. |
| Move to Trash and Escape | Pass | Escape closed the dialog and returned focus to the Trash icon. Confirming removed the fake reminder from the list. |
| Schedule Settings and retention | Pass | Opened Settings, searched for a fake chat, then pinned and unpinned it. Browser mode displayed the desktop-only background message. |
| Workspace dialogs | Pass | Schedule and Tasks forms used the shared dialog with a single close icon. The Workspace Settings backup and restore dialogs opened and dismissed by Escape or Cancel. |
| Tasks paging, details and creation | Pass | Next and previous navigated 50-row pages. The focused arrow survived paging. Opened a high-priority To-do, then created a dated high-priority To-do through the shared dialog. |
| Calendar views and navigation | Pass | Month, Week, Day and List opened. Previous, Next, Today, Refresh, Events and Sources worked. The calendar displayed local task due dates and schedule occurrences. |
| Calendar selection and drag | Pass | Dragged the new To-do from December 3 to December 4. The event and the Move task due date dialog reflected the updated date. |
| EN and ES schedule tooltips | Pass | Checked accessible labels and tooltips for New, Edit, History, Trash, Run, Pause and Resume. |

At startup, one overdue reminder caught up and one opted-out reminder was skipped. Each wrote one slot claim. The interrupted run retained its log and became **Check result**. I rewound the completed reminder to its already claimed slot in the throwaway database and relaunched. It still had one run and one claim, with the stale slot cleared. `schedule.context` returned `America/Los_Angeles` in this profile.

Native sleep, tray and login-startup approval, live Google Calendar, and real-engine turns remain outside this browser pass. The merged branch report carries the earlier proposal and chat checks, and its schedule eval cases are available to the coordinator. [Schedules branch verification](schedules-2026-12-02.md)

Both browser hosts stopped through their original terminal sessions after the sandbox denied direct PID signals. Port 5272 closed, the profile lease cleared, and zero jobs were pending or running. The sandbox also denied writes to the linked Git index. The merge and follow-ups are on the shared branch ref, and the worktree was checked with the alternate index.
