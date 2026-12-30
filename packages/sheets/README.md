# @difm/sheets

Opens CSV and XLSX into portable worksheet snapshots, applies cell edits to copies, and
provides typed inspection and bounded analytical SQL. The universal entry point exports
`createSheets({ codec, analysis })` and the model and ports. The `./node` entry point provides
ExcelJS, CSV and DuckDB adapters. The optional `./univer` browser entry mounts the editor and
returns cell edits. Install both declared Univer peers, React, and RxJS for that entry. The
desktop host supplies file authorization and persistence.

The first row provides SQL column names. Empty and repeated headers receive unique names.
CSV columns infer booleans and numbers where every nonblank value matches. XLSX uses saved
cell types or cached formula values. Mixed columns use text and blank cells become SQL NULL.
Dates are represented as ISO text. Each query receives one worksheet as the table `sheet`.
Use SELECT, WITH, GROUP BY, SUMMARIZE, or PIVOT. A saved result creates a new CSV, with
formula-like text escaped for spreadsheet applications. An edited XLSX clears the formula
cache and asks Excel to recalculate on load.

Open up to 12 MiB, with a 48 MiB XLSX expansion limit, 20 worksheets, 50,000 rows and
256 columns per worksheet, and 200,000 cells across the workbook. Query previews return
up to 10,000 rows or 10 MB. Saving a query accepts up to 10,000 rows or 10 MB and rejects partial
results. DuckDB runs in memory with external access and extension loading disabled, a
five-second analysis deadline, and a buffer-manager memory cap. File decoding precedes
the analysis deadline.

To move to `@jini-ai/sheets`, publish this package with the same public ports and portable
entry point. The host should supply a permission-aware Library or artifact adapter that
resolves opaque input references and writes fresh outputs. DIFM uses Library metadata
and blob storage, including its existing injected SQLite handle in `app.db`. The sheet
service requires no additional tables. The Univer entry can move with the package. Native hosts
should package the matching DuckDB binding and adjacent
shared library, including when using ASAR.
