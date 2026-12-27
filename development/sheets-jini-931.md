# Spreadsheet command migration with Jini 931

## Status

Draft. Merged `origin/main` at `18b6ab25`. The committed manifests and lockfile use published Jini 0.7.60. Cloud verification used `@jini-ai/office` packed from AINSEP/Jini#931 at `889817df49c287596ce31fcc7f8dd713ca383733`. GitHub CI uses published packages and may fail until the fixes are released and the dependency is updated here.

Jini check: `registerSpreadsheetTools` and `sheetName` from `@jini-ai/office/spreadsheets/tools`, and `patchWorkbook`, `readRange`, and `bounds` from `@jini-ai/office/spreadsheets`. The app binds the legacy command IDs to Jini's `sheet.format` handler and translates one-based numeric deletion arguments into Jini spans. The binding uses Univer's existing `numberToABC` helper. `convertSavedGrid` and `encodeWorkbook` were exercised separately for XLSX compatibility.

## Changes since the previous review

- Restored `sheet.merge_cells`, `sheet.style`, and `sheet.set_column_width`. Numeric `start` and `count` work for row and column deletion alongside Jini's span arguments. Axis and tab deletion retain revision-bound approval.
- Width-only formatting measures the affected columns. The regression resizes five columns in a 50,000-row grid.
- Jini checks saved worksheet and range protection. Tests cover refusals for protected cell writes, appends, number formats, merges, column resizes and row deletion, and the corresponding allowed operations on another sheet. The app keeps its guard for the separate Univer worksheet permission-point resource.
- Renaming an eligible tab updates local references while preserving external workbook references. Main has no assistant tab rename command, so this was verified against the branch's rename path.
- A caller-owned 45,000-row append keeps the same cell array. Protected edits may use Jini's separate staging path. The large-format regression also verifies that Jini can store the format within the saved grid budget while preserving the cell values.

## Remaining gaps

- JINI GAP: Recover original XLSX visibility for converted legacy tabs whose saved grid has no visibility flag. The packed encoder round-tripped a stored hidden flag to `veryHidden`, but made a legacy tab visible when that flag was absent. Main's exporter preserves the original state. The app retains its current writer, imported-tab rename and move restrictions, and its incomplete-layout unmerge and unhide guard. The Jini template writer still defers to the original layout when the saved layout is incomplete.
- JINI GAP: Expose saved history protection for hosts that keep their own revision store. The check in 931 is internal to `createWorkbookPort`. The app's spreadsheet undo and recorded command inverses use its embedded-editor history. Binding the tool alone does not invoke Jini's repository restore checks.
- JINI GAP: Support native-editor collaborator authorization when capturing a workbook. The headless Jini capture check refuses a capture that changes saved protection rules. Main's native save accepts such captures after editor-side authorization. A host needs an authorized capture path to preserve that behavior, and a scoped check for the worksheet permission-point resource.

## Verification

- Native Node spreadsheet and undo regressions passed 42 tests. They cover legacy saves, export, formula references, protected writes and undo.
- The packed Office build passed the compatibility probes for external references, in-place append and scoped protection.
- Jini's own protection and saved-grid conversion suites passed 32 tests in the separate Jini checkout.
- The pre-push package checks and the guard fixtures passed. Cloud setup could not install privileged system dependencies, FFmpeg or Xvfb. Both pinned Chromium downloads returned HTTP 403. The [draft pull request](https://github.com/AINSEP/DoItForMe/pull/371) records the full workflow results.

UI: The previous review reported that the number-stored-as-text icon can overlap a neighboring cell value. This work did not visually recheck it.
