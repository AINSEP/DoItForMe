# Office merge · 2026-12-03

Merged `codex/office-export` at `d3a3026` into `integrate/office-merge` at `0c3a591`. Merge commit `f1229de`. [Office branch verification](office-export-2026-12-02.md)

| Conflict | Resolution |
| --- | --- |
| `apps/desktop/src/main/local-services.ts` | Kept the command-gate Office export, `legacyInput`, and Calendar registration in `wireWorkspaceCommands`. Passed the Library and file store to Docs and kept the Slides navigation and Library wiring. |
| `apps/desktop/src/main/slides/tools.ts` | Registered one `deck.export` command. The editor renders its revision-checked snapshot and chat renders the saved deck into the Library. Kept `deck.open`, `deck.save`, and the ID and search aliases. |
| `apps/desktop/src/main/views/ipc.ts` | Routed document edits to `doc.save`, legacy PDF and DOCX requests to `doc.export`, and other legacy exports to `office.export`. The renderer pilot still calls `office.export` directly. |
| `development/parity/route-tool-parity.json` | Kept the per-action mappings and reason categories. Mapped the new Docs and Slides editor routes and the deck-open action, classified the new live-editor replies as transport, and closed the `doc.edit` gap in the baseline. |
| `development/scripts/check-route-tool-parity.ts` | Kept the schema-based inventory, hidden-command validation, and baseline checks. Added the Docs and Slides editor URLs alongside the signing route. |
| `evals/lib/checks.mjs` | Retained Calendar's rendered entry checks and awaited the Office checks for Library reply links, PDF page counts, and visible editor text. |
| `evals/run.mjs` | Kept passing the browser page to the combined checks. The automatically merged driver retains Calendar fixture steps and the busy-chat fix for the “Stop using” chip. |

The merged commands are `doc.save`, `doc.export`, `deck.open`, `deck.save`, and `deck.export`. Chat exports return Library links. The browser-host download streaming and chat-scoped `library.get` fixes remain in the integration.

Follow-up `e622886` switched document exports to the editor's typed export service and made the parity compiler resolve workspace schemas before package declarations have been built. Follow-up `dc9a03d` routed the Slides editor through typed `invoke('deck.open')` and classified that action in the parity manifest.

## Verification

`npm ci`, `npm run build --workspace @difm/sortable-nav`, and `npm run gates` exited 0. Parity checked 491 routes and IPC actions with zero classification errors. The three changed eval harness files passed `node --check`.

Playwright MCP used bundled Chromium on `http://localhost:5263` with disposable data. Port 5263 was initially occupied by Schedules and became free before the successful run. Closed the browser and stopped the test host.

| Control or flow | Result |
| --- | --- |
| Docs → New document → Save document | Pass. Typed a paragraph, saved it, and confirmed it after a full reload. |
| Docs → Export DOCX, PDF, Markdown, HTML | Pass. All four downloaded. DOCX, Markdown, and HTML contained the saved paragraph. The PDF opened as one page. The legacy export bridge also returned PDF and Markdown. |
| Slides → New deck → Add slide → Save slide | Pass. Typed the title, subtitle, and bullets. Exports were disabled during an unsaved edit and available after saving. Reopening the deck showed the saved second slide. |
| Slides → Export PPTX and Export PDF | Pass. The PPTX contained the second slide's title and bullets. The PDF opened as two pages. A stale revision was rejected. |
| Calendar → Month, Week, Next, Previous, Today, Events, Sources, Refresh | Pass. The fake To-do appeared on its due date in the grid and sidebar. Navigation, source tabs, and refresh worked. |
| Chat → Add context → Choose chat references | Pass. A search across 500 fake notes returned 50 single-line rows at 30 px each. Selecting note 500, saving, reopening, and cancelling worked. |

Inspected Docs, Slides, and Calendar in light and dark at 1280 and 1440 px, plus the reference-picker scale check. [Screenshots](office-merge-2026-12-02/)

Real-engine chat turns and live Google Calendar remain pending. The existing Office report also records the same-turn `doc.read {}` issue after `doc.open`. [Office branch verification](office-export-2026-12-02.md)

Git could write the branch ref and commits, but the sandbox denied writes to the linked worktree's index and merge state. The commits used temporary Git metadata. The attached index still reflects the integration base, so plain `git status` can show false changes in this worktree.
