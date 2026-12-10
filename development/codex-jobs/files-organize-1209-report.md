# Files organize (2026-12-09): report

Branch `opus/playground-canvas`, worktree `DoItForMe-playground`. Dev server in browser mode on port 5197, with a throwaway data dir (`$TMPDIR/difm-design-samples`). Screenshots are in `development/handchecks/files-1209/`.

| Item | Commit | State |
|---|---|---|
| 1. Rename in place (Viewer header and bottom sheet) | `591996fa` | Done |
| 2. Edit and Trash icons on Media, Library and Folders cards | `3fc3fa46` | Done |
| 3. Details form (description, notes, keyword chips) | — | **Waiting for the coordinator's OK** to add two renderer command ids in `packages/contracts/src/renderer-command.ts`, which is outside my area |
| 4. Searchable folder picker | `c29d1381` | Done |
| 5. Remove the folder tree pane inside a folder | `a4ca2bc7` | Done |

## What was run
Per the Mac rules, I did not run typecheck, lint, build, gates or the full test suite. Codex Cloud checks after push.

- **Targeted tests** (`node --test`):
  - `core/file-name.test.ts`: 2/2 pass.
  - `react/files/folder-picker.test.ts`: 2/2 pass.
- **Item 1.**
  - UI: the name turns into a field; Enter saves; Esc cancels; an empty name is refused with a visible reason; the extension is kept; the bottom sheet does the same.
  - Chat: asked to rename the newest duplicate. The AI called `files.list` → `files.rename` → `files.open`. PASS.
- **Item 2.**
  - Hover, keyboard focus and touch: icons are hidden, shown on hover, shown on Tab focus, and always shown on touch.
  - Edit dialog: renames, and refuses an empty name.
  - Trash dialog: focus starts on Cancel; Cancel keeps the file; Delete moves it to Trash and shows a status message.
  - Library documents tab: has the Actions column, but the data dir has no documents, so there were no rows to check.
  - Chat: asked to trash the newest duplicate in Temp. The approval card was auto-approved and 1 copy remained. PASS.
- **Item 4.**
  - Viewer: "rec" shows Temp / Receipts; Enter selects it; Esc keeps the previous value; "zzz" shows only `New folder "zzz"`; typing "Archive 1209" then Enter creates and selects the folder; Move works.
  - Folders panel: the current folder is excluded from the list; the empty "New folder…" option switches to a name field; Enter with no name shows "Type a name for the new folder."
  - No page errors.
  - Chat: (1) move the screenshot into the folder that starts with "Rece". The AI used `files.move` and opened Receipts. (2) Create "Tax 2026" and move the file there. The AI used `files.folder.create` → `files.move` → `files.open`. PASS.
- **Item 5.** Before and after screenshots, plus a chat check. PASS.

## Notes
- **Item 4 needed no new AI commands.** `files.move` and `files.folder.create` already cover the picker's jobs, and the AI finds folders by name through `files.list`.
- **Picker list placement.** The list sits in the page flow instead of popping up over it, so the 300px Folders panel and the Viewer's bottom sheet don't clip it.
- **"Scan folders".** There is no existing feature that watches or scans a disk folder: a search for watch, scan, chokidar and `fs.watch` in `apps`, `features`, `packages` and `plugins` found nothing. As the brief asked, "scan folders" is covered by the picker, which searches every folder in the app.
- **No "before" screenshots for item 2.** Hot reload applied the change before I took them. The item 5 "before" shots show the old folder rows.
- **Harness quirks** (`evals/lib/chat-check.mjs`, not edited):
  - In the item 2 check, `toolCalls` came back empty in `turns.json` even though the trash happened.
  - The reply text sometimes holds the page body.
  - The pass/fail result was judged from the app state (the rows and the URL).
- **Item 3 plan** (sent to the coordinator):
  - Add migration step `0002_file_details` with table `file_details(item_key PK, description, notes, updated)`. Keywords reuse the existing tags.
  - Add `files.details.get` and `files.details.set`, each with a parity entry, an example and a behavior test.
  - Make `files.search` and `files.locate` match description and notes, and make Library `listItems` search them too.
  - Add the fields to the Edit dialog, which reaches the AI commands through `ui.invoke`.
