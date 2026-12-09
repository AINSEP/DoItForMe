# Readable workspace URLs · December 8, 2026

Started on `codex/readable-slugs` at `af94b00c`. Merged `origin/codex/refactor` at `505e77ba` first, producing `c4688486`. The previous implementation covered deck slugs only. This pass keeps stable IDs inside the app and resolves title-based addresses at the shared renderer and command navigation boundary.

## Route coverage

Each address below uses the current slug in the browser URL and can resolve an existing legacy ID or slug alias. The route matrix is a deterministic codec regression, not a substitute for the live checks below. Static keys, file-type prefixes, view modes and dates are retained.

| Family | Addresses and coverage |
| --- | --- |
| Slides | `#/slides/:deck` and `#/slides/:deck/present/:mode/:slide`. Decks keep their original column and alias table. Slides are scoped to the parent deck. Host/SQL test covers exact deck title, UUID, old slide slug and renamed presenter URL. |
| Office documents and Notes | `#/office-docs?id=:doc` and legacy `#/notes/:note`. Legacy Notes links map into the Office workspace. `doc.open`, `doc.list` and `note.get/list` recognize the relevant record namespace. |
| Office spreadsheets and imported sheets | `#/office-sheets?id=:sheet` and legacy `#/sheets/:file`. Native spreadsheets use their Office name, imported files use their Library name. |
| PDFs | `#/pdfs/:pdf`, `#/pdfs/:pdf/sign`. The viewer and signing suffix is preserved. `pdf.open` and `pdf.start_signing` keep their existing authorization checks. |
| Design boards | `#/design/:board`. Board name changes are captured and `design.board.open/list` publish both identifiers. Design screens are selected inside the board, not separate routes. |
| Saved views and Custom pages | `#/views?view=:view`, `#/view-:view`. Both use the saved view title, including pinned pages. Embedded editors continue to use the containing page or Office record address. |
| Tasks and Inbox | `#/tasks/:task`, `#/tasks?task=:task`, `#/tasks-:type?task=:task`, `#/work-inbox?task=:task`. The registered type key stays intact. `task.open/get/list/context` keep stable task IDs. |
| Stickies | `#/tasks?panel=stickies&sticky=:sticky`. Uses the note title from the Stickies record. `task.open` and `stickies.list` use that namespace. |
| Folders and Viewer | `#/folders?folder=:folder&item=:typeKey`, `#/folders?item=:typeKey`, `#/files` alias. Preserves `library:`, `office:`, `deck:`, `board:` and `page:` prefixes plus `tab=viewer`. |
| Library and Media | `#/library/:file`, `#/library-media/:file`, `#/library-documents/:file`, and Library items opened through the Folders Viewer, including legacy `#/folders/:file` and `#/files/:file` links. A file's stored name supplies its slug. |
| Memory | `#/memory` and `#/settings?tab=memory` already have readable static URLs. No shipped record-selection route was found. The slug index can address memory records without putting their private text into URLs. |
| Schedules and Watches | `#/schedules?run=:run` resolves the historical run cursor via its name-based slug. `schedule.openRun` accepts either and `schedule.history` returns both. Schedule and watch lists use static tabs. Scheduled Calendar occurrences retain an occurrence suffix. |
| Chat, message search and approval cards | `#/chat?conversation=:chat&message=:message&approval=:approval`. Conversations use their title, while messages and approval cards get type-based names. Current approvals are addressable before an outcome is saved. |
| Plugins | `#/plugin/:pluginKey/:routeKey`, `#/tasks-:type` and task type filters already use registered readable keys. The Plugins and Agent Plugins catalogs use static tabs and in-page selection, with no saved record ID in the URL. |
| Phone runs | `#/work-inbox?phoneRun=:run` plus legacy `difm://work-inbox?phoneRun=:id`. `phone.open/detail/list` recognize the stored run title and ID. |
| Dashboard notifications | `#/dashboard?notification=:notification`. Uses the notification title where available. `notification.open/read` recognize both identifiers. |
| Calendar | `#/calendar?date=:date&event=:event`. Preserves the date, resolves local event IDs and keeps typed task and schedule occurrence keys. |
| Action Items and meeting review | `#/action-items?item=:item&view=evidence` and its details/default variants. `actionItems.inspect/pending/list` keep the proposal ID available. |
| Saved charts | `#/playground?tab=saved&chart=:chart`. Uses the saved chart title. Pinned charts use the Custom page's slug. |

## Storage and compatibility

- The forward, checksummed migration adds a `slug` column in the shared route index in the app and chat databases, with a unique `(family, slug)` index. Decks retain their existing source-table slug column. The sidecar index keeps IDs and existing references intact, including where record types share the same source table.
- SQLite triggers capture inserts, title changes, and deletions with the record write. Backfill orders legacy rows deterministically. Allocation normalizes to ASCII, adds `-2` and higher suffixes for collisions, and uses `untitled-<type>` when no title is available. Earlier slugs are reserved as aliases. Slide aliases are deck-scoped.
- Existing routes resolve to stable IDs before selection, so UI and command authorization continue to use the same IDs. Canonicalization uses `history.replaceState`, preserving the current history slot, unrelated query parameters, and viewer/presenter state.
- No tracked `*.blank.sqlite` or `*.blank.db` needed regeneration. A blank-database regression exercises the schema with no record or alias rows.
- The parity entry describes the shared read transport. Demo and journey route checks resolve the current slug in SQL and compare the exact saved ID. Demo-script cases, journeys and AI evals were not run.

## Verification

### Browser mode

