# Saved spreadsheet compatibility

The branch point pinned `@jini-ai/office` 0.7.62. The merged main pins 0.7.63. The spreadsheet and file-processor distributions match across both versions. The 0.7.63 converter kept the saved tab IDs, and its calculator reproduced the formula boundary difference below. The prior review is in [Sheet commands on Jini](../sheets-jini-2026-12-26.md). The reader, writer, grid adapter, and calculator stay in the app.

The comparison fixture starts with the saved Budget workbook and gives Notes and Summary different hiding levels. It opens, edits, saves, reopens, and exports the workbook, then checks both dependent formula results, the saved grid, the exported style and merge, both tab hiding levels, and the hidden row and column. The candidate calculator passed that fixture. The boundary case below changes the value that would be saved.

## Retest of earlier gaps

| Earlier finding | Result on 0.7.62 |
| --- | --- |
| Broken references on deletion | `patchWorkbook` with `allowBrokenReferences: true` changes the Budget-dependent formula to `=#REF!*2`. Main already passes the option. |
| Owned editing and append identity | An owned `sheet.add_rows` with `inPlace: true` returns the supplied workbook and reuses the existing cell array. Main already uses this option. |
| Tab identity, order, and visibility | `convertSavedGrid` with `difmLayout`, `difmStylesOmitted`, `difmOrigin`, and the original XLSX retained the saved IDs and recovered `veryHidden`. `encodeWorkbook` retained both hiding levels, styles, merges, and hidden axes in the complete Budget fixture. The encoder binds `sheet-N` to the source worksheet and writes the saved order. |
| External formula references | Renaming Budget with the formula `=[Book.xlsx]Budget!A1+Budget!A1` keeps the external qualifier and tab name and updates the local reference. Main has a regression for this. |
| Worksheet and range protection | Scoped native rules refuse changes inside protected areas and accept unrelated changes. Main uses those rules and still guards saved permission points. |
| Undo | `spreadsheetToolDescription('sheet.undo')` and the registered tool have a description. Main uses it. |
| Catalog and result saving | `buildSpreadsheetTools` delegates list, open, create, rename and duplicate to the host catalog. `sheet.trash` has delete risk and approval copy. `sheet.saveResult` passes the source revision match to the host. |
| Workbook limits and merging | `patchWorkbook` accepts `sheetLimits` and checks whether a capture hides populated cells under merges. The app still checks its dense editor bounds, total workbook limits, and chart position. |
| Styles and editor text | Formatting still writes inline styles per cell. Number-like text still uses grid cell type 4. The app keeps style sharing and converts ordinary forced strings for display. |

Jini gap: `createNodeSheetCodec().save` needs to enforce the configured CSV cell length and the host's parser bounds on the source and the edited result. Save a CSV whose first cell contains `'a'.repeat(32768)`, pass `limits: { cellChars: 32767 }`, and edit the adjacent cell. The pinned codec writes the copy. The app refuses the input.

The pinned `@jini-ai/file-processor/read/xlsx`, `write/xlsx`, and `csv-dialect` entries supply the processor callbacks. The assembled codec read the same values in the two-tab probe and imported the hidden row, hidden column and veryHidden tab. It also rejected an edited XLSX whose final bytes exceeded `fileBytes`.

Jini gap: `createNodeSheetCodec().save` needs to enforce the configured dense worksheet area and cell limits after edits. Start with two populated cells in column A and write to zero-based row 1000, column 255 with `limits: { cells: 200000, rows: 50000, columns: 256 }`. The Jini codec saves the XLSX. The app refuses it because its dense worksheet area is 256,256 cells.

Jini gap: `encodeWorkbook` needs an explicit representation for clearing imported merges and hidden axes on an incomplete saved layout. Set row 4 and column C hidden in the original Budget sheet, remove both flags and the complete-layout marker from its saved grid, then convert and export with the template. Both axes are still hidden.

Jini gap: The published editor entry point needs its optional preset dependencies declared for consumer installation and a plain-text mode for ordinary number-like text. Import `@jini-ai/office/spreadsheets/univer` in the pinned clean install to reproduce the missing sort preset. Independently, write `"0042"` and format that cell to materialize its grid data. The cell uses type 4, which has a visible apostrophe in the editor.

Jini gap: `buildSpreadsheetTools` needs a preview for `sheet.add_rows` and an option to preserve the app's one-based numeric `keyColumns` inputs. Inspect its published schema. It accepts column letters, reports one-based skipped rows, and has no preview field.

Jini gap: `sheet.query` in `buildSpreadsheetTools` needs a post-query source authorization hook and SQL descriptions that can match the host's configured dialect. Revoke the source after `load` while an injected query is pending. The tool returns the result directly from `host.sheets.query`. `sheet.saveResult` already hands the revision to the host for its save-time check.

Jini gap: `sheet.trash` needs action-specific risk for restoring a workbook. Inspect the tool's descriptor and run it with `trashed: false`. The same delete risk applies to either boolean. The app's shared catalog remains in use.

Jini gap: `patchWorkbook` needs worksheet permission-point evaluation and host limits for dense sheet area, aggregate workbook size and chart coordinates. Add `SHEET_WORKSHEET_PROTECTION_POINT_PLUGIN` with `edit: false` and edit a different tab to exercise the missing permission-point handling. A chart referencing `IV1:IW1` also goes beyond the app's column limit.

Jini gap: `patchWorkbook` needs to intern repeated cell formatting in the saved styles table. Apply an underline to `A5:A10` after editing `A5`. The six cells each carry their own style object.

Jini gap: `calculateWorkbook` from `@jini-ai/office/spreadsheets/univer-calc` needs to honor host worksheet bounds when padding the calculation grid. Give it a worksheet with `rows: 1`, `columns: 256`, `A1` containing `=COLUMNS(1:1)`, and `IV1` containing a value. It returns 262 for A1, and the app calculator returns 256.
