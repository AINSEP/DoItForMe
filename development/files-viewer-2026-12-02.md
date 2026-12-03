# Files and file viewer · 2026-12-02

Files has nested folders, drag-and-drop uploads and moves, list and grid views, and folder-scoped or global search. File links open routed Jini tabs with persistent order and a docked assistant. The viewer reuses the PDF signing workspace and Office editors, previews images, text, Markdown, code, audio and video, and offers metadata and downloads for other formats. The profile keeps up to 50 viewer tabs. The Office importer supports DOCX, XLSX and CSV. Saved decks, boards and pages keep their existing editors.

## Feature layout

`apps/desktop/src/features/files/main/index.ts` is the composition root's entry. It takes the database, command registry, navigation, Library file actions and editor ports. `renderer/index.ts` exposes the screens and viewer integration. `contracts/index.ts` holds the shared schemas and route metadata. The browser host serves only each feature's renderer and contracts source roots.

## Assistant parity

`files.open` opens or focuses a tab. Added `files.get`, `files.import`, `files.tags`, `files.share`, `files.download`, `files.view` and `tabs.list/focus/close/reorder`. Existing folder and filing commands remain available. Chat receives open tabs, the active file, PDF page or focused field, and selection when available. Added evals for opening a named file, creating and filing into a folder, moving a folder, and closing the active tab.

## Verification

- Passed `npm ci`, `npm run build --workspace @difm/sortable-nav`, and `npm run gates`. Parity covered 382 routes and IPC actions.
- Checked folder-scoped and global search with synthetic records. The disposable browser host passed folder operations, uploads, tab actions, tags, sharing, byte-for-byte downloads and preservation of eight tabs and their order after restart.
- Playwright inspected the folder grid, legacy Library links, PDF signing deep links, previews, Office editors and the assistant composer with disposable profiles. Browser clicks and typing were blocked by the session approval policy. The coordinator still needs the full click-through and live engine evals.
- Used port 5241 and a fallback on 58421. The sandbox denied a stop signal to the detached host on 5241 (PID 15249).
- GitHub fetch required credentials. The merge used the locally available `origin/main` tip `849f8bf`. The sandbox blocked writes to the linked-worktree index.
