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
- Local: `features/documents/src/testing/pdf-page-reader.test.ts` 6 pass (cache, page limit, failed page, timeout skip, page image, page move order). oxlint on changed files clean. Why-guard `[]`.
- CI: first run failed gates twice (typed-refusal guard, then error ratchet); both fixed with 5 Whys commits. CI run 48609115687 on 05a8dee9: gates, test, tool-coverage all success. `behavior-pdf-pages.test.mjs` (real tesseract on a canvas-made image-only PDF, page image PNG at 1600 px, rotate, reorder, original untouched) passed in tool-coverage.

## Hand-check (port 5193, CDP 9353, bundled Chromium, real Codex chat)
- Imported a generated 3-page image-only PDF ("Sam Rivera, 100 Example St"). Find button is enabled for it.
- "find 'Example St' in this PDF": found once on page 1 via OCR. A (but see unverified).
- "show me page 1": answered correctly; I did not confirm it used `pdf.page_image`. B.
- "rotate page 2": draft `Scanned-letter-rotated.pdf` opened on page 2. A.
- "move page 3 to the front": reordered draft opened on page 1. A.
- Toolbar rotate button: created a new rotated draft and opened it. A. Move earlier/later buttons not clicked. Tooltips present.
- Wart (B): repeated edits chain draft names (`...-rotated-reordered-rotated.pdf`), and no approval card appeared (local-reversible runs without one).

## Unverified
- Move earlier/later toolbar buttons, Spanish strings in the UI, `pdf.page_image` through chat.

## Jini gaps
None found.
