# PDF engine, forms and signing move to `@jini-ai/office`

Branch `feat/jini-pdf-1223`. `origin/main` was merged at the start and again before finishing.

**Do not merge until a Jini version containing commit `bdbbefe5b0ea103c00bd6bb9c82026cbd19b21a0` (Jini branch `feat/office-viewer-and-sheet-deletes`) is on npm.** The checks below ran with `@jini-ai/office`, `@jini-ai/file-processor` and `@jini-ai/agent-plugins` built from that commit, packed and copied over the installed 0.7.49. Nothing about that overlay is committed. With plain 0.7.49 from npm the results will differ.

## What changed
- `packages/pdf` is deleted. Engine imports use `@jini-ai/office/pdf`, `./pdf/pdfjs-node`, `./pdf/pdfjs-browser`, `./pdf/worker`, `./pdf/fonts/*`.
- Our signing service, signing store, PDF catalog, library, page reader and assistant commands are deleted. `./pdf/signing`, `./pdf/signing-sqlite` and `./pdf/tools` replace them.
- The app keeps: the access check (`tools/pdf/access.ts`), `tools/pdf/host.ts` (access, error types, chat-run requirement, count limit, output cut), `adapters/pdf-signing.ts` (900×300 signature image limit), `core/host-pdf.ts` (file size limit).
- Screens are unchanged apart from import lines.
- Route parity and transport checks read the PDF command ids and the signing-edit schema from Jini.
- Against `origin/main`, without this report: 134 files, 723 lines added, 5,479 deleted.

## Moving to the newer build
- Dropped our risk and human-step override for `pdf.signingEdit`: Jini registers bulk risk with the human-signature step.
- `pdf.export` now stays as Jini registers it: local-reversible with a human step, so still screen only. It was `external` with a revision binding. The one assertion on that risk in `host.test.ts` changed to match, and one was added for the human step.
- Dropped our edit of the `pdf.find_text` description; Jini's no longer states an OCR page limit.
- `pdfDraftSource`, `pdfSignedSource`, `pdfMime` and `StaleInverseError` come from `./pdf/signing`, `PdfPageReader` from `./pdf/tools`. Our copies of the constants are deleted. `@difm/commands` keeps its own `StaleInverseError`, which the whole app uses; the host turns Jini's into it.
- `signing-autofill.test.ts`: 40 of 40 on the first run, assertions unchanged (one import line moved).
- New tests in `host.test.ts`: another signer's birth date and start date accept a given value; their signing-date box and their unlabelled date box are refused; applying the saved signature dates only the owner's signing-date box.
- The build's new commands and screens (single-PDF viewer, Jini's `sheet.delete_rows` and `sheet.delete_columns`) are not wired. No catalog or parity check asked for them; the sheet commands of those names in the catalog are the app's own, already on main.

## Saved data
Same three tables and same schema, no data move. `apps/desktop/src/main/pdf-signing-saved-data.test.ts` was written and passed against our old code first. It loads rows that code wrote, opens them twice through the new wiring, finds every row unchanged and finishes the unfinished signing.

## Results
On the merged tree, with the overlay in place.

| Check | Result |
|---|---|
| `pnpm run gates` | exit 0 |
| `pnpm run guards` | exit 0 |
| `pnpm run guards:fixtures` | exit 0 |
| `pnpm run features:check` | exit 0 |
| `pnpm test` | exit 0: 1,378 of 1,378 (13 + 691 + 674), none skipped |
| `pnpm run tool-coverage` | exit 0: 177 tests; 527 of 527 executable commands covered |
| Jini `packages/office/tests/pdf-*.test.ts` | 30 of 30 (4 files), no failures |

## What Jini still lacks (paths in `packages/office`, at `bdbbefe5b0`)
1. No size limit on page counting (`src/pdf/core/pdf-catalog.ts:20`). The host withholds the bytes while a list is being built.
2. Signature images are limited to 4096 pixels a side (`src/pdf/signing/signing-fields.ts:24`). The host keeps 900×300.
3. The old total of 200 fields per document is gone; 200 is now the limit per request (`src/pdf/workspace.ts:80`, `src/pdf/tools/signing-schemas.ts`). **Not restored here**: it was not among the limits to keep.
4. `pdf.inspect`, `fill`, `merge`, `split`, `extract` do not require a chat run (`src/pdf/tools/tools.ts:53`). Required in the host.
5. `pdf.find_text` does not cut its text. The host cuts what the assistant gets at 32,000 characters. Main never cut the text of `pdf.find_text`; that cut is new on this branch.

## Other behavior differences
- Jini's descriptions for the field, fill, find and detect commands describe its rules. Ids, inputs, approval, undo and the `Keywords:`/`Examples:` endings are the same as before. Risk differs only for `pdf.export`, above.
- `pdf.ask_field_value` can now ask for a signing date; ours refused to.
- Signing now also refuses if the source PDF's hash changed while the copy was being written.

## Screens
Compared on the previous build, not repeated on this one. The same journey ran on the base branch and this one at 960 and 760 px, light and dark, in the web build: open, page, fill a form, place a signature, sign, open the signed copy, rotate, merge, flatten, list. No page errors. Screenshots matched except small anti-aliasing at 760 dark, and the sideways scroll of the sheet's tab strip after signing, which landed in either position on both branches across repeats. Merge and flatten have no screen button, so they ran as assistant commands.

## Tests removed
- `packages/pdf/fixtures/pdf.test.mjs` with its fixtures and generators. Jini has the same test with more cases (`fixtures/pdf/pdf.test.mjs`); that file was not rerun on this build.
- The unused signing-store contract helpers in `features/documents/src/testing/persistence.ts`; no test called them.

## Not run
AI evals, sign-ins, Electron or packaged builds, macOS and Windows, the screen comparison on this build, Jini's `fixtures/pdf/pdf.test.mjs` on this build.
