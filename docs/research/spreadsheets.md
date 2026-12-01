# Spreadsheet editors and analysis for DIFM

2026-12-01

Use Univer’s Apache-2.0 Sheets Core preset in the sandboxed renderer. Use ExcelJS and
the CSV Project codecs for local file exchange. Use DuckDB Node Neo in the host for
SQL over a selected worksheet. The Library owns original files and saved copies.

## Editor candidates

Sizes are npm unpacked bytes for the named entry package, rounded to decimal MB, as checked
on December 1. These exclude transitive dependencies and differ from emitted renderer size.

| Editor | License and maintenance | Size | Electron, formulas and file exchange |
| --- | --- | ---: | --- |
| Univer | Apache-2.0 OSS. Releases through 1.6.2 on Nov 25, 2026. | 0.34 MB preset | React 19 works with the browser preset. Canvas/grid, worksheet model and formula engine support a local editor. Native file exchange for XLSX and CSV is commercial; supply local codecs. [Repository](https://github.com/dream-num/univer), [npm preset](https://www.npmjs.com/package/@univerjs/preset-sheets-core), [file exchange](https://univer.ai/blog/ai-agent-update-excel-financial-model-without-breaking-formulas/) |
| FortuneSheet | MIT. React and core last published 1.0.4 on Nov 6, 2025. | 8.22 MB React, 6.78 MB core | Browser-native React workbook and built-in formula calculation. The grid accepts its own sheet model. XLSX exchange goes through the companion FortuneExcel project. CSV needs a separate codec. [Repository](https://github.com/ruilisi/fortune-sheet), [npm](https://www.npmjs.com/package/@fortune-sheet/react), [FortuneExcel](https://github.com/corbe30/fortuneexcel) |
| x-spreadsheet | MIT. Its original repo points to a successor. npm 1.1.9 dates to May 20, 2021. | 1.22 MB | Canvas widget with an imperative API and a small formula set. The grid reads and writes its own JS data. XLSX/CSV need a converter. The original release cadence makes it a poor long-term dependency. [Repository](https://github.com/myliang/x-spreadsheet), [npm](https://www.npmjs.com/package/x-data-spreadsheet) |
| Jspreadsheet CE | MIT in the upstream repo. CE 5.0.4 published Aug 25, 2025. | 0.31 MB | Compact DOM-grid option for a renderer. Supports CE formulas through a separate library. CSV import/download and experimental XLSX integration are available. Verify the formula runtime against Electron’s CSP before adopting. [Repository](https://github.com/jspreadsheet/ce), [npm](https://www.npmjs.com/package/jspreadsheet-ce), [CE docs](https://bossanova.uk/jspreadsheet/docs/) |

Handsontable’s non-commercial distribution and AGPL options were excluded. The selected Univer
preset pulls in 145 MiB of unpacked `@univerjs/*` development files on the macOS workspace.
The built editor is a lazy renderer chunk of about 6.44 MB minified (1.57 MB gzip), plus
CSS and hyphenation assets. The installer uses the bundled browser assets.
The adapter mounts only the cell grid and formula bar and maps cell edits back to the original
Library item. [Handsontable license](https://github.com/handsontable/handsontable/blob/develop/docs/content/guides/technical-specification/software-license/software-license.md), [Univer preset](https://docs.univer.ai/guides/sheets/features/core)

ExcelJS is MIT and its current 4.4.0 release dates to October 2023 (21.83 MB unpacked).
It reads and writes XLSX in the host and retains features its workbook model supports.
The editor displays cell data and formulas. Edited copies ask Excel to recalculate formulas.
UTF-8 comma-delimited CSV uses `csv-parse` and `csv-stringify`. CSV stores values and
can be exported locally. Full Excel fidelity, including advanced charts, external references,
and array-formula and pivot metadata, requires wider compatibility work.
[ExcelJS](https://github.com/exceljs/exceljs), [CSV Project](https://csv.js.org/)

## DuckDB

| Option | Fit |
| --- | --- |
| Node Neo, MIT | In-memory databases, prepared-statement type checks, streaming results, interrupts, and prebuilt macOS and Windows bindings. The pinned 2.0.1-r.1 API is 0.69 MB unpacked, plus 66.0 MB for the macOS arm64 binding or 63.5 MB for Windows x64, before installer compression. Bundle the native library and binding outside ASAR. [Node Neo](https://duckdb.org/docs/lts/clients/node_neo/overview), [npm](https://www.npmjs.com/package/@duckdb/node-api) |
| DuckDB-Wasm, MIT | Chromium and Node support, registered local buffers, and workers. Avoids native binding packaging. The npm 1.33.1-dev57.0 distribution is 149.38 MB unpacked across its bundled variants and assets. Browser workers and WASM assets would need Electron file-origin handling, and the WASM runtime has memory and extension-loading constraints. [Repository](https://github.com/duckdb/duckdb-wasm), [npm](https://www.npmjs.com/package/@duckdb/duckdb-wasm) |

DuckDB has built-in CSV and Parquet readers. The Excel extension reads XLSX as tabular data.
DIFM uses its workbook codec for CSV and XLSX intake, then inserts values into a fresh in-memory
table called `sheet`. SQL cannot read host files, load extensions, write files, or reach the network.
A single prepared SELECT-class statement can use aggregation, `SUMMARIZE`, or `PIVOT`. The host caps
result rows and bytes and interrupts queries on cancellation or timeout. Parquet is a future input
format. Use the existing A2UI pie chart tool and Recharts for charts from query results.
[CSV](https://duckdb.org/docs/current/data/csv/overview), [Parquet](https://duckdb.org/docs/current/data/parquet/overview), [Excel](https://duckdb.org/docs/current/core_extensions/excel), [PIVOT](https://duckdb.org/docs/current/sql/statements/pivot), [DuckDB settings and isolation](https://duckdb.org/docs/current/operations_manual/securing_duckdb/overview)
