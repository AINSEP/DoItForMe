# Tasks merge · 2026-12-03

Merged `codex/tasks-run` at `2d8d54d` into `integrate/tasks-merge` at `f074ffa`. Merge commit `b46b2c2`. [Tasks branch verification](tasks-run-2026-12-02.md)

| Conflict | Resolution |
| --- | --- |
| `apps/desktop/src/main/local-services.ts` | Kept `wireWorkspaceCommands` for Calendar and transcription alongside the Tasks registrars. Wired phone navigation, agent selection, drafts, Action Items and tracker file access. Preserved `legacyInput`, typed invocation, Office exports and Library wiring. |
| `apps/desktop/src/renderer/web/browser-bridge.ts` | Kept Calendar and generic typed invoke alongside Tasks and Phone Runs navigation and agent-selection change notifications. |
| `development/parity/route-tool-parity.json` | Combined both sets of tools and routes. Classified task execution, phone runs and reference saves per action, plus the new Action Items, Tasks and Inbox URL variants. Classified selection change as transport. Removed 17 resolved task gaps from the baseline. |
| `development/scripts/check-route-tool-parity.ts` | Kept the schema-based action inventory, reason categories, hidden-command validation and gap baseline. Added the Tasks URL variants alongside the Office editor and signing URLs. |
| `evals/lib/drive.mjs` | Kept the single busy-chat check that excludes the skill chip in English and Spanish. Kept the Tasks and Action Items eval scenarios. |

The integration brings in `task.run`, `taskRun.refresh`, `taskRun.review`, `task.open`, `task.context`, the agent-picker commands, draft and reference commands, `phone.*`, and `actionItems.pending` and `actionItems.review`. Tracker preview returns `previewId` to chat, and confirmation accepts that ID or the existing UI token. The Office `doc.save`, `doc.export` and `deck.*` commands, Library links and research-doc changes remain in the branch.

Follow-up `d44a655` moved Action Items route helpers into the Tasks contracts so parity runs before the Notes workspace build. Follow-up `f68d59e` routed Tasks and Phone Runs navigation through typed `invoke`, and used translated icon buttons for Run and the touched page headers.

## Verification

`npm ci`, `npm run build --workspace @difm/sortable-nav` and `npm run gates` exited 0. Parity checked 507 routes and IPC actions with zero errors. `node --check evals/lib/drive.mjs` passed. The lockfile keeps the published `@jini-ai/*` packages at 0.7.4.

Playwright MCP used bundled Chromium on `http://localhost:5264` with a disposable profile and fake records. Inspected the light and dark screenshots at 1280 and 1440 pixels. The seed included 505 tasks, 500 phone runs and 500 Action Items. Tasks, phone runs and proposals each rendered 25 single-line rows per page. [Screenshots](tasks-merge-2026-12-02/)

| Control or flow | Result |
| --- | --- |
| All Tasks, Next and Previous, open task and Back | Pass. Paging showed a fresh set of rows and typed navigation opened and closed the selected record. |
| List and Board, Reference data and Back | Pass. Board selection and the reference panel appeared on the corresponding routes. |
| New task and Cancel, Edit and Save, Move to Trash and Cancel | Pass. The edit persisted after leaving the task. The cancelled trash prompt preserved it. |
| Engine, model, Run and Decline | Pass. Codex and Claude pickers rendered. Run confirmation showed the selected Codex model. Declining produced the expected refusal and HTTP 400 for that request. |
| English and Spanish toolbar labels | Pass. New task, Reference data, Run, Edit and Move to Trash had translated accessible names and tooltips. |
| Tracker chooser, preview pagination, Cancel and Confirm import | Pass. Paged through the 500-row preview, cancelled, reopened it and imported 500 fake tasks. |
| Inbox Tasks and Phone runs, open run, activity and Back | Pass. The Inbox showed waiting tasks, and the typed phone navigation opened the correct transcript and activity. |
| Action Items paging, open proposal, Approve, Open task and Dismiss | Pass. Approval created one sourced To-do and dismissal removed the other proposal. The Agent Plugins icon opened the plugin page. |
| Docs, New document, Save, Export DOCX and Export PDF | Pass. DOCX contained the saved paragraph and the PDF download had valid PDF header and end markers. |
| Calendar, Month and Week, Next, Previous, Today, Events, Sources and Refresh | Pass. The To-do created from Action Items appeared on its due date and in the Events sidebar. |

Real-engine chat, live phone actions and Google Calendar were outside the browser check. The incoming branch report records the known Action Items chat source-authorization issue. Automated test suites and engine evals were skipped. [Tasks branch verification](tasks-run-2026-12-02.md)

The sandbox allowed the commits and branch ref to be written and denied writes to the linked worktree's index and merge state. The merge and follow-ups used temporary Git metadata. The attached index still reflects the integration base. The browser was closed. The sandbox denied SIGTERM to the exact detached browser host PID 96402, which still listened on port 5264 after the npm launcher exited.
