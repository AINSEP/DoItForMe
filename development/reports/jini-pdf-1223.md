# PDF engine, forms and signing move to `@jini-ai/office`

Branch `feat/jini-pdf-1223`, on the published `@jini-ai/*` 0.7.57 that `main` pins. No unpublished build is used.

## What changed
- `packages/pdf` is deleted. Engine imports use `@jini-ai/office/pdf`, `./pdf/pdfjs-node`, `./pdf/pdfjs-browser`, `./pdf/pdf-lib`, `./pdf/worker`, `./pdf/fonts/*`.
- Our signing service, signing store, PDF catalog, library, page reader and assistant commands are deleted. `./pdf/signing`, `./pdf/signing-sqlite` and `./pdf/tools` replace them.
- The app keeps: the access check (`tools/pdf/access.ts`), `tools/pdf/host.ts` (access, error types and wording, approval card wording, export risk, chat-run requirement, page counting), `adapters/pdf-signing.ts` (900×300 signature image limit), `core/host-pdf.ts` (file size limit).
- Screens are unchanged apart from import lines.

## Carried over from `main`
- The PDF list's freeze fix. The list counts pages with Jini's structure-only reader (`createPdfLibEdits().inspectStructure`), so it does not load the text engine, and gives other work a turn between files.
- Approval card title, summary and verb for `pdf.apply_saved_signature`, `pdf.fill_and_sign` and `pdf.finish_signing`.
- `pdf.export` keeps its `external` risk level and revision binding, with Jini's human step. Jini lets the host set it.
- OCR reads at most 8 pages per call (a `createPdfPageReader` limit).
- The Library picture keeps its 1600 px longest side.

## Saved data
Same three tables and same schema, no data move. `apps/desktop/src/main/pdf-signing-saved-data.test.ts` loads rows written by the app's own signing store, which is identical on current `main`, opens them twice through the new wiring, finds every row unchanged and finishes the unfinished signing.

## What the published Jini lacks, and what is noticed
| Gap | With Jini alone | On this branch |
|---|---|---|
| Page-count size limit | Nothing: 0.7.57 has `maxPageCountBytes` | Closed. PDFs over 16 MB list without a page count |
| Signature image limit | An image up to 4096 pixels a side would be accepted | Nothing: the app's 900×300 check, already on the branch, stays |
| Per-document field total | A document can pass 200 signing fields over several requests | **Noticed.** `main` refuses the 201st field; here only one request is limited to 200. No app copy |
| Chat run for `pdf.inspect`, `fill`, `merge`, `split`, `extract` | An assistant call outside a chat run would be accepted (PDF access is still checked) | Nothing: the app's check, already on the branch, stays |
| Cutting `pdf.find_text` output | A very long result reaches the assistant whole | Same as `main`, which never cut it. The cut this branch had added is removed |

## Other behavior differences
- Jini's descriptions for the field, fill, find and detect commands describe its rules. Ids, inputs, approval, risk, undo and the `Keywords:`/`Examples:` endings are the same as before.
- `pdf.ask_field_value` can now ask for a signing date; ours refused to.
- Signing now also refuses if the source PDF's hash changed while the copy was being written.

## Tests removed
- `packages/pdf/fixtures/pdf.test.mjs` with its fixtures and generators; Jini carries the same test.
- `features/documents/src/testing/pdf-catalog.test.ts`; its case is now in `tools/pdf/host.test.ts`.
- The unused signing-store contract helpers in `features/documents/src/testing/persistence.ts`.

## Results
Run locally with Node 24 on the tree merged with `main` at c81fd35d (a draft gets no GitHub CI).

| CI step | Result |
|---|---|
| `pnpm run gates` | exit 0 |
| `pnpm run guards:fixtures` | exit 0 |
| `pnpm test` | exit 0: 1,819 of 1,819 (17 + 835 + 967), none skipped |
| `pnpm run tool-coverage` | exit 0: 562 of 562 executable commands covered |
| Package smoke: unpacked build, packaged dependency check, boot | exit 0 |
| `pnpm run coverage` (manual workflow) | exit 0 |

Also `pnpm run features:check` and `pnpm run check:quick`: exit 0.

Differences from CI: the pinned Playwright Chromium (revision 1255) could not be downloaded here, so browser tests ran on the preinstalled revision 1243. The workflows' system package install and artifact upload steps were not run. `savant-task.yml` is a paid agent dispatcher, not a check, and was not run.

## Not run
AI evals, sign-ins, macOS and Windows, and a by-hand look at the PDF screens on this build.
