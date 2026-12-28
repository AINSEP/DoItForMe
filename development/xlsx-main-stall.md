# XLSX work stalls the desktop main process

Report only. No code changes: `@jini-ai` 0.7.60 exports no off-thread XLSX reading or writing.

## Measured on `@jini-ai` 0.7.60
The app's spreadsheet adapter (`packages/sheets`), Node 24.24.0, Linux. A 5 ms timer ran while each
operation was pending. Numeric workbooks with 20 columns and a header. Peak timer gap in ms, the
range over three runs after one warm-up.

| Operation | 20,000 cells | 180,000 cells |
| --- | ---: | ---: |
| Write extracted rows | 48–56 | 429–458 |
| Open and read cells | 18 | 151–159 |
| Build editable grid | 24–26 | 221–232 |
| Save a copy with one edit | 55–67 | 569–643 |
| Export using the original XLSX and grid | 75–89 | 706–736 |

Opening an editable XLSX reads it twice (cells, then grid), so the two open rows add up.

## What Jini exports
- `@jini-ai/file-processor/read/xlsx` and `write/xlsx` call ExcelJS on the caller's thread
  (`dist/read/xlsx.js:44`, `dist/write/xlsx.js:137` for the template load).
- `@jini-ai/file-processor/isolated` runs a child process but returns excerpt text only
  (`IsolatedFileResult`): no typed cells, no layout, no save or export.
- `@jini-ai/office/spreadsheets/xlsx` reads and writes through host-supplied bindings, so it runs
  wherever the host calls it.
- `@jini-ai/sandbox/node-worker` is a general worker runner with a queued capacity
  (`createQueuedWorkerCapacity`). It has no XLSX entry.

## Exact gap
JINI GAP: a bounded off-thread XLSX service (open with cells and grid, save edits, export over an
original workbook, write rows) that keeps typed cells, layout and original workbook content, with
queued admission, a timeout and a memory cap.

## Earlier prototype
Branch `fix/xlsx-main-stall` (PR #361) holds an app-written worker entry over the sandbox runner.
Its report measured 22–93 ms gaps at 180,000 cells for copy-save and export. It is not brought over
here, because the worker would be app code standing in for the gap above.
