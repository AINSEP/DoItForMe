# Spreadsheet command migration with Jini 931

## Status

Jini 931 is released. This branch is on published `@jini-ai/*` 0.7.61 with no packed tarball in any manifest or the lockfile. Sections below that describe the packed build are the earlier record.

Jini check: `registerSpreadsheetTools` and `sheetName` from `@jini-ai/office/spreadsheets/tools`, and `patchWorkbook`, `readRange`, and `bounds` from `@jini-ai/office/spreadsheets`. The app binds the legacy command IDs to Jini's `sheet.format` handler and translates one-based numeric deletion arguments into Jini spans. The binding uses Univer's existing `numberToABC` helper.

## Changes since the previous review

- Restored `sheet.merge_cells`, `sheet.style`, and `sheet.set_column_width`. Numeric `start` and `count` work for row and column deletion alongside Jini's span arguments. Axis and tab deletion retain revision-bound approval.
- Width-only formatting measures the affected columns. The regression resizes five columns in a 50,000-row grid.
- Jini checks saved worksheet and range protection. Tests cover refusals for protected cell writes, appends, number formats, merges, column resizes and row deletion, and the corresponding allowed operations on another sheet. The app keeps its guard for the separate Univer worksheet permission-point resource.
- Renaming an eligible tab updates local references while preserving external workbook references. Main has no assistant tab rename command, so this was verified against the branch's rename path.
- A caller-owned 45,000-row append keeps the same cell array. Protected edits may use Jini's separate staging path. The large-format regression also verifies that Jini can store the format within the saved grid budget while preserving the cell values.

## Remaining gaps, rechecked against published 0.7.61

- Closed in 0.7.61: a converted legacy tab with no visibility flag keeps the hidden or veryHidden state of the original file.
- JINI GAP: Keep an imported tab's colour when exporting an earlier adapter's saved grid. With `convertSavedGrid` and `encodeWorkbook` in place of the app's writer, the 36 spreadsheet tests passed, and a comparison of both writers on an imported file with hidden tabs, notes, validation, conditional formatting, frozen panes, names and links differed only in this: Jini's writer removed the tab colour. The app keeps its writer, imported-tab rename and move restrictions, and its incomplete-layout unmerge and unhide guard.
- JINI GAP: Export the saved history protection check for hosts that keep their own revision store. `checkHistoryProtection` exists in 0.7.61 but no public entry point exports it; only `createWorkbookPort` calls it.
- JINI GAP: Let a host authorize a native-editor capture that changes saved protection rules, and check the worksheet permission-point resource. `enforceSheetProtection` has no authorization input.

## Verification

- Native Node spreadsheet and undo regressions passed 42 tests. They cover legacy saves, export, formula references, protected writes and undo.
- The packed Office build passed the compatibility probes for external references, in-place append and scoped protection.
- Jini's own protection and saved-grid conversion suites passed 32 tests in the separate Jini checkout.
- The pre-push package checks and the guard fixtures passed. Cloud setup could not install privileged system dependencies, FFmpeg or Xvfb. Both pinned Chromium downloads returned HTTP 403. The [draft pull request](https://github.com/AINSEP/DoItForMe/pull/371) records the full workflow results.

UI: The previous review reported that the number-stored-as-text icon can overlap a neighboring cell value. This work did not visually recheck it.
