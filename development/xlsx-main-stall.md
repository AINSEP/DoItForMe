# XLSX main-process stall investigation

Measured on main at `a3b84287` using Node 24.22.3 and the built spreadsheet adapter.
Generated numeric workbooks with 20 columns, a header, and either 1,000 or
9,000 data rows. A 5 ms timer ran while each operation was pending. Each
column below gives the range of peak timer gaps across three runs after a
warm-up. These are Node event-loop measurements in milliseconds.

| Operation | 20,000 data cells (63,442 bytes) | 180,000 data cells (530,449 bytes) |
| --- | ---: | ---: |
| Write extracted rows | 61–155 | 733–830 |
| Open and read cells | 25–39 | 249–285 |
| Build editable grid | 31–44 | 289–357 |
| Save a copy with one edit | 75–141 | 786–1,209 |
| Export using the original XLSX and grid | 107–163 | 1,055–2,410 |

A separate run with 180,000 data cells measured 276–312 ms for ExcelJS
`workbook.xlsx.load` alone. Calling the published
`@jini-ai/file-processor/read/xlsx` typed reader on the same loop measured
508–834 ms. In 0.7.57, `dist/read/xlsx.js:44` loads the workbook with ExcelJS
on the caller's thread after archive preflight.

- The spreadsheet picker lists Library metadata through
  `features/documents/src/core/sheets-service.ts`. It does not open workbooks.
- The editor and slide chart source go through the same service. Opening an
  XLSX parses it once for worksheet cells and again for the styled grid
  (`packages/sheets/src/adapters/xlsx.ts:90–95`). The chart only uses the cells.
- Inspect and query use the worksheet codec through the desktop sheet bridge.
  Save-copy, embedded workbook export and extracted-row export also reach
  ExcelJS from the host. Archive validation and asynchronous file reads do
  not move workbook parsing or serialization to another thread.
- Library excerpts already invoke the published reader in a child process.
  The existing workbook worker accepts formula recalculation snapshots.
  Neither interface accepts the editable workbook open, save and export
  operations. The published typed reader does not provide off-thread execution.

The single-file parse already exceeds 200 ms. Yielding between files or
skipping the duplicate parse would still leave that stall. The investigation
stopped at the point where a workbook I/O worker interface would be needed.

The published `@jini-ai/office/spreadsheets/xlsx` codec also delegates XLSX
reads and writes to host-supplied bindings. Switching to that codec alone
would still run the bound file processor on the host loop.

The published `@jini-ai/file-processor/isolated` entry also runs excerpt
extraction in a child. Its `IsolatedFileResult` contains only text, a content
kind and a truncation flag. It cannot return worksheet cells or layout, or
save and export a workbook.

## Checks

App and web builds, desktop type checking, guard fixtures, and the quick
checks passed. The two gate checks that require a trusted base passed on
retry with the verified main SHA. The repository test run passed 1,911 of
1,925 tests on its first pass. All 14 remaining tests failed to launch the
pinned Chromium. The download was denied, and all 14 passed on targeted
reruns with installed Chromium. The native-loader workbook run also passed
12 of 12 tests.
