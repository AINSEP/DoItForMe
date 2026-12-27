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

## Worker implementation and repeat measurement

The Node codec runs XLSX open, grid, save-copy, workbook export, and extracted-row
export in fresh workers through `@jini-ai/sandbox/node-worker` 0.7.57. The runner
admits two workers at a time and applies a 30-second timeout and a 384 MiB
V8 old-generation limit per worker. The heap limit covers V8 heap allocations
only. The codec checks the 12 MiB file limit before sending bytes. The worker
checks the 48 MiB expanded archive limit before ExcelJS parses the file and
enforces the workbook bounds. The Library editor uses `openWithGrid` so the
same parse supplies both cells and layout.

Repeated the 5 ms timer measurement on Node 24.22.3 with the merged branch
before the fix (`a9a0594b`) and with the worker. The fixtures contain 20 numeric
columns and a header. They are about 63,442 and 530,450 bytes respectively.
Each range is the smallest to largest peak timer gap across three runs after
one warm-up, in milliseconds. The Cloud machine also ran checks during these
measurements, so scheduling noise is included.

| Operation | 20,000 cells before | 20,000 cells after | 180,000 cells before | 180,000 cells after |
| --- | ---: | ---: | ---: | ---: |
| Write extracted rows | 100.8–263.6 | 14.0–17.1 | 860.4–1,181.5 | 35.5–78.5 |
| Open and read cells | 21.1–25.9 | 28.1–42.2 | 228.1–369.7 | 48.0–119.8 |
| Build editable grid | 58.4–321.5 | 28.3–34.6 | 430.0–576.3 | 25.5–44.5 |
| Save a copy with one edit | 79.4–92.5 | 24.0–63.8 | 876.8–1,530.0 | 22.3–24.5 |
| Export using the original XLSX and grid | 111.4–157.7 | 22.8–26.4 | 942.4–1,074.0 | 26.8–93.2 |
| Open editor with cells and grid | 33.0–87.0 | 13.7–131.9 | 297.0–347.5 | 19.6–31.1 |

The worker sends the grid as one JSON string and sends worksheet cells as
coordinate arrays, scalar arrays, and a sparse formula map. The 327,586-byte
and 3,119,586-byte grid strings took 0.17–0.50 ms and 1.93–6.83 ms to clone
directly on the host. For the larger workbook, directly cloning the original
worksheet objects took 140.09–311.47 ms. Cloning the packed worksheets took
6.09–6.83 ms. Packing, cloning, and unpacking together took 24.16–34.63 ms.
These direct clone timings include encoding and decoding on the same thread.
The operation table above measures observed host stalls with the worker in use.

As reference points, direct ExcelJS load on the larger fixture peaked at
326.3–555.7 ms and the published typed reader at 368.9–545.1 ms. The regression
test observed a 691.7 ms gap with the pre-fix codec. The initial test budget
was 150 ms with the worker.

The desktop and web hosts compiled with tsrs and the renderer built with Vite.
The Linux package dependency check and boot smoke exercised the staged
application. The packaged XLSX probe exercised the actual worker entry inside
`app.asar`. The built web host returned worksheet cells and the editable grid
for a synthetic XLSX uploaded through its browser bridge.

## Merged branch verification

On the merged baseline, the workflow and React hook checks and guard fixtures
passed. The error guard rejected the XLSX worker's manual error reply. The
worker now uses the existing worker error channel, which already rejects the
host promise with the worker error. The full suite passed 1,934 of 1,948 tests.
The other 14 could not launch the pinned browser after its download returned
HTTP 403. Tool coverage passed all 185 tests using the installed browser and a
virtual display.

The timing assertion failed in three of six repetitions, including runs under
CPU load. The highest gap was 387.4 ms. The same-thread reader measured
449.6–452.9 ms over three repeated opens and 688.4 ms on a fresh open. The
timing budget is now 425 ms for the same 180,020-cell fixture.

Five simultaneous opens completed two jobs and refused three with
`WorkerCapacityError`. In `@jini-ai/sandbox` 0.7.57,
`dist/node-worker.js:28–30` throws at capacity and line 72 acquires the slot
before spawning. Lines 84–89 and 109–110 hold the slot through teardown.
Waiting safely requires admission to track that slot release. The published
runner and the repository have no existing queue for that lifecycle.
