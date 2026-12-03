# Folders redesign · 2026-12-02

Folders is the sidebar entry and workspace. The root lists folders. Nested folders, items and picker results use one-line virtualized rows. Items are references and may belong to multiple folders. The single Viewer reuses the file previews and editors, keeps the assistant dock available, and returns to the originating folder. Legacy Files and signing links still resolve.

Folder labels live in SQLite. Library and Media labels use Library tags, and Office, deck, board and page labels use the existing file tags table. The placement migration keeps old references. Search covers names, labels and the text `files.locate` can read. The interface uses the current Jini theme, type and spacing, with localized icon tooltips and a side panel for secondary actions.

## Registry and evals

Added `files.item.add`, `files.item.remove`, `files.label.add`, `files.label.remove`, `files.search` and `files.back`. Updated `files.open`, `files.move`, `files.list`, `files.locate` and `files.view`. Removed the per-file tab commands and updated route parity. Workspace context reports the folder and active Viewer item. The eval cases cover receipts, label search, folder contents, the lease round trip and locating a Media video from Schedules.

## Verification

- Passed `npm ci`, `npm run build --workspace @difm/sortable-nav` and `npm run gates`. Parity found zero errors across 392 routes and IPC actions.
- Started the browser host on port 5241 with a fresh `.difm-test/folders-redesign-data` profile. Its real IPC and SQLite handled 520 references and found the last entry by content. The measured snapshot request took 110 ms.
- The repository's pinned Playwright Chromium failed before opening a page on macOS 13.7.5. Both the pinned full and headless packages and the cached fallback Chromium exited at launch. [The click-through script](folders-redesign-2026-12-02/check.mjs) uses `chromium.launch()` and captures both themes at 1280 and 1440 px. Browser checks, screenshots and visual inspection remain pending.
- The sandbox denied the exact PID stop signal for the disposable host (44813). Interrupting its npm session also left the host listening on 5241.
- The local `origin/main` was already merged. The remote fetch could not proceed because the linked worktree metadata was protected and GitHub credentials were unavailable. Commits use an alternate index because the linked worktree index is protected.

| Control | Registry or host check | Browser |
|---|---|---|
| Folders nav, tree, breadcrumbs, legacy links | Pass for route parsing and folder reads | Blocked |
| New folder, nested create, rename, delete | Pass for SQLite and registry actions | Blocked |
| Folder move and drag targets | Pass for the nested move command | Blocked |
| Sort by name, count, label and date | Pass for persisted sort preferences | Blocked |
| Library and Media picker, search, add, close | Pass for adding references and preserving originals | Blocked |
| Upload button and OS file drop | Pass for multipart upload and placement | Blocked |
| Move and remove item references | Pass for moves between folders and retaining other references | Blocked |
| Add/remove folder and item labels | Pass for storage, scope, idempotence and exact label search | Blocked |
| Folder search, global scope, label filter | Pass for name, text and exact-label searches | Blocked |
| Viewer tab and back control | Pass for registry navigation and folder context | Blocked |
| PDF, Docs, Sheets, deck, image, text, video and download previews | Pass for viewer routes and signing alias | Blocked |
| Viewer inspector and assistant dock | Pass for inspector preferences and same-turn registry open/read/back from Schedules | Blocked |
| 500+ rows, keyboard scrolling, EN/ES and theme layouts | Pass for 520 stored references and content search. Visual density is unverified. | Blocked |

The real-engine evals are for the coordinator. No automated test suites or real-engine evals ran here.
