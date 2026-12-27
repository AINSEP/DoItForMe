# Sheet commands on @jini-ai/office (2026-12-26)

The initial migration registered the assistant's sheet editing commands with `registerSpreadsheetTools` from `@jini-ai/office` 0.7.57 and used its `patchWorkbook`, `readRange`, `bounds`, and model types.

Jini check: `@jini-ai/office/spreadsheets` `registerSpreadsheetTools` + `patchWorkbook`; gaps below.

## Office 0.7.59 follow-up

Compared with `origin/main` at `18609b75` and checked the Jini capability index, capability table, published declarations, and runtime exports.

- Main's native deletion and Jini's `allowBrokenReferences` option both produced `=#REF!` in a surviving cross-tab formula after deleting its referenced row. The app enables the option for row and column deletion, with the existing revision, protection, bounds, and chart checks.
- The 0.7.59 schema adds operations before axis deletion and new options for charts, formatting, and tabs. The app selects schemas by operation and advertises the options it can render and save. The undo command uses Jini’s newly published description.
- The editor now passes its private revision to Jini in place for cell writes and appends. The original cell arrays remain available for the hidden-data check and the original JSON for undo. Jini still replaces the array it appends to, so main's array-identity guarantee remains open.
- `convertSavedGrid` and `encodeWorkbook` replayed sheet identity, order, style, and protection in a synthetic rename and reorder. An unchanged legacy grid exported through that encoder made a `veryHidden` sheet visible. Main retained its visibility. Jini also kept template merges and hidden axes after a clear against an incomplete saved layout. The app keeps its existing export path and imported-layout guards.
- JINI GAP: preserve the source worksheet visibility in legacy grids and persist explicit layout clears when the imported grid is incomplete. Scoped edit permission checks and preservation of external workbook references on rename are also still open.

The native focused run passed all 35 spreadsheet and undo tests, including protected ranges, native tab deletion refusal, incomplete imported layouts, and the 10,000-row append. The draft pull request records the workflow results and the remaining differences from main. The sections below record earlier reviews.

## Moved to Jini
- Commands: `sheet.read_range`, `set_range`, `add_sheet`, `add_chart`, `format`, `delete_rows`, `delete_columns`, `recalc`, `undo`.
- New from chat: `sheet.manage_sheet` (rename, move), `sheet.delete_sheet` (approval card), and on `sheet.format`: text and fill colour, underline, strikethrough, font, alignment, wrap, row height, hide rows/columns.
- `merge_cells`, `style` and `set_column_width` are now fields of `sheet.format`; the three commands are deleted.
- Deleted app code: the cell, chart, tab, format, merge, font, width and row/column deletion patching in `embedded-sheets.ts`, `applyNumberFormat`, the merge-command export and `rowPastMerges`.

## Behaviour changes
- `delete_rows` / `delete_columns` take `"2:5"` / `"B:D"`, not start and count.
- The app refuses row and column deletions that would move or remove chart data, as on main. Jini still refuses a deletion when a surviving formula refers only to the deleted span.
- Font size goes to 96 (was 72), column width to 2000 (was 1000).
- Refusal wording for merges, and for reading over 1,000 cells, is Jini's.
- Every edit now copies the workbook once (Jini has no in-place edit). `embedded-append.test.ts`, which pinned the in-place append, is deleted, and the copy count in `embedded-undo.test.ts` changed from 0 to 1.
- The assistant format command omits freeze because the app’s XLSX writer does not save frozen panes.
- Four removed code comments are restated in `why-rewordings.json`; please check them.
- Sheets have no review suggestions (only Docs do); nothing there changed.

## Saved sheets
The app’s file reader, XLSX writer and editor grid still read the existing saved grids. The comparison below covered nine edits and did not cover exporting imported worksheets after a rename or reorder.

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

## Second review

Compared the branch with `origin/main` at `35f59a63` and checked the Jini export index, capability table and installed Office 0.7.57. The app now checks grid and chart deletion bounds, treats empty strings as data for merges, reserves stable IDs for new tabs, caps format and chart ranges, checks size before recalculation, advertises the app’s range-write limits, and omits assistant freeze. The regression tests cover a 10,000-row append and undo as well as the restored out-of-bounds deletion check.