The app ran on loopback port 5251 with a throwaway profile. Playwright's Chromium download was denied with HTTP 403, so these isolated checks used the Linux Chromium available to the repository's synthetic regression harness. The viewport captures do not include native address-bar chrome. The hashes below were read from the actual browser URL, and SQLite checks confirmed the intended record IDs.

| Family | Observed canonical address | Verified |
| --- | --- | --- |
| Slides | `#/slides/q3-launch-deck`, then `#/slides/q3-launch-deck-revised` | Created and renamed in the UI. The old UUID and previous slug redirected in place, without adding a history entry. The navigation command opened the same deck by title and `slides/<slug>`. [Create](readable-slugs-2026-12-08/deck-created.png) · [Rename](readable-slugs-2026-12-08/deck-renamed.png) |
| Office Docs | `#/office-docs?id=readable-doc-trial-updated` | UUID and previous slug resolved to the renamed document. [Capture](readable-slugs-2026-12-08/doc.png) |
| Office Sheets | `#/office-sheets?id=readable-sheet-trial-updated` | UUID and previous slug resolved to the renamed workbook. [Capture](readable-slugs-2026-12-08/sheet.png) |
| Folders | `#/folders?folder=updated-sample-folder` | UUID and previous slug resolved to the renamed folder. [Capture](readable-slugs-2026-12-08/folders.png) |
| Library Viewer | `#/folders?item=library%3Aslugged-library-sample-txt&tab=viewer` | The file identity, type prefix and Viewer tab were retained. [Capture](readable-slugs-2026-12-08/library.png) |
| Tasks | `#/tasks?task=route-check-task` | UUID selected the seeded task. [Capture](readable-slugs-2026-12-08/task.png) |
| Stickies | `#/tasks?panel=stickies&sticky=route-check-sticky` | UUID resolved to the created sticky and preserved the panel. [Capture](readable-slugs-2026-12-08/sticky.png) |
| Design | `#/design/route-check-board` | UUID resolved to the created board. [Capture](readable-slugs-2026-12-08/board.png) |
| Calendar | `#/calendar?date=2026-12-08&event=route-check-event` | Prefixed UUID resolved to the created event without changing the date. [Capture](readable-slugs-2026-12-08/event.png) |
| Chat | `#/chat?conversation=route-check-conversation` | UUID resolved to the renamed conversation in the chat database. [Capture](readable-slugs-2026-12-08/chat.png) |
| PDF signing | `#/pdfs/route-check-pdf-pdf/sign` | UUID resolved to the imported PDF and preserved the signing route. [Capture](readable-slugs-2026-12-08/pdf.png) |
| Saved charts | `#/playground?tab=saved&chart=route-check-chart` | UUID resolved to the exact saved chart. [Capture](readable-slugs-2026-12-08/chart.png) |
| Custom pages | `#/view-route-check-page` | UUID resolved to the pinned view created from the chart. [Capture](readable-slugs-2026-12-08/view.png) |
| Phone Inbox | `#/work-inbox?phoneRun=route-check-phone` | UUID resolved to the seeded phone run in the chat database. [Capture](readable-slugs-2026-12-08/phone.png) |
| Action Items | `#/action-items?item=route-check-proposal&view=evidence` | UUID resolved to the seeded proposal and preserved the evidence view. [Capture](readable-slugs-2026-12-08/action-item.png) |
| Schedule runs | `#/schedules?run=route-check-schedule` | Legacy cursor resolved to the seeded historical run. [Capture](readable-slugs-2026-12-08/run.png) |
| Dashboard notifications | `#/dashboard?notification=route-check-notification` | Legacy ID resolved to the synthetic test notification. [Capture](readable-slugs-2026-12-08/notification.png) |
| Chat messages and approvals | `#/chat?conversation=route-check-conversation&message=untitled-message-3&approval=untitled-approval` | All three legacy IDs resolved to their exact saved chat, message, and synthetic approval outcome. [Capture](readable-slugs-2026-12-08/approval.png) |

### Automated and synthetic checks

- The unit suite passed with 15 demo-adjacent regressions and 91 desktop tests. A later desktop rerun passed all 93 tests after adding the two legacy Library path regressions. Those regressions did not run demo-script cases.
- Guard negative fixtures passed. Route parity classified 696 routes and IPC actions with zero errors. The tool-coverage allowlist remains at zero grandfathered entries.
- Targeted synthetic tool coverage passed for Design, Slides, saved charts, Folders Viewer, Action Items evidence, schedule run history, Custom pages, and Phone Inbox, including exact record ID checks. This checks the tool path without treating the synthetic engine as a live language-model test.
- The full per-family manual UI, live-chat, legacy-link and rename matrix was not completed. Families without browser evidence above have codec/fixture coverage only. Electron OS-level deep link delivery was not exercised in browser mode.

The in-app chat received both exact prompts, “open the Q3 launch deck” and “open slides/q3-launch-deck”. Neither produced a response or navigation in the smoke window. This leaves live language-model navigation unverified even though the command and synthetic tool paths passed by title and slug.

Type checking, desktop and web builds, route parity, transport inventories, and feature conformance passed during the gates run. The storage checker initially mistook three SQLite trigger bodies for raw transaction starts. The final DDL makes the trigger scope explicit with `FOR EACH ROW`. The storage ratchet then passed at `d27f3d41` with zero raw transactions and zero raw statements. All 30 focused slug tests passed after that change and the legacy Library path correction. The final `DIFM_GUARD_BASE=d27f3d41 pnpm run gates` rerun passed end to end, including the playbook fixture check.

Removing the hash remains a separate history-routing and Electron protocol follow-up.
