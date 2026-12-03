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

## Verification (Opus)

I ran the dev server on port 5241 with a throwaway `.difm-test/data` that held only fake files. I drove it from Playwright's bundled Chromium ("Chrome for Testing", headless, over CDP). I did not use the Playwright MCP, because it defaults to Google Chrome.app. Screenshots are in `development/files-viewer-2026-12-02/`.

### Requirements
| # | Requirement | Result |
|---|---|---|
| 1 | Files: folders, uploads, moves, views and search | PASS. These all worked: New folder with an inline name, rename with F2, folder color, Move to… dialog, dragging a file onto a row or onto the tree, dragging a folder into a folder, ⌘⌫ to Trash, the Upload button, OS file drop into a subfolder, list and grid views, folder search, and Search everywhere. The page search matches names only; content search is available only to the assistant through `files.locate`. |
| 2 | Viewer tabs instead of modals | PASS after fixes. Files, Library, Media, PDFs and assistant actions open or focus a tab, with no modal. Tabs switch, close and reorder, and they survive navigating away and a reload. The assistant dock stays open and typeable beside every tab. I did not click through Tasks; it uses the same `openLibraryFile` path. |
| 3 | Viewer by file type | PASS. PDF opens in the signing workspace. Images, text, Markdown, code, video and audio preview. XLSX, CSV and DOCX open in the Office editors. `.bin` shows "No preview" with a download button. Details, Tags and Actions sit in a side panel with tabs. Download asks for confirmation (registry risk `external`). |
| 4 | The AI can do everything (iron rule) | PASS after fixes (see the chat table). The active tab and its file are in the page context. |

### Real chat (Codex 6.2 Sol, then Claude Code Opus 5.5)
| Prompt | Codex | Claude |
|---|---|---|
| "make folders Work, Personal and Receipts and sort my files into them" (main Chat) | Both approvals failed at first with "The command changed while awaiting approval" (the bug below). After the fix, one approval created the folders and moved all 18 files. | One approval filed the 3 new unfiled files into the existing folders. Applied. |
| "where's my video of pink unicorns?" (side panel, from Schedules) | PASS. Said it is in Files → Personal and focused its tab. | not run (context budget) |
| "open the lease", then "close this tab" (side panel) | PASS. It asked which of the 2 leases to open, opened the Oak Street PDF tab, then closed that tab. | not run |
| "move the Q3 budget sheet into Work" (main Chat) | PASS. Used `files.locate` and `files.move`. | not run |
| "what's in this file?" (side panel, .txt tab active) | At first it could not read the file and said "share the file first". After adding `files.read`: PASS, listed the contents. | not run |

### Fixes
- `59ed4b4`: an empty `files.view` call (the viewer's preference refresh) ran as a write. Each write bumps the registry revision, so every pending approval was voided. It is now a read, and writes that change nothing are skipped. Added `files.read`, which reads the text of a file open in a viewer tab, plus its guidance and parity entry.
- `3d4e661`: viewer tabs use Jini's `TabStrip` instead of `TabBar`. It is one scrolling row with a × on each tab, drag to reorder, Delete to close and Alt+Shift+Arrow to move a tab, and the active tab scrolls into view. Before this, the tabs wrapped into 3 rows. The Actions tab now uses an icon toolbar with EN and ES tooltips, and the inspector's three tabs stay on one line.
- `npm run gates` exited 0.

### Left / handoff
- Claude Code still needs 4 prompts: the unicorn question, open and close the lease, the Q3 move, and "what's in this file?".
- I did not run `npm run evals -- --page files`.
- A `sidebar.move` by the user was logged while an approval was pending (Schedules and Memory swapped places), and I don't know what caused it. Any user write while an approval is open still voids that approval, because the registry revision is global.
- The PDF viewer's signing panel and the inspector are cramped beside the dock at 1440 px.

### Handoff after the owner's corrections (Opus, stopped)
- I did not start either owner correction (two tabs "Files/Viewer", then "Folders first" with labels). There are no half-done edits and nothing is stashed. The branch is clean at the commit that adds this note.
- For Codex: the tab work in `3d4e661` (TabStrip, `tabs.*` commands) is superseded by the new design. These still apply: the `files.view` read fix (`59ed4b4`, which unblocked every approval), `files.read` for "what's in this file?", and the icon toolbar in the inspector.
- Bugs still open from the click-through:
  - An unexplained user `sidebar.move` was logged during an approval.
  - The registry revision is global, so any user write voids a pending approval.
  - The page search matches names only.
  - Download asks the user for confirmation even on their own click.
  - The PDF signing panel and the inspector are cramped beside the dock at 1440 px.
- The dev server and Chromium were already stopped by PID, and port 5241 is free.
