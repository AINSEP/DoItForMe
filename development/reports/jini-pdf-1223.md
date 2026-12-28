# PDF engine, forms and signing move to `@jini-ai/office`

Branch `feat/jini-pdf-1223`, on the published `@jini-ai/*` 0.7.60 that `main` pins. No unpublished build is used.

## What changed
- `packages/pdf` is deleted. Engine imports use `@jini-ai/office/pdf`, `./pdf/pdfjs-node`, `./pdf/pdfjs-browser`, `./pdf/pdf-lib`, `./pdf/worker`, `./pdf/fonts/*`.
- Our signing service, signing store, PDF catalog, library, page reader and assistant commands are deleted. `./pdf/signing`, `./pdf/signing-sqlite` and `./pdf/tools` replace them.
- The app keeps: the access check (`tools/pdf/access.ts`), `tools/pdf/host.ts` (access, error types and wording, approval card wording, export risk, chat-run requirement, page counting), `adapters/pdf-signing.ts` (the database store and the 900×300 signature image limit).
- Screens are unchanged apart from import lines.

## Carried over from `main`
- The PDF list's freeze fix. The list counts pages with Jini's structure-only reader (`createPdfLibEdits().inspectStructure`), so it does not load the text engine, and gives other work a turn between files.
- Approval card title, summary and verb for `pdf.apply_saved_signature`, `pdf.fill_and_sign` and `pdf.finish_signing`.
- `pdf.export` keeps its `external` risk level and revision binding, with Jini's human step. Jini lets the host set it.
- OCR reads at most 8 pages per call (a `createPdfPageReader` limit).
- The Library picture keeps its 1600 px longest side.

## Saved data
Same three tables and same schema, no data move. `apps/desktop/src/main/pdf-signing-saved-data.test.ts` loads rows written by the app's own signing store, which is identical on current `main`, opens them twice through the new wiring, finds every row unchanged and finishes the unfinished signing.

## Published-package differences, re-checked on 0.7.60
| Difference | Now |
|---|---|
| Page-count size limit | In Jini (`maxPageCountBytes`) |
| Signature image limit | In Jini: the app passes `imageLimits: { width: 900, height: 300 }`. Jini words the refusal with the sizes |
| Per-document field total | In Jini: 200 per document across requests. The app's own count is removed |
| The owner's own signing date | In Jini: `pdf.fill_and_sign` dates it and `pdf.ask_field_value` refuses to ask for it |
| Chat run for `pdf.inspect`, `fill`, `merge`, `split`, `extract` | Jini now refuses an assistant call with no chat. The app's check stays because Jini does not check the principal |
| `pdf.find_text` output | Jini 0.7.60 cuts it at 32,000 characters by default. `main` never cut it, so the app passes `maxFindTextChars: Number.MAX_SAFE_INTEGER`. Blank lines are still listed at most 200 per call: no option covers them |
| Signature prompt lifetime | Jini has `signaturePromptTimeoutMs`, but it starts before the chat choice. `main` waits on the choice and gives two minutes in the viewer, so the app keeps its own timer |

JINI GAP: an option to list every blank line and checkbox in one `pdf.find_text` call.
JINI GAP: start `signaturePromptTimeoutMs` when the owner chooses to open the viewer; check the principal in `registerPdfAgentCommands`.

## Other behavior
- Jini's descriptions for the field, fill, find and detect commands describe its rules. Ids, inputs, approval, risk, undo and the `Keywords:`/`Examples:` endings are the same as before.
- Main capped PDF reads, imports and signed-copy saves at 64 MiB. Jini 0.7.57’s `createPdfLibrary` checks stored size before reading and checks each input’s byte length before either write. The duplicate wrapper is removed. The file picker and legacy migration still use the same cap via Jini’s exported `defaultPdfBytes`.
- Signing now also refuses if the source PDF's hash changed while the copy was being written.

## Tests removed
- `packages/pdf/fixtures/pdf.test.mjs` with its fixtures and generator moved to `features/documents/fixtures/pdf/`; it still runs here, against Jini's published engine.
- `features/documents/src/testing/pdf-catalog.test.ts`; its case is now in `tools/pdf/host.test.ts`.
- The unused signing-store contract helpers in `features/documents/src/testing/persistence.ts`.

Workflow results for the combined branch are in `development/reports/jini-office-batch-1227.md`.
