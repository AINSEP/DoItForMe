# First-call merge · 2026-12-03

Merged `codex/first-call` at `7a5aefb` into the supplied integration base at `e3a0deb` in merge commit `769572f`. The incoming report includes the Sonnet verification and links to its engine results. [First-call branch report](first-call-2026-12-02.md#verification-sonnet)

| Conflict | Resolution |
| --- | --- |
| `contracts/live-document.ts` | Added the context request and reply alongside document read, save, deck export and failure messages. |
| `main/action-items/review-tools.ts` | Kept the deletion. The Tasks feature owns review through `actionItems.pending` and `actionItems.review`, with the old chat names resolving to these commands. |
| `main/action-items/tools.ts` | Kept desktop chat and source-access checks, linked proposals, and the plugin-enable continuation. Added the approval and retry message. |
| `main/chat-ipc.ts` | Wired the context exchange beside live document save and deck render. Preserved attachment and reference scope. |
| `main/chat-live-document.ts` | Shared the one-use renderer exchange, kept aborts and errors and the longer deck deadline, and matched context replies to context requests. |
| `main/commands/aliases.ts` | Kept the Action Items review aliases and the flat schedule creation alias. |
| `main/commands/mcp.ts` | Kept closed runner allowlists and required a local chat page context for `get_page_context`. |
| `main/desktop-agent-turn-policy.ts` | Carried page-context and live Office operations in the same run scope. Kept workspace refresh and command guidance. |
| `main/notes-wiring.ts` | Kept Notes and Action Items source tools. The Tasks registrar supplies review and confirmation. |
| `main/tasks/ipc.ts` | Kept tracker availability in both UI and chat, AI redaction and enabled-type guards. Added filtering, sort and pagination before returning rows, and retained step notes and the Tasks draft handlers. |
| `main/views/embedded-tools.ts` | Shared Office ID resolution across doc and sheet reads, edits, opening, saves and exports. Kept the live save path and exported the accepted revision with a pending count. |
| `renderer/live-document.ts` | Dispatched context, editor save and deck rendering over the same exchange. |
| `renderer/pages/tasks/TaskBoard.tsx` | Retained dense rows and Board paging. Annotated rows and the Board for page context. |
| `renderer/pages/tasks/TaskDetails.tsx` | Added selected-task context alongside the run picker, task history and icon toolbar. |
| `renderer/pages/tasks/TasksPage.tsx` | Kept typed navigation, Inbox and phone queues, tracker import, and create and reference flows. Used first-call's 50-row list pages. |
| `development/parity/route-tool-parity.json` | Combined the tool mappings and preserved the stricter reason categories. Added the context exchange and kept Calendar, Office, research and Tasks entries. |

During integration, the lightweight editor address schema and task list schema were kept loadable before any workspace build so the parity checker could start from a clean install.

## Sonnet follow-ups

| Gap | Fix |
| --- | --- |
| Rejected memory, export and pin arguments | The chat command aliases accept `memory.propose` with `content` and `office.export` with `markdown`. `page.pin` resolves the current authorized revision when omitted and still checks explicit revisions. |
| Large chat lists | `assistant_render_ui` accepts up to 50 table rows and advertises a 4,082-byte schema. Dense chat tables scroll with a sticky header. For longer task lists, `task.open` links to the paginated view. Task list paging uses the same typed command, and `task.context` and `get_page_context` expose the current offset. |
| Priority in the To-do list | Added a compact column with distinct icons and English and Spanish tooltips and accessible names. The existing `task.list`, `task.create` and `task.update` commands expose and change the underlying value. |
| Eval idle detection | Uses the visible composer stop control. Unrelated Stop buttons and localized labels no longer determine whether a turn is running. |
| “What am I looking at?” on Chat | `get_page_context` reports Chat and the preceding workspace and selection when the window observed them. A fresh window reports that it has no previous workspace. |

## Verification

`npm ci`, `npm run build --workspace @difm/sortable-nav` and `npm run gates` exited 0. Parity checked 511 routes and IPC actions with zero classification errors. `node --check evals/lib/drive.mjs` passed.

Playwright MCP used bundled Chromium on `http://localhost:5266` with a disposable profile seeded with 500 To-dos, 500 Action Items and 500 phone runs. Inspected the saved light and dark screenshots at 1280 and 1440 px. The first browser pass caught lost focus during page loading and a clipped Spanish status badge. Retested the focused buttons and widened the status column. [Screenshots](firstcall-merge-2026-12-02/)

| Control or flow | Result |
| --- | --- |
| Next and Previous Tasks page | Pass. Both directions kept focus. Enter activated Next. Full pages showed 50 one-line rows. |
| Priority indicator and task editor | Pass. Hover labels and accessible names covered high, normal, low and unset in English and Spanish. Created and edited a fake task, and dismissed the editor by Escape and the close icon. |
| List, Board, Reference data and Back | Pass. Typed navigation opened the board and reference routes. Board showed 25 rows. |
| Engine and model picker, Run and Decline | Pass. Selected Claude and Codex, picked the Codex model, and confirmed the preview showed the task and model. Declined before starting the run. |
| Inbox and Phone runs | Pass. The queue showed 25 one-line rows, paged, and opened the selected fake transcript. |
| Tracker preview and confirmation | Pass in a synthetic agent registry call. `task.types` advertised tracker support, preview returned `previewId`, and the confirmation imported the exact 500 staged rows. |
| Action Items paging, review, approve, dismiss and Open task | Pass. The 500-proposal queue stayed at 25 rows per page. Approval created a sourced To-do and dismissal removed its proposal. |
| New Office item and Cancel | Pass. Docs and Sheets creation icons and the cancel control had localized tooltips. Opened both dialogs and cancelled. |
| Doc save and export | Pass. DOCX, Markdown and HTML contained the saved paragraph. The PDF download had a valid header and end marker. An offline command check read by both ID fields and verified accepted Markdown export reported and preserved the pending suggestion. |
| Calendar navigation, Sources, Events and Refresh | Pass. Month, Week, Day, List, Today and period arrows worked. The approved Action Item appeared on its due date. |
| Calendar drag and Move task due date | Pass. Drag moved the fake To-do to Dec 4. The date dialog moved it to Dec 5, which persisted. |
| Chat table and sort | Pass. The tool emitted all 50 rows in a synthetic reply, and Chromium scrolled to the last row with its header visible. The due column sort responded. |
| Main Chat context | Pass. Fresh Chat reported no preceding workspace. Navigating from a selected To-do to Chat kept the task title, route and revision in the preceding workspace snapshot. |
| Memory compatibility and page pin | Pass in offline command checks. Memory text normalized from `content`; pin succeeded with an omitted revision and gave the `view.get` instruction for a stale revision. |

Four additional cases are ready for the coordinator. The real-engine run, the seven reported idle timeouts, the external Calendar provider and live phone actions remain unverified here. No automated suites or engine evals ran. [Coordinator scenarios](../evals/scenarios/firstcall-merge.json)

The browser and dev hosts were stopped by their recorded PIDs. Port 5266 is free.

The sandbox denied writes to the linked worktree’s `ORIG_HEAD` and `index.lock`. The merge and follow-ups used a temporary index and updated the integration branch. The attached index still reflects the original base.