- JINI GAP: `patchWorkbook` needs a row and column deletion option that turns references wholly inside the removed span into `#REF!` in surviving formulas and continues the edit.
- JINI GAP: `@jini-ai/office/spreadsheets/xlsx` needs an `encodeWorkbook` option that binds a saved tab ID to its original XLSX worksheet identity and exports in saved tab order. Matching by current name drops the original worksheet on rename and retains the original order on move. The capability index lists a saved-grid converter upstream, while the installed version exports no compatible converter or binding option. The app export adapter remains in place.
- JINI GAP: `patchWorkbook` needs an owned-input or no-clone option to restore the in-place large-append guarantee. The undo regression checks data and dimensions across the large append.

Local checks on Node 24.22.3 with pnpm 10.33.2 passed the workflow guard, React hook check, guard fixtures, quick checks, 23 native spreadsheet tests, five editor undo tests, and direct checks of the advertised tool schemas. The browser download was blocked with HTTP 403. The browser steps use the environment’s installed Chromium for local verification. PR #371 records the complete workflow step results.

## Final review fixes

Compared the draft branch with main at `35f59a63`. Main was already in the branch. Checked Jini's capability index and capability table, then checked the Office 0.7.57 exports and the implementations used by the app.

| Finding | Main and final branch behavior |
| --- | --- |
| Protected grids | Main used the native engine for deletion, merge, style and resize. The app now refuses direct Jini mutations when the saved grid carries protection rules or points. The guard is workbook-wide because some edits can rewrite formulas on other tabs. |
| Approval for deleting tabs | Main's editor-patch schema had no tab deletion operation. The native schema and request handler now reject direct tab deletion. The assistant's revision-bound delete command goes through the approval card. |
| Deletion approval text | Main refused to move or remove chart data. The row and column cards now describe that refusal. |
| External sheet references | Main's assistant sheet commands did not rename tabs. Office 0.7.57 can rewrite an unquoted external reference during tab rename, so the app refuses rename in workbooks with external references. |
| Deleted dimensions | Main's native delete reduced the selected axis. The wrapper saves the reduced dimension, preserves the other dimension and caps both at the editor limits. |
| Adding an empty tab | Main added to the worksheet list without creating a grid. When the grid was omitted, the app now keeps it omitted. When a grid is present, it reserves an ID without restoring the grid. |
| Incomplete imported layout | Main's XLSX export only cleared original layout for a complete saved layout. The new Jini format commands refuse unmerge and unhide for an imported tab with an incomplete layout. The existing native editor and its capture workflow are outside this command guard. |
| Format bounds and empty style | Main bounded native merge, font and resize operations and required a font setting. The app checks those bounds and rejects a blank style before Jini patches the grid. |
| Imported tabs | Main's export matches original tabs by name and retains their source order. The app refuses Jini rename and move for tabs matched to the original XLSX. |

Jini check: `@jini-ai/office/spreadsheets` `patchWorkbook` and `@jini-ai/office/spreadsheets/tools` `registerSpreadsheetTools`.

- JINI GAP: `patchWorkbook` needs a permission preflight hook for the cells, axes and worksheets it will mutate.
- JINI GAP: `patchWorkbook` tab rename needs formula reference handling that preserves all external workbook qualifiers and tab names.
- JINI GAP: `@jini-ai/office/spreadsheets/xlsx` needs original worksheet identity binding and saved tab order on export, and support for explicit merge removals and hidden-state clears on incomplete imported layouts. The upstream index lists `convertSavedGrid`, which Office 0.7.57 does not export.
- Still open: deletion refuses when a surviving formula refers only to the deleted span. Main wrote `#REF!`. `patchWorkbook` needs an option to keep the edit and emit `#REF!`.
- Still open: `patchWorkbook` copies the workbook on every edit. An owned-input or no-clone entry point is needed.

The focused native spreadsheet regression run passed 25 tests. The workflow guard, React hook comparison and guard fixtures passed. The pinned pnpm frozen install succeeded. The workflow's apt steps require privileges unavailable here, and downloading the pinned browser returned HTTP 403. The PR records the rest of the workflow results.
