# Seed stress · 2026-12-03

Branch `codex/seed-stress`, based on `a5a8a86`. Browser verification used disposable profiles on `http://localhost:5275` and Chromium through Playwright MCP.

## Results

| Check | Result | Evidence |
| --- | --- | --- |
| Install and sortable navigation build | Pass | `npm ci` and `npm run build --workspace @difm/sortable-nav` exited 0. The first install hit a permissions error in the shared npm cache. The retry used a writable temporary cache. |
| Repo gates | Pass | `npm run gates` exited 0. Parity checked 570 routes and IPC actions with zero classification errors. The Spanish catalog check, lint, typechecks and build passed. Vite reported its large-chunk warning. |
| Seed and data integrity | Pass | Seeded fresh profiles with `npm run seed:demo -- --user-data <dir>`. Read-only checks verified 15 Docs, 8 Sheets, 6 decks, 10 PDFs, 3 images, 3 WAVs, 312 distinct files in Archive Index, 120 tasks, 30 Calendar entries, 4 pending Action Items, 4 phone runs, 4 paused schedules, 6 memories and 2 saved views. Checked the stored budget values, CRM final row, unsigned fields, form field names and missing scan text layer. |
| Profile guard | Pass | Rejected a non-empty directory without `--force`, a symlink to a simulated configured profile even with `--force`, and a disposable profile held by the running browser host. A forced seed preserved a pre-existing sample file. A second forced run recognized the completed seed. |
| Scenarios | Pass for preflight | `npm run evals -- --stress --list` loaded 195 total cases and selected 142 stress runs, including 106 selections from 53 new cases. The new cases use 24 main-chat and 29 docked prompts. Prepared 64 SQL assertions against the seeded app schemas and resolved every named initial record. |
| Docs, Sheets and Slides | Pass | Opened the kickoff with its contextual dock, headings, table and loaded map. Verified the budget's six-category chart and formula results of $12,800 planned and $1,375 remaining. Used the sheet address box to reach A2001 and saw LK-2000. Opened the image slide and its notes in the 20-slide deck. |
| PDF signing, forms and scan | Pass | Reached page 3 of the lease and saw both blank required fields over their lines. Entered values in four text inputs and toggled the checkbox in the three-page access form. Rendered the receiving scan and manually invoked the app's local OCR once. It returned KELP-4827. |
| Folders and media | Pass | Opened the 312-item Archive Index and searched for Procurement reconciliation, which narrowed it to 52. Opened the images list, located the WAV under All and started its five-second audio player. Chromium exposed a decoded duration and no media error. |
| Calendar, tasks and Inbox | Pass | Saw the 3 PM handoff, 9 AM opening and both weekly meetings in Week view. Opened the To-dos list and saw all three priorities and pagination. Opened the fake phone queue and its request transcript, then verified the source attachment link. |
| Action Items, Schedules, Memory and saved views | Pass | Saw the four proposals and cited source lines. Checked all four paused schedules, the pinned memory and the live desk queue's dated task rows. The Spanish schedules screen rendered **Programaciones** and **En pausa**. |
| Live engine scenarios | Deferred | The case library is ready for the coordinator's real-engine run. No assistant prompts were sent to a real or fake engine and no automated test suite ran. |

The first seed exposed a Library module cycle during standalone imports. The two callers now import their existing search and tagging schemas from one shared module. The browser pass also caught that phone history belongs in `chats.db`. A fresh seed verified the four Inbox rows in that database and in the browser.

## Browser evidence

| Before or after | View | Screenshot |
| --- | --- | --- |
| Before | Empty Docs, light, 1440×900 | [01](seed-stress-2026-12-03/01-before-docs-light-1440.png) |
| Before | Empty Folders, dark, 1024×700 | [02](seed-stress-2026-12-03/02-before-folders-dark-1024.png) |
| After | Populated Docs, light, 1440×900 | [03](seed-stress-2026-12-03/03-after-docs-light-1440.png) |
| After | Kickoff and dock context, light, 1440×900 | [04](seed-stress-2026-12-03/04-kickoff-dock-light-1440.png) |
| After | Budget chart, light, 1440×900 | [05](seed-stress-2026-12-03/05-budget-chart-light-1440.png) |
| After | CRM row 2001, dark, 1024×700 | [06](seed-stress-2026-12-03/06-crm-tail-dark-1024.png) |
| After | Image and speaker notes in the long deck, dark, 1440×900 | [07](seed-stress-2026-12-03/07-deck-image-dark-1440.png) |
| After | Unsigned lease fields, light, 1024×700 | [08](seed-stress-2026-12-03/08-unsigned-contract-light-1024.png) |
| After | Archive Index, dark, 1024×700 | [09](seed-stress-2026-12-03/09-after-archive-dark-1024.png) |
| After | Dense Calendar week, light, 1440×900 | [10](seed-stress-2026-12-03/10-calendar-week-light-1440.png) |
| After | Entered form values, dark, 1024×700 | [11](seed-stress-2026-12-03/11-access-form-dark-1024.png) |
| After | Source evidence beside the review queue, dark, 1024×700 | [12](seed-stress-2026-12-03/12-action-items-dark-1024.png) |

Opened and inspected all 12 images. The Doc and dock keep the title and commitments legible side by side. The signing view keeps the blank marks and primary action visible together on the smaller screen. At 1024px the existing CRM column widths and folder tree truncate long labels, while the formula bar and breadcrumb recover context. The existing bar chart starts its axis at 850, which makes the smallest category look almost zero. The Calendar week starts at midnight, so the seeded 3 PM event sits below the first viewport. The PDF form sidebar scrolls and truncates the sample email in its narrow input.

The baseline ran via `npm run dev`. The populated checks used the same browser host with the existing fake Calendar provider. Stopped host PIDs 84732, 87777 and 93448 and confirmed no listener remained on port 5275.

## Scope and references

The seed uses local app services and a fake Calendar provider. Weekly meetings are represented as dated instances, matching the event list the app receives from Google. The check covered local OCR and the human signing handoff. It did not certify a signature, sign in to external services, verify an actual calendar connection or execute real-engine approvals and chained tasks. The fixture setup and coordinator commands are in [demo-data.md](demo-data.md).

- Tovu's generator keeps fixture content rooted in the same data that drives the seeded experience. The demo likewise generates stored artifacts and their dated references from one authored corpus. [Tovu generate-seed-content.ts](/Users/la/Programming/Tovu/development/scripts/generate-seed-content.ts)
- Tovu's fixture builder keeps grading data outside model-facing payloads. The DIFM harness passes each user prompt to the assistant and keeps the structured checks in the runner. [Tovu tool-search-argument-fill-fixture.ts](/Users/la/Programming/Tovu/development/evals/tool-search-argument-fill-fixture.ts)
- Read the installed Jini UI/UX skill before inspecting the app. The job adds demo content and exercises existing controls and layouts.

## Git

The linked worktree could not create its `index.lock`. The commit was staged with a temporary `GIT_INDEX_FILE` using `read-tree`, `add -A`, `write-tree`, `commit-tree` and `update-ref` against the shared Git directory. The normal linked index remains stale under the sandbox. The temporary index verifies the committed tree matches the workspace. No push was made.
