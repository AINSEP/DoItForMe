# Embedded Spreadsheet and Document editors

The Spreadsheet and Document catalog components can be added to a Custom page or View. Their component settings accept a new resource or a compatible workspace source. A Spreadsheet uses the Library's Univer grid. A Document uses the shared TipTap editor package with rich formatting, tables, images, links, find and replace, word count, page view, and printing.

A blank component has a resource keyed to its page and node. Multiple components linked to the same source share their working content. Files from the Library remain available as the original import. A linked Note receives accepted and manual changes, and a later edit in Notes refreshes the embedded document. Export a workbook as XLSX or export a single worksheet as CSV. Documents export as DOCX or PDF.

Main chat and the sidebar send embedded operations through the same revision-checked executor as the canvas. Spreadsheet operations commit immediately. Document operations appear as successive suggestions, and the user can accept the batch or undo suggestions individually. The content history records each write, including imports and manual saves, independently of the page layout history.

The Page Builder skill describes how to discover both catalog components, create or bind them, and address them by page and component IDs. Each write uses the editor revision returned by its read or previous write.

## Verification

The final gate passed through `npm run gates` with `npm_config_ignore_scripts=true` after the development build had compiled the workspace prerequisites. It ran Desktop lint, TypeScript checks, and a production build.

The walkthrough used visible Chrome against `npm run dev` on port 5183 and a disposable application profile. A Codex CLI run remained pending and was stopped. Claude Code completed the composition and editing runs.

| Surface | Result |
| --- | --- |
| Main chat | Claude Code created, previewed, and pinned **Workshop Workspace** with a Spreadsheet and a Document. Two `doc.insert` operations produced the **Invitation** and **Schedule** suggestions before acceptance. [Chat preview](embed-sheet-doc-2026-12-01/01-main-chat-composition.png) · [Document suggestions](embed-sheet-doc-2026-12-01/03-document-live-suggestions.png) |
| Enabled Page Builder | Enabled the bundled plugin and asked Claude Code to follow its skill. It searched for a template, then composed, previewed, and pinned **Studio Planner**. It added a tab and rows, recalculated the sheet, and suggested document content and formatting. [Plugin composition](embed-sheet-doc-2026-12-01/13-enabled-page-builder.png) |
| Sidebar chat | Claude Code located the shared CSV, filled the live sheet, added the chart, and read back **375** for `=SUM(B2:B4)`. The existing `sheet_query` command returned a DuckDB configuration error, so Claude grouped the four rows from `sheet_inspect`. [Sheet and chart](embed-sheet-doc-2026-12-01/05-sidebar-sheet-values-formula-chart.png) |
| Canvas and source binding | Added both component types with the canvas picker. Configured titles and linked a CSV from the Library source picker on a separate View. Graphed numeric cells in the linked CSV. Bound the Document to a Note, saved an embedded edit, and reopened Notes to see the same text. [Library binding](embed-sheet-doc-2026-12-01/02-library-binding.png) · [Linked Note](embed-sheet-doc-2026-12-01/14-note-write-through.png) |
| Manual edits and history | Typed into the Univer grid, edited the document, and saved both. Asked Claude Code to rewrite the schedule in the sidebar. Used **Undo suggestion** and reloaded the page. Then selected the notebook sentence, had Claude Code rewrite only that selection, accepted the suggestion, and rolled it back with **Undo AI edit**. The previous schedule, manual paragraph, workbook, and chart reopened. [Rewrite](embed-sheet-doc-2026-12-01/07-suggested-section-rewrite.png) · [After reload](embed-sheet-doc-2026-12-01/08-saved-page-after-reload.png) |
| Editor controls | Added and switched worksheets, added a line chart, recalculated, and canceled both spreadsheet dialogs. Exercised paragraph styles, font and size, alignment, text marks, lists, blockquote, code block, links, find and replace, table insertion and row and column controls, image insertion, undo and redo, and page view. [Chart dialog](embed-sheet-doc-2026-12-01/10-chart-dialog.png) · [Word processor](embed-sheet-doc-2026-12-01/09-word-processor-toolbar.png) |
| Downloads | Downloaded CSV, XLSX, DOCX and PDF. Reopened the spreadsheets through the Library, imported the DOCX into a separate embedded editor, and opened Chrome print preview. The DOCX retained both headings, the list, and the manual paragraph. [XLSX round-trip](embed-sheet-doc-2026-12-01/11-xlsx-round-trip.png) · [Print preview](embed-sheet-doc-2026-12-01/12-print-preview.png) · [Document export](embed-sheet-doc-2026-12-01/04-document-exports-page-view.png) · [DOCX round-trip](embed-sheet-doc-2026-12-01/06-docx-round-trip.png) |

## Format behavior

XLSX preserves cells, formulas, and worksheet tabs. Workbook charts are saved with the embedded editor. CSV exports the selected worksheet's displayed values. DOCX conversion preserves common word-processor formatting, including headings, lists, emphasis, tables, links, and supported images. The editor's selection rewrite currently accepts a unique selection within a paragraph or heading.

The browser host and disposable Chrome instance were stopped by PID. Port 5183 and the Chrome debugging listener were clear afterward.
