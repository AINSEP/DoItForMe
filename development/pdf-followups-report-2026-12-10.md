# PDF follow-ups report, 2026-12-10

Branch `opus/pdf-followups`.

## Built
- `pdf.find_text` reads pages without a text layer with the existing local tesseract OCR when a query is given. Matches keep the page + bounds shape and add `source: 'ocr'` and a 0 to 1 `confidence`. Pages OCR did not read come back as `source: 'ocr-skipped'` items with a `reason` (`limit`, `timeout`, `failed`). Bounded: 8 new pages per call, 60 s per call, results cached per file hash + page (200 pages, in memory).
- `pdf.page_image` (read): one page as a PNG, longest side 1600 px, same image content-block output as `deck.capture`.
- `pdf.rotate_pages` and `pdf.reorder_pages` (local-reversible): save a new draft copy (`-rotated`, `-reordered`) and open it. The original is never changed; deleting the copy is the undo.
- PDF Viewer toolbar: rotate, move earlier, move later icon buttons with translated tooltips, wired through the same commands. The Find button is enabled for scanned PDFs.
- Core port `PdfPageReader` (`features/documents/src/core/pdf-page-reader.ts`), adapter `createPdfPageReader`, wired in `apps/desktop/.../slices/documents.ts` from `openPdfRaster` and `startLocalOcr`.
- `OcrWord` gained an optional `confidence`; `openPdfRaster().raster` accepts `longEdge` and `format`.

## Tests
See the PR description for run counts and CI.
