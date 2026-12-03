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

## Session 3 (verification)

Opus 5.5 in `DoItForMe-pdfs` on `claude/pdfs-page`, dev port 5223, data in `.difm-test/data`, bundled Chromium only.

**Ran.** `git merge origin/main` (clean), `npm install`, `npm run build --workspace @difm/sortable-nav`, `npm run gates` (exit 0 before and after the fixes; parity 350 routes, 0 errors).

**Browser hand-check.** I imported the 3-page sample lease, two more copies of it and a copy of the pitch deck from `.difm-test/`. The original on the Desktop wasn't touched. I opened PDFs from the PDFs list and from Library › item › Open in PDFs. I clicked every toolbar button (page arrows, zoom out/in, fit, Find with highlights, match arrows, Esc). I clicked every tab and placed all six palette fields: by click on pages 1 and 3, and by drag on pages 1, 2 and 3. I moved and resized fields by their handles and edited one in the field dialog. I also removed a field and ran Detect, plus Add selected and Dismiss in the review. I set the signer on the Signers tab. Then I went through Start signing, adopting a typed signature, applying all six kinds, Finish, Save signed copy, approving the download, Open the signed copy (4 pages with the certificate) and the narrow layout. The scanned deck opens on page 5, and Find is disabled.

**Fixed.**
- `evals/lib/drive.mjs` could not call the nested `pdf.signing.update` bridge, so every PDF eval failed before sending a prompt.
- Placed fields are now centred on the pointer. Before, the field's top-left corner landed on the pointer.
- Clutter:
  - The palette hint now shows only before the first field.
  - The duplicate "Review the proposed fields…" notice is gone.
  - Detect suggestions read "Signature · Page 3" instead of the source jargon.
  - On the Sign tab, the badge and the adopt/forget icons share one row. Guided mode has one "Next signing field" button and an exit icon, without a hint line.
  - The signed state hides the tabs and shows "Open the signed copy" plus a download icon.
  - The "No searchable text layer" notice is gone. The disabled Find button already says it.
- The dialogs (field, apply, adopt) now have a primary button and a secondary Cancel. Remove is a red icon on the left.
- Date fields used the UTC date: at 10 pm in California the signed copy said tomorrow's date. They now use the computer's local date. The `at` timestamp stays UTC.

**Chat (real prompts).** `npm run evals -- --page pdfs` ran the 3 cases on both engines with 6/6 passing (`development/evals/2026-12-02-pdfs.md`). I added `pdf-prepare-and-open-for-signing-main` and `-dock`, which send the four owner prompts and check that nothing was signed. In the one finished run (main chat, Claude), every outcome check passed, including the sign-route URL, no applied values and the extra field removed. Two checks of mine had bugs (`d.id` and approvals `min`); they are fixed in the scenario but not re-run. By hand on the dev app, Claude in the main chat did all four steps correctly with 0 approvals. In the side panel, Claude placed the signature and date and opened signing. For "remove the extra field" it asked which field before removing. No run applied a mark or finished signing.

**Screenshots.** `pdfs-page-2026-12-02/20-…41-*.png` (library dialog, fields, palette, edit dialog, detect review, guided, adopt, apply, finish, signed, download approval, signed copy page 3, narrow, deck, chat end states).

**Left / notes.**
- Re-run `npm run evals -- --case pdf-prepare-and-open-for-signing-main,pdf-prepare-and-open-for-signing-dock` (Codex not run yet for these).
- Consider a `pdf.remove_field` description hint: removing an empty field is reversible, so when exactly one field fits "the extra field", remove it and name it.
- Every user download (PDF and Library export) raises an "Approve command" card with raw JSON, because `packages/commands` asks for approval on every `external` command, user clicks included. That's an app-wide policy question, so I didn't change it.
- View state (page, Find open) and the last `navigate` are server-side, so a fresh browser window jumps to the last sign route. That's pre-existing.
- The first import in a fresh session once showed "Imported 2 PDFs" with an empty list until reload. It didn't happen again.
