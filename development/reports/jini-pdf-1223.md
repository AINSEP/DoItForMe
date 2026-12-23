# PDF engine, forms and signing move to `@jini-ai/office`

Branch `feat/jini-pdf-1223`, from `feat/jini-0749-1223` (merged again before finishing).

**Do not merge until a `@jini-ai/office` version with the fixes on Jini's `fix/office-protections` branch (commit `3c8d57c863`) is on npm.** The checks below ran with that commit built, packed and copied over the installed 0.7.49. Nothing about that overlay is committed. With plain 0.7.49 from npm the results will differ.

## What changed
- `packages/pdf` is deleted. Engine imports use `@jini-ai/office/pdf`, `./pdf/pdfjs-node`, `./pdf/pdfjs-browser`, `./pdf/worker`, `./pdf/fonts/*`.
- Our signing service, signing store, PDF catalog, library, page reader and assistant commands are deleted. `./pdf/signing`, `./pdf/signing-sqlite` and `./pdf/tools` replace them.
- The app keeps: the access check (`tools/pdf/access.ts`), `tools/pdf/host.ts` (access, error types, chat-run requirement, screen-only commands, count limit, output cut), `adapters/pdf-signing.ts` (signature image size), `core/host-pdf.ts` (file size limit).
- Screens are unchanged apart from import lines. Jini exports none of their helpers.
- Route parity and transport checks read the PDF command ids and the signing-edit schema from Jini.
- Against the base branch: 5,481 lines deleted, 746 added, 135 files (before this report).

## Saved data
Same three tables and same schema, no data move. `apps/desktop/src/main/pdf-signing-saved-data.test.ts` was written and passed against our old code first. It loads rows that code wrote, opens them twice through the new wiring, finds every row unchanged and finishes the unfinished signing.

## Results
| Check | Result |
|---|---|
| `pnpm run gates` | exit 0 |
| `pnpm run guards` | exit 0 |
| `pnpm run guards:fixtures` | exit 0 |
| `pnpm run features:check` | exit 0 |
| `pnpm test` | **exit 1**: 4 failures of 1,338 (13 + 680 + 645) |
| Tool coverage | exit 0: 177 tests; 527 of 527 executable commands covered |
| `pnpm test` on the untouched base branch | exit 0 |
| Jini `tests/pdf-*.test.ts` | **1 failure** of 27 |
| Jini `fixtures/pdf/pdf.test.mjs` | 138 of 138 |

### The 4 failures
All in `features/documents/src/tools/pdf/signing-autofill.test.ts`, left unchanged:
- fill_fields normalizes values without a card and undoes the whole draft revision
- fill_fields rejects invalid dates before showing approval or changing any fields
- a supplied invalid date on a flat PDF returns INPUT instead of defaulting to today
- a text run with an underscore guide leaves the adjacent printed words alone

Each gets `[INPUT] Only the owner's own Date signed boxes can be dated here. Leave another signer's date box for them.`

Why: the test dates a box whose signer has no saved signature → Jini's `planValues` refuses every `date` field that is not the owner's (`src/pdf/signing/signing-fields.ts:223`) → "owner" means the signer matches the saved signature, or nobody is named (`:145`) → so a birth date or start date is refused too. Root: Jini applies the signing-date rule to every date field. Layer: Jini.

### Jini's own failing test, word for word
```
FAIL  tests/pdf-signing.test.ts > the finish card lists each filled field with its page and value
AssertionError: expected Error: [HUMAN_REQUIRED] A signer response… { …(2) } to match object { code: 'APPROVAL_DECLINED' }
(1 matching property omitted from actual)
```
Likely cause, not confirmed: the test's draft has no signature mark, so an assistant finish is refused before the card (`tests/pdf-signing.test.ts:102`). Our equivalent test passes.

## Gaps in Jini (paths in `packages/office`, at `3c8d57c863`)
1. Date rule above: `src/pdf/signing/signing-fields.ts:145`, `:223`.
2. Only "Date", "Date signed", "Signing date" and "Today's date" count as signing dates. "Date of signing" and "Date of signature" are no longer dated (`signing-fields.ts:178`).
3. No hook to skip page counting by file size (`src/pdf/core/pdf-catalog.ts:13-20`). The host withholds the bytes while a list is being built.
4. No signature image size limit (`signing-fields.ts:24`).
5. The 200-fields-per-document total is gone; the limit is now per request only. **Not restored here**: it was not among the limits to keep.
6. `pdf.inspect`, `fill`, `merge`, `split`, `extract` no longer require a chat run (`src/pdf/tools/tools.ts:53`). Restored in the host.
7. `pdf.export` and `pdf.signingEdit` are registered as `local-reversible`, and `signingEdit` has no human step (`src/pdf/tools/viewer-tools.ts:101`, `:111`). Restored in the host.
8. `pdf.find_text` still says "up to 8 new OCR pages per call" and does not cut OCR text (`src/pdf/tools/view-commands.ts`). The host fixes the description and cuts at 32,000 characters.
9. Not exported: the PDF MIME and source constants, the page reader type, `StaleInverseError`.

## Other behavior differences
- Jini's descriptions for the field, fill, find and detect commands changed to describe its rules. Ids, inputs, risk, approval, undo and the `Keywords:`/`Examples:` endings are the same as before.
- `pdf.ask_field_value` can now ask for a signing date; ours refused to.
- Signing now also refuses if the source PDF's hash changed while the copy was being written.

## Screens
The same journey ran on the base branch and this one at 960 and 760 px, light and dark, in the web build: open, page, fill a form, place a signature, sign, open the signed copy, rotate, merge, flatten, list. No page errors. Screenshots match except small anti-aliasing at 760 dark, and the sideways scroll of the sheet's tab strip after signing, which lands in either position on both branches across repeats. Merge and flatten have no screen button, so they ran as assistant commands.

## Tests removed
- `packages/pdf/fixtures/pdf.test.mjs` with its fixtures and generators. Jini has the same test with four more cases (`fixtures/pdf/pdf.test.mjs`).
- The unused signing-store contract helpers in `features/documents/src/testing/persistence.ts`; no test called them.

## Not run
AI evals, Electron or packaged builds, macOS and Windows.
