# PDF engine, forms and signing move to `@jini-ai/office`

Branch `feat/jini-pdf-1223`, on the published `@jini-ai/*` 0.7.57 that `main` pins. No unpublished build is used.

## What changed
- `packages/pdf` is deleted. Engine imports use `@jini-ai/office/pdf`, `./pdf/pdfjs-node`, `./pdf/pdfjs-browser`, `./pdf/pdf-lib`, `./pdf/worker`, `./pdf/fonts/*`.
- Our signing service, signing store, PDF catalog, library, page reader and assistant commands are deleted. `./pdf/signing`, `./pdf/signing-sqlite` and `./pdf/tools` replace them.
- The app keeps: the access check (`tools/pdf/access.ts`), `tools/pdf/host.ts` (access, error types and wording, approval card wording, export risk, chat-run requirement, page counting), `adapters/pdf-signing.ts` (900×300 signature image limit and 200 signing fields per document).
- Screens are unchanged apart from import lines.

## Carried over from `main`
- The PDF list's freeze fix. The list counts pages with Jini's structure-only reader (`createPdfLibEdits().inspectStructure`), so it does not load the text engine, and gives other work a turn between files.
- Approval card title, summary and verb for `pdf.apply_saved_signature`, `pdf.fill_and_sign` and `pdf.finish_signing`.
- `pdf.export` keeps its `external` risk level and revision binding, with Jini's human step. Jini lets the host set it.
- OCR reads at most 8 pages per call (a `createPdfPageReader` limit).
- The Library picture keeps its 1600 px longest side.

## Saved data
Same three tables and same schema, no data move. `apps/desktop/src/main/pdf-signing-saved-data.test.ts` loads rows written by the app's own signing store, which is identical on current `main`, opens them twice through the new wiring, finds every row unchanged and finishes the unfinished signing.

## Published-package differences
| Gap | With Jini alone | On this branch |
|---|---|---|
| Page-count size limit | Nothing: 0.7.57 has `maxPageCountBytes` | Closed. PDFs over 16 MB list without a page count |
| Signature image limit | An image up to 4096 pixels a side would be accepted | Nothing: the app's 900×300 check, already on the branch, stays |
| Per-document field total | 0.7.57 caps individual tool inputs. Its signing service accepts larger accumulated drafts | The app adapter restores main’s total for viewer edits, assistant adds, and batch placement during fill and sign. Jini still owns signing, revision checks and undo |
| Own signing date prompt | 0.7.57 has no public equivalent of main’s `isOwnSigningDate` and `pdf.ask_field_value` can prompt for that date | Current behavior is covered by a characterization test. JINI GAP: have `pdf.ask_field_value` refuse the owner’s own signing date and direct the assistant to use the signing day or pass the date requested by the user |
| Chat run for `pdf.inspect`, `fill`, `merge`, `split`, `extract` | An assistant call outside a chat run would be accepted (PDF access is still checked) | Nothing: the app's check, already on the branch, stays |
| Cutting `pdf.find_text` output | A very long result reaches the assistant whole | Same as `main`, which never cut it. The cut this branch had added is removed |

## Other behavior
- Jini's descriptions for the field, fill, find and detect commands describe its rules. Ids, inputs, approval, risk, undo and the `Keywords:`/`Examples:` endings are the same as before.
- Main capped PDF reads, imports and signed-copy saves at 64 MiB. Jini 0.7.57’s `createPdfLibrary` checks stored size before reading and checks each input’s byte length before either write. The duplicate wrapper is removed. The file picker and legacy migration still use the same cap via Jini’s exported `defaultPdfBytes`.
- Signing now also refuses if the source PDF's hash changed while the copy was being written.

## Tests removed
- `packages/pdf/fixtures/pdf.test.mjs` with its fixtures and generators; Jini carries the same test.
- `features/documents/src/testing/pdf-catalog.test.ts`; its case is now in `tools/pdf/host.test.ts`.
- The unused signing-store contract helpers in `features/documents/src/testing/persistence.ts`.

## Review-fix verification

The branch already contained main at `c81fd35d` when the review started. Main advanced to `35f59a63` during validation. The merge left the PDF and workflow code unchanged, and verification below uses the merged tree.

| Pull-request CI step | Local result |
|---|---|
| Checkout and Node setup | Pass with the local checkout and Node 24.22.3 |
| Install headless system dependencies | Fail. Privileged apt access was unavailable |
| Enable pinned pnpm and locate the store | Global Corepack shim setup failed for lack of write access. Workspace-local pnpm 10.33.2 supplied the pinned version and store path |
| Install locked dependencies | Pass with `pnpm install --frozen-lockfile` |
| GitHub Actions dependency cache | GitHub-hosted step, skipped locally |
| Workflow failure-policy check | Pass |
| React hook findings check | Pass |
| Gates | Pass. An initial gate caught a core-to-driver import. The desktop callers now import Jini’s size constant directly |
| Guard fixtures | Pass |
| Pinned Playwright Chromium install in both jobs | Fail. The Playwright CDN returned HTTP 403 for revision 1255 |
| Tool coverage | The workflow command failed because `xvfb-run` was unavailable. The headless run with system Chromium 156 passed, covering all 562 executable commands |
| Upload tool coverage diagnostics | Diagnostics generated locally. Upload is a GitHub-hosted step |
| Install FFmpeg | Fail. `sudo` was unavailable. The test host already had FFmpeg 7.1.5 |
| Full test suite | Pass with system Chromium 156, 1,858 of 1,858, none skipped |

`pnpm run check:quick` and all 13 focused PDF host and saved-data tests passed. The other workflows run on pushes to main or manual dispatch.

## Results before the review fixes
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

## Follow-up review on PR #321

The branch already contained current main at `35f59a63`. The app now gives Jini's signature prompt the same two-minute lifetime after the owner chooses to open the viewer. The regression test checks that expiry clears the prompt and a stale response cannot save an appearance. The Git ignore rule for real PDF fixtures is restored, and guard fixtures check both ignore behavior and the index.

A command-level reproduction confirmed that `pdf.fill_and_sign` leaves an existing required Date signed field empty on a single-named-signer draft with no saved appearance. Supplying that field's date explicitly lets the same draft finalize. Jini 0.7.57 exposes neither a batch-planner option for main's automatic eligibility policy nor a helper that returns the eligible fields for the host to supply as values. The gap is recorded on the PR. The existing test for asking the owner for an empty signing date passed.

| Step | Result |
|---|---|
| Checkout, Node 24, pinned pnpm 10.33.2, frozen install | Pass locally using a workspace-local pnpm. GitHub cache and artifact actions require the GitHub runner. |
| Install headless system packages | Failed because privileged apt access was unavailable. |
| Gates and guard fixtures | Both passed. |
| Install pinned Playwright Chromium for coverage and tests | Failed with HTTP 403 for revision 1255. |
| Run tool coverage | The workflow command failed because `xvfb-run` was absent. The headless rerun with system Chromium 156 passed for all 562 executable tools and produced local diagnostics. |
| Install FFmpeg | Failed because `sudo` was absent. FFmpeg 7.1.5 was already installed. |
| Run the full test suite | The initial run had 14 browser-launch failures. The rerun with system Chromium and FFmpeg passed all 1,859 tests. |
| Focused PDF host and signing suites | All 53 passed. |
| Quick pre-push check | Passed. |
