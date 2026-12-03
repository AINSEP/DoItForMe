# Files page: handoff (2026-12-02)

Branch `claude/files-page` in `/Users/la/Programming/DoItForMe-files`. Not pushed. The first agent stopped at its context limit, so the work is only partly done. The next agent should continue from here.

## Done (committed)
- **Data** (`apps/desktop/src/main/files/folders.ts`): the tables `file_folders` and `file_placements` (item key `type:id`, one folder per item). Deleting a folder moves it to the shared Trash as collection `fileFolder`. Its subfolders are hidden while it is in Trash. Its items show at the top level as Unfiled until the folder is restored. Purging the folder also removes its subfolders and their placements.
- **Catalog** (`main/files/catalog.ts`): read-only SQL over the other features' tables: Library (all items, not only shared ones), `office_items` (Docs/Sheets, skipping `LIB:` rows), `office_slide_decks`, `design_boards` (with cover), and pinned `editable_views`. If a table is missing, that source lists nothing.
- **Service** (`main/files/service.ts`): rename (Library via the new `library.rename`, Office, board, deck), duplicate (Library, Office), delete (Library, board and page go to the shared Trash; Office goes to Office Trash; decks are not supported because they have no delete), move.
- **Commands** (`main/files/commands.ts`), in the registry:
  - Owner-only UI reads: `files.snapshot` and `files.preview` (native).
  - Chat and UI: `files.list`, `files.locate` (name, plus content of text, Word and quick-note Docs), `files.open` (Files with the item selected, or the editor), `files.move` (by folderId or by path, creating missing folders).
  - Also chat and UI: `files.organize` (folder plan, one approval: risk is destructive for agents), `files.folder.create|rename|move|color|delete`, `files.rename|duplicate|delete`. Agent deletes need approval.
  - IPC: `difm:files:request` / `difm:files:changed`. Bridge entries are in preload and `renderer/web/browser-bridge.ts`.
- **Assistant**:
  - `filesGuidance` is in `desktop-chat-main.ts`.
  - Search keywords are added in `commands/mcp.ts`.
  - `describeWorkspace` knows `files` (`#/files?folder=<id>`).
  - Parity entries: `ipc difm:files:*` and `route /files`. `npm run parity` passes. The script re-sorted the JSON keys, so the diff is noisy.
- **SVG fix** (`packages/library`): `looksLikeSvg` sniffing now stores `image/svg+xml` (kind image). `sanitizeSvg` strips DOCTYPE/ENTITY, script, foreignObject, event handlers and external href/url() before sharp rasterizes it (thumbnails and Quick Look). `main/library/svg-repair.ts` re-sniffs old `.svg` rows that were stored as `application/octet-stream` at startup.
- **Audio**: the `difm-media` protocol now streams `audio/*` as well as video.
- **Drop to upload**: `LibraryImport` now returns `ids`, so a drop can be filed into the current folder.
- **Nav**: `renderer/pages/files/routes.ts` adds the Files panel (group Files, order 5, first in the group, under Tasks) and `filesRoute(hash)`.
- **Renderer building blocks**: `files-model.ts` (rows, sort, selection, path, kindIcon), `use-files.ts` (snapshot plus change subscriptions, action runner), `files-actions.ts` (move, delete, new folder, rename, duplicate, upload, open, reveal), `QuickLook.tsx` (PDF via PdfFile, image via `files.preview`, video and audio via LibraryVideo, text, card for Office, deck, board and page).

## Remaining
1. `FilesPage.tsx`, plus a `FolderTree`, list and grid rows, a context menu (PopoverMenu/PopoverItem from `@jini-ai/ui`) and a Move-to dialog. Use dnd-kit `DndContext` with draggable rows and droppable folders, using the `dropId`/`dropTarget` helpers. Add breadcrumbs, search (this folder or everywhere), sortable columns, OS file drop to `actions.upload`, and the keys Enter (open), Space (Quick Look), Delete and Cmd+A. Select the `item` from the hash on load.
2. Route it in `App.tsx` by adding `renderFilesPage` to the `renderSpecialPage` chain, with ports `{ files, library, pdf, views, decks, design }`.
3. Write `files-i18n.ts` (Spanish), add it to `i18n/dictionaries.ts`, and write `files.css`.
4. Run `npm run gates`, then the hand-check on port 5221 and the AI checks described in the brief.
5. Fill in the pass/fail table below.

## Status
| Check | Result |
|---|---|
| `tsc` main and renderer, eslint on the changed files | pass (at the handoff commit) |
| `npm run parity` | pass |
| `npm run gates` (full) | not run yet |
| Browser hand-check and AI checks | not run yet |

## Warnings
- `files.*` reads see every Library item, not only shared ones. The brief asked for this.
- Column view and docs/sheets content thumbnails are not built. Decks cannot be deleted from Files.
