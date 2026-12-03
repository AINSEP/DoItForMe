# PDF follow-ups · 2026-12-02

The PDFs page now opens a full-page viewer, including from the Library item dialog. The viewer has one navigation, zoom and Find toolbar and a Fields / Signers / Sign panel. The six field types can be clicked onto the page or dragged from the palette. Keyboard users can place a field in the center and adjust its position and size in the field dialog. The document stays above the panel on narrow screens. Buttons use the existing design tokens and English and Spanish labels.

## Commands

- `pdf.find_text` returns one-based page numbers with normalized bounds for text, underscore blanks and horizontal rules.
- `pdf.signing_state` reads the revision, field IDs, bounds, completion and signer assignments. `pdf.set_signer` sets the active signer. `pdf.add_fields` places empty fields in one revision. `pdf.update_field` moves, resizes, changes the type or required status, and assigns a signer. `pdf.remove_field` removes an empty field.
- `pdf.view_state` and `pdf.set_view` read and change the viewer. `pdf.start_signing` opens `/pdfs/:id/sign`. `pdf.finish_signing` requests approval before saving the signed copy and certificate. The user applies every signing mark.

## Verification

- `npm ci`, `npm run build --workspace @difm/sortable-nav`, and `npm run gates` passed. Parity classified 349 routes and IPC actions with zero errors.
- An in-process smoke check used the production registry, signing service and PDF renderer. It verified text, blank and rule bounds, private file access, revision conflicts, updates and removal, signer assignment, signing navigation, rejection before required fields are filled, decline and approval, and a four-page signed copy with a certificate.
- Copied `tovu-pitch-deck.pdf` to `.difm-test/` and verified the copy byte-for-byte. The 13-page deck has no searchable text layer. Rasterization succeeded on pages 1 and 5, Find returned no native text, and the signing draft accepted a field at the bottom-right of page 5. The deck and its rendered images stay in ignored test data.
- The [before screenshot](pdfs-page-2026-12-02/04-g9-fields-filled.png) shows the original signing interface. Port 5223 is held by the first development host (PID 60449). The sandbox denied stopping it, and Chromium encountered stale Vite dependencies. The updated browser click-through and after screenshot are pending.
- The GitHub connector confirmed that remote `main` matches the already-merged local `origin/main`. The linked worktree’s external Git metadata blocked fetch, merge and staging. The local mirror has a commit on `claude/pdfs-page`; `.difm-test/pdfs-follow-ups.patch` carries the same changes.
- Added three [eval scenarios](../evals/scenarios/pdfs.json) for signature placement on page 3, initials at the bottom of every page, and a date beside a signature. Live-engine runs are for the coordinator.

## PDF jobs

Effort is the estimated size of further product work for each job. Capabilities are based on the app's built-in workflows.

| Job | Status | Effort | Current workflow |
|---|---|---|---|
| Sign | Supported | S | Place fields, apply signing marks, and save a copy with a certificate. |
| Fill forms | Supported | S | Fill AcroForm fields in the viewer or with `pdf.fill`. XFA-only forms lack a compatible editor. |
| Summarize / Q&A | Supported | S | Chat can use `pdf.extract` for searchable PDFs or `file.ocr` for scans. |
| Extract tables to Sheets | Supported | M | Library’s Scan & extract workflow uses OCR, table extraction, and a review step before saving to Sheets. |
| Merge / split | Supported | S | `pdf.merge` and `pdf.split` create Library drafts. |
| Rotate / reorder pages | Partly | S | `PdfApi.rotate` and `PdfApi.reorder` are available in the package. |
| Compress | No | M | No built-in PDF optimization job. |
| OCR scans | Supported | S | Library’s Scan & extract and `file.ocr` recognize pages in batches. |
| Redact | No | L | No verified workflow removes underlying sensitive content. |
| Highlight / annotate | No | M | Find highlights are temporary. |
| Convert to Doc | Partly | M | Chat can reconstruct a text document from extraction. Layout-preserving conversion is absent. |
| Translate | Partly | M | Chat can translate extracted text. Page layout is lost. |
| Compare versions | Partly | M | Chat can compare extracted text from two PDFs. Page and visual diffs are absent. |
