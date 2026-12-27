# Sheet commands on @jini-ai/office (2026-12-26)

The assistant's sheet editing commands are now registered by `registerSpreadsheetTools` from `@jini-ai/office` **0.7.57** (the newest published, same as every other `@jini-ai/*` here), and workbook patching uses its `patchWorkbook`, `readRange`, `bounds` and model types.

Jini check: `@jini-ai/office/spreadsheets` `registerSpreadsheetTools` + `patchWorkbook`; gaps below.

## Moved to Jini
- Commands: `sheet.read_range`, `set_range`, `add_sheet`, `add_chart`, `format`, `delete_rows`, `delete_columns`, `recalc`, `undo`.
- New from chat: `sheet.manage_sheet` (rename, move), `sheet.delete_sheet` (approval card), and on `sheet.format`: text and fill colour, underline, strikethrough, font, alignment, wrap, row height, hide rows/columns, freeze.
- `merge_cells`, `style` and `set_column_width` are now fields of `sheet.format`; the three commands are deleted.
- Deleted app code: the cell, chart, tab, format, merge, font, width and row/column deletion patching in `embedded-sheets.ts`, `applyNumberFormat`, the merge-command export and `rowPastMerges`.

## Behaviour changes
- `delete_rows` / `delete_columns` take `"2:5"` / `"B:D"`, not start and count.
- Deleting under a chart now shifts or removes the chart (the old code refused). A deletion that would leave a formula on another sheet pointing only at deleted lines is now refused.
- Font size goes to 96 (was 72), column width to 2000 (was 1000).
- Refusal wording for merges, and for reading over 1,000 cells, is Jini's.
- Every edit now copies the workbook once (Jini has no in-place edit). `embedded-append.test.ts`, which pinned the in-place append, is deleted, and the copy count in `embedded-undo.test.ts` changed from 0 to 1.
- Freeze shows on screen but the app's XLSX writer does not export it.
- Five removed code comments are restated in `why-rewordings.json`; please check them.
- Sheets have no review suggestions (only Docs do); nothing there changed.

## Saved sheets
**Nothing is lost, so this PR does not have to wait for Jini's converter.** That holds because the app's own file reader, XLSX writer and editor grid still read the stored grids.

The fixture (`fixtures/saved-sheet.json`) was written by the old code before any change, from a real XLSX import. `sheet-saved.test.ts` opens it, edits one cell, saves and reopens. I also ran nine edits through old and new code and compared stored content, on-screen load and XLSX export.

| Field | Result |
| --- | --- |
| Values, formulas, number-like text | Same. Only the edited cell and its two dependent formulas change |
| Styles, merges, column widths, row heights, charts | Same |
| `custom.difmLayout`, `custom.difmOrigin`, tab ids | Kept |
| XLSX export | No difference in any of the nine edits |
| Top-level grid `id` | No longer written after a grid rewrite; it was already ignored on load |
| `rowCount` / `columnCount` after a deletion | 60 / 26 where the old code stored 59 / 25 |
| Cached value on formula cells after a column deletion | Now stored (was absent) |
| Text written by a later grid rewrite | Stored as type 4; the app's reader shows it as plain text |

**Still waiting on the converter:** moving file import/export and the editor grid to Jini. Jini uses other metadata keys (`custom.xlsxLayout`, `custom.xlsx`), so from reading its code (not run) it would not replay this app's imported formatting.

## Needs Jini (app piece kept)
1. Append preview and 1-based `keyColumns`: `sheet.add_rows` stays the app command.
2. Converter for stored grids: `packages/sheets` XLSX/CSV reader and writer stay.
3. Text typed as 4 (shows a leading apostrophe): editor grid and formula calculation stay.
4. `sheet.query` / `inspect` / `saveResult` / `setRange`: Jini describes SQLite (the app runs DuckDB) and has no hook to re-check file access after a query.
5. `sheet.list` / `create` / `open` / `rename` / `duplicate` / `trash`: shared with Docs; Jini's forward to the host and its trash asks no approval.
6. `patchWorkbook` takes no size or chart limits and does not refuse a screen capture that hides merged data: app checks stay.
7. Jini writes a full style per cell, so large formats exceed the stored-grid limit: the app's `shareStyles` runs on its output.
8. No description for `sheet.undo`: the app's is used.
9. No in-place patch for large workbooks.

## CI steps, run locally on the merged branch (Node 24.24.0)

| Step | Result |
| --- | --- |
| CI workflow guard | pass |
| React hook findings | pass |
| `pnpm run gates` | pass |
| `pnpm run guards:fixtures` | pass |
| `pnpm run tool-coverage` | pass (561 of 561 covered, 0 failures) |
| `pnpm test` | **fail**: 5 tests, which also fail on untouched `main` (35f59a63) |
| `pnpm run coverage` | **fail**: the same 5 tests |
| Package smoke: build, asar check, boot | pass |
| `savant-task` | could not run (dispatch-only paid job) |

The pinned Playwright Chromium download is blocked here, so browser steps used the preinstalled build 1243 (CI pins 1255). The five failures may come from that; I have not confirmed it. They are in `workbook-limit.test.ts`, `page-layout.test.ts` and `segmented-hover.test.ts`.

The bug rows for the fixes on this branch still need adding to the private lessons tracker, which this run cannot reach: (1) an Office file passed back as a plain id (`officeId` fix); (2) Jini command examples failing their schemas and missing usage notes. Both were caught by tests before merge.

UI: in the sheet editor, the "number stored as text" warning icon covers part of the value in the neighbouring cell (seen over B3 with `1e3` in C3). Not compared with `main`.
