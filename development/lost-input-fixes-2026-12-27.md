# Lost input and freeze panes (2026-12-27)

Four bugs from clicking through the built app. Each was reproduced in the built Electron app under Xvfb, with a throwaway data folder, before any code changed.

| Bug | Reproduced | Result |
| --- | --- | --- |
| Sheet: click a cell once, type, Enter, text gone | Yes. Text showed only in the formula bar | Fixed (`packages/sheets/src/adapters/univer.ts`) |
| Sticky: leave without pressing the tick, text gone | Yes. Empty on return | **Not fixed. Jini owns the editor** |
| PDF form: close the tab before saving a copy, entries gone | Yes. No dialog, empty on reopen | Fixed (`features/documents` PDF viewer) |
| Freeze panes missing from XLSX | Yes, on export (`views: null`) and on import | Fixed (`packages/sheets` XLSX layout, `sheet.format`) |

The sheet bug is not a virtual display artifact. Univer's type-to-edit listener returns early while `DISABLE_AUTO_FOCUS_KEY` is set, and the new test fails the same way in headless Chromium.

## Jini gaps

- JINI GAP: `StickyEditor` (`@jini-ai/office/stickies/react`, 0.7.61, the latest) holds a draft in component state and saves only on the tick, Ctrl/Cmd+Enter, convert or close. It should save a changed, non-stale draft when focus leaves the editor and when it unmounts, and report a failed save, as the slide editor does with `onLeaveSave`. `StickiesBoard` and `StickyWindow` offer the host no way to do this.
- JINI GAP: export `followGridFocus` from `@jini-ai/office`. The app repeats its two focus listeners.
- JINI GAP: `@jini-ai/office/spreadsheets/xlsx` neither imports nor exports frozen panes, though `patchWorkbook` sets them.

## Limits

- Unsaved PDF entries are kept in memory. Quitting or reloading the app drops them.
- A workbook imported before this change shows no frozen panes (export still keeps the file's). Unfreezing it by command is refused until it is imported again. Unfreezing it in the grid does not remove the file's panes.
- XLSX stores the number of frozen rows and columns. Panes frozen while scrolled are saved as the same number counted from the first row and column.
- The assistant path for freeze was tested at the command level. No engine login was available, so it was not tried through chat.

## Other UI seen, not changed

- PDF viewer: "Preview changes" and "Save edited copy" sit flush against the left edge and the tab bar.
- PDF viewer: the field name tooltip has stray up and down arrows beside it.
- Stickies: the page heading reads "All Tasks" above the stickies description.

## Tracker

The private lessons tracker is not reachable from this run. Rows for these four bugs still need adding, with the causes in the commit messages.
