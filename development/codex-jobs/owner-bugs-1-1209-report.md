# Owner bug batch 1 — 2026-12-09

Scope: `codex/owner-bugs-1` from `54d4b1f6`. The private trace and local incident index were read in place. This report references trace line numbers and command names, not trace payloads, user data, document contents, or identifiers. The agreement test PDF was made from scratch.

## Five Whys, root, and changes

### 1. PDF signing failures were reported as incidents

1. The assistant repeated an unchanged `pdf.fill_and_sign` call because it received a retry instruction (trace 377–392).
2. Those attempts were indexed as incidents, which discarded the original date error.
3. The signing date helper expected ISO input when no field format was set.
4. Both the date helper and the surrounding draft/revision checks used ordinary errors, indistinguishable from internal faults at the dispatch boundary.
5. The dispatcher depended on callers classifying refusals, but PDF validation had no enforced use of a typed refusal.

**Root + Layer — App:** caller-fixable failures were classified as incidents. PDF signing, page, preview, access and apply paths now use typed reasons. Audited other direct command handlers for the same error pattern. Internal faults still receive an incident reference. Added a no-allowance AST guard on PDF command and signing validation paths. Tests cover validation before approval, bad date and corrected retry, revision conflicts, and redaction of real incidents.

### 2. `pdf.inspect`, `pdf.split`, and `pdf.signing_state` had opaque paths

1. Real calls failed with incidents while working with copies (trace 299–306, 325–344 and 427–456).
2. The identifiers in those calls had the right UUID shape. A prior inspection or split of an accessible source worked (trace 299–302 and 407–414).
3. A generic Files duplicate was catalogued as an import, without the source's turn grant. A completed signing copy could also be visible in Files but have no originating chat link.
4. PDF byte access rejects an unavailable or ungranted item, and signing mutation deliberately rejects a finalized copy. The rejection used a plain error or a refusal whose real message was replaced.
5. Identity, access and editable-draft state were different contracts, but copy-producing commands did not preserve scoped provenance and PDF commands did not distinguish these cases in their replies.

**Root + Layer — App:** copies lost scoped provenance, and read tools hid expected access/state outcomes. A readable source duplicate now grants its derivative to that run only, signing outputs link to the creating chat, and signing state identifies a signed copy as finalized. Existing access checks still apply. The persistent incident index has no underlying exception text, so the trace does not prove which exact lookup failed in every call. Tests reproduce accessible and denied inspect/split, invalid split ranges, and signed-copy state.

### 3. Six generic input replies lacked a reason

1. The assistant saw the same generic reply for unrelated calls (trace 149–152, 279–282, 329–340 and 397–404).
2. It could not tell invalid arguments from a valid ID whose source was not available in the conversation.
3. The command parser reduced Zod issues to the same INPUT code, and the app reporter replaced the messages on existing typed errors with the catalog sentence.
4. The command surface can carry specific reasons, but it only received the already-reduced text.
5. The app did not treat the issue's field path and reason as part of the command contract.

**Root + Layer — App:** argument and semantic failure details were lost before the model-facing bridge. Input failures now publish Zod issue paths and messages or the safe reason on a typed refusal. Output schema failures remain incidents. Tests confirm the exact nested field path, retry with valid input, and incident redaction.

### 4. `web.fetch` appeared to exist and then returned UNKNOWN_TOOL

1. Search returned `web.fetch`, and describe resolved it (trace 139–146).
2. The next call sent that ID through a different delegated surface, which reported UNKNOWN_TOOL (147–148).
3. In the same trace, the workspace invocation recognized the command and returned an input refusal instead (149–152).
4. The app registered the reader in its workspace catalog and also told the model to use a generic delegated tool by name. That instruction did not distinguish the two catalogs on that session.
5. Discovery and execution were not coupled for the old command surface, so successful discovery did not guarantee the delegated runner knew the ID.

**Root + Layer — App integration and Jini surface:** ambiguous client guidance crossed distinct catalogs. Workspace search and read-only invocation now have one tested path and the app guidance directs the model to the schema and execution surface that discovered it. Configured public URL/input refusals remain actionable. The test uses a synthetic public response, without making a network call.

### 5. Date fields rejected clear dates or used the wrong display order

1. An unambiguous requested calendar date was rejected, or the field displayed ISO when no format was selected.
2. The old parser accepted ISO and only one particular slash order, selected by the field.
3. The default was ISO because parsing and formatting shared the same mode.
4. No locale was consulted, and the renderer displayed today's date as fixed text.
5. There was no separate input-normalization step for calendar dates.

**Root + Layer — App PDF package:** the storage/display pattern was used as the input grammar. Parse and validate calendar dates first, then format for the selected field or the system locale. The viewer offers local format and lets a person edit a prefilled date. Tests cover US and UK order, named months, ISO, and impossible dates.

### 6. Agreement text did not sit on the blanks

1. Filled day, month and address text landed too high or off to the right (owner bug log).
2. The assistant had found the blanks, but the tool told it to subtract a field height and send raw coordinates.
3. The output renderer centered text in that guessed box, with insets and size unrelated to the line.
4. Layout results had rectangles but no correlation identifier or retained typography.
5. Detecting a blank and placing a signing field were independent operations without a shared anchor contract.

**Root + Layer — App PDF package and tool contract:** layout information was lost at placement time. `pdf.find_text` returns stable blank IDs. The app resolves the position and surrounding size, measures underscore offsets by glyph advance, and draws text from the line start at a 1.5-point baseline offset, shrinking only when needed to fit. The synthetic agreement test verifies point tolerances, not a screenshot or the private file.

### 7. The extra signing certificate page was unexpected

1. A normal signed download had an unexplained extra page.
2. The rendering loop always appended a human-readable certificate.
3. The page and the audit row used the same certificate metadata.
4. The renderer did not distinguish a document output option from audit persistence.
5. There was no per-finish choice in either the Sign tab or the commands.

**Root + Layer — App:** optional presentation and mandatory internal audit were coupled. The page is off by default, can be enabled in the Sign tab, and is controlled by `includeCertificate` for both finish commands. Default-off and opt-in tests verify page count and retained audit data.

### 8. Flat PDFs could not be filled in a single approval

1. The assistant asked the owner for work it could do, especially dates and unrepresented fields.
2. The fill command only accepted IDs of previously placed fields.
3. Flat PDFs exposed labels and blanks, but placing a field and filling a value were separate mutations.
4. Approval preview was built only from existing draft fields and could not preview newly placed values.
5. The signing batch had no model for a proposed placement and value together.

**Root + Layer — App:** the transaction only supported changes to fields that already existed. `pdf.fill_fields` and `pdf.fill_and_sign` now preview approved blank placements and values together. Fill-only refuses signature/initial placements, dates can default to today, and the combined command can include native AcroForm values as well. Tests verify all the known non-signature values on a generated flat form, with one review and undo. Scans without a readable text or rule location still need OCR or manual placement.

### 9. A field could not be removed directly from the page

1. The owner could not find removal while looking at the selected field.
2. The overlay exposed move and resize, while deletion lived only in the edit dialog for an empty field.
3. The keyboard handlers were geometry-only.
4. `pdf.remove_field` did not record an inverse, and the overlay had no way to request a safe restore.
5. The overlay and dialog did not share an undoable removal operation.

**Root + Layer — App:** field removal was treated as a dialog-specific action. The selected/focused field exposes a named × control, Delete and Backspace call the same command, and the exact field can be restored unless the draft has since changed. DOM tests verify both keys and the button. Registry tests verify undo and stale-state protection.

### 10. Downloads went to the last folder and did not show where they went

1. A download showed up under Documents rather than Downloads.
2. The PDF and Library dialogs supplied bare filenames, so macOS picked the last folder.
3. Native dialogs and renderer downloads completed on separate paths.
4. Neither path published a shared completion containing the final location.
5. No desktop adapter owned the default destination and completion experience across downloads.

**Root + Layer — App desktop host:** downloads had no shared destination or completion behavior. Native PDF, Library and backup dialogs start in Downloads. Chat writes directly to Downloads, chooses a non-colliding name and reveals it. Native renderer downloads report successful completion through the same toast, which includes the path and a typed Open folder action. Tests verify collision safety, reveal, and opening the recorded folder with an injected host.

### 11. Download approval appeared twice

1. The owner saw two approvals for the same request.
2. The trace shows two invocations with the same file key and an opaque failure between them (287–294), not duplicate delivery of one proposal.
3. Each invocation was an external command, so the retry opened another approval before entering the save path.
4. After a registry approval, the old implementation opened a native Save dialog and wrote with exclusive creation. This could fail on a destination collision and the error was redacted. The trace does not retain the OS error, so a collision is a reproduced failure mode, not a confirmed diagnosis of that specific write.
5. Approval identity was per invocation, not per user turn/file intent, and the app required a second destination interaction even when the user requested Downloads.

**Root + Layer — App:** an identical download retry reopened consent. Chat now uses its single registry approval and a direct non-overwriting Downloads write. Concurrent and completed identical calls in one agent turn reuse the result. A new turn retains its own consent boundary. Tested both concurrent and repeated invocations with an existing filename.

### 12. Viewer Back always returned to Folders

1. The arrow took the owner to Folders when the document had been opened from the PDFs list.
2. The viewer was canonicalized into a shared route, and its back action rebuilt a folder route.
3. The folder data described the item's organization, not where the user had entered the viewer.
4. The arrow used the Folders-tab action instead of workspace history.
5. There was no registry distinction between navigating back and explicitly switching to Folders.

**Root + Layer — App:** folder membership was used as a proxy for navigation history. Both viewer arrows use the typed history action and a bounded in-app list fallback. The explicit Folders tab still switches to the folder. The registry regression verifies the history request preserves PDFs as its fallback and the tab action still goes directly to Folders.

## For Tovu

- Jini's legacy generic delegated runner could not dispatch an ID found in the host's separate command catalog. Keep host-scoped discovery and execution paired and make any fallback return an explicit command-surface mismatch. The current app regression covers the shared Jini surface for `web.fetch`.
- Keep Zod issue paths and typed refusal details as part of the standard end-to-end host adapter contract. Jini already supports these primitives. The local failure came from the app wrapping them with generic catalog sentences, not a reason to expose plain exception text.
- No Jini packages, real data, or engine accounts were modified.

## Verification

- `pnpm vitest run <four changed test files>` was attempted. This checkout does not install Vitest and already uses `node:test`. Ran those four files with the existing Node/tsx runner, using temporary source-resolution and JSX hooks because this worktree has no generated `dist` tree. **30 passed, 0 failed.** No build, typecheck, full test suite, AI eval, or journey was run.
- ESLint with the desktop configuration on all changed source files passed. The route/tool parity scan passed with **703 classifications and 0 errors**. The static turn-one command/tool budget check and the i18n guard also passed.
- Ran `DIFM_GUARD_BASE=54d4b1f6 node development/scripts/check-guards.mjs` and `node development/scripts/check-feature-packages.mjs`. The full checks could not pass locally without the generated feature/app outputs prohibited by the brief. The full guard's remaining findings were missing build artifacts. A source-only feature package conformance check passed across **10 packages and 778 source files**. Verified the PDF refusal guard with a negative fixture and ran the error ratchet separately. Removed only obsolete guard entries, with no added allowances or lint exceptions.
- Verified download and reveal behavior with an injected desktop host and overlay controls with a DOM test. A live Finder reveal, a running-app screenshot review, and a live-engine signing turn were not verified on this Mac. All fixtures used synthetic names and values.

## PR #14 tool-coverage follow-up

### 1. Viewer round trip — intended

1. The wait after `files.back` timed out (`pr14-toolcov.log` lines 79–89).
2. Chromium returned to the root, while the test was waiting for the file's folder and selection (`behavior-a.test.mjs`, original lines 156–159).
3. The test had opened the Viewer directly from the initial page, with no folder visit before that open.
4. The no-argument command now dispatches a history step and uses the file's folder only as a fallback (`features/library-media/src/tools/files.ts:230–241`).
5. The test had treated storage placement as the prior route, but the brief explicitly makes the actual entry point the return route.

**Root + Layer — App behavior fixture.** The expected destination was derived from file placement instead of navigation history. The test now enters from a different, exact folder, verifies the Viewer URL and return URL, and asserts the exact folder-and-selection fallback without a Viewer tab.

### 2. Browser download refusal — intended

1. The confirmed download rejected instead of returning `false` (`pr14-toolcov.log` lines 94–102).
2. `files.download` now passes `automatic` for chat callers (`features/library-media/src/tools/files.ts:300–304`).
3. That path needs the desktop Downloads port. The web host does not supply it (`apps/desktop/src/web-host/index.ts:67–74`).
4. The Library bridge returns a typed refusal with the desktop recovery instruction before reading a blob or opening a dialog (`apps/desktop/src/main/composition/bridges/library-files.ts:57–65`).
5. The brief replaces the agent's native save dialog with one approval and a direct desktop Downloads write, and calls for actionable refusals. The assertion still modeled a canceled native save dialog.

**Root + Layer — App behavior fixture.** The test now requires the exact refusal code and message after the same exact-file approval. Immutable library rows and the unrelated file's placement remain checked.

### 3. Unformatted PDF date — intended

1. SQLite stored `12/09/2026` while the test expected `2026-12-09` (`pr14-toolcov.log` lines 127–145).
2. The fixture creates a date field without a `dateFormat` (`behavior-b.test.mjs:120–122`).
3. The signing planner formats both review values and the draft value using the date field's format (`features/documents/src/adapters/pdf/signing-fields.ts:60–63, 149–168`).
4. When no format is defined, the PDF formatter uses the locale's date order (`packages/pdf/src/signing.ts:58–67`).
5. The test had reused the submitted ISO string as the expected output, but the brief explicitly sets the unformatted US output to `MM/DD/YYYY`.

**Root + Layer — App behavior fixture.** The test still submits ISO and now requires `12/09/2026` in both the approval and the saved draft. The unit test also verifies that a field with an explicit `DD/MM/YYYY` keeps that format.

### 4. Signing operator refusal — regression

1. The exact operator refusal assertion failed (`pr14-toolcov.log` lines 167–183), although nothing was applied or finalized.
2. The missing-appearance guard had supplied its own reason, which the diagnostics reporter used in place of the stable operator sentence (`signing-batch-commands.ts` before this fix and `apps/desktop/src/main/composition/diagnostics/reporter.ts:86–96`).
3. The same owner-batch commit also changed `pdf.finish_signing` from `HUMAN_REQUIRED` to `INPUT` for every readiness blocker, including a missing required signature (`git show 2d9512d7 -- features/documents/src/tools/pdf/signing-commands.ts`).
4. The shared completion check reports missing required fields generically, so without a separate signer gate a pending signature looks like an ordinary field value (`features/documents/src/core/pdf-signing-service.ts:28–35`).
5. The actionable-input pass did not distinguish AI-editable values from actions reserved for the actual signer. The brief did not authorize a change to that boundary.

**Root + Layer — App signing commands.** Kept document access and revision validation first, restored the exact operator refusal for missing saved artwork, and made finalization check required marks before ordinary field validation or approval. A saved signature or a mark from a different signer does not satisfy an outstanding required mark. The signing behavior test is unchanged.

### Follow-up verification

- Attempted `behavior-a.test.mjs`, `behavior-b.test.mjs`, and `behavior-c.test.mjs` individually using the CI runner's `DIFM_COVERAGE_EVIDENCE=<temp dir> node --disable-warning=ExperimentalWarning --test <absolute file>` command. All three stopped at module loading because `@difm/contracts/dist/index.js` is absent. The browser host also requires `apps/desktop/dist/web/web-host/index.js`, which is absent. No behavior assertions ran and no build was run.
- Ran the targeted `apps/desktop/src/main/downloads.test.ts` and `features/documents/src/tools/pdf/signing-autofill.test.ts` with Node's test runner and the existing temporary source-resolution hook. **26 passed, 0 failed.** `git diff --check` also passed. No gates, typecheck, build, or full suite ran.
- The source CI log also contains three failures in `behavior-e.test.mjs`. That file was outside the requested scope and was not changed or run.

### 5. Chat history scope refusal

1. CI expected `operation … chat.history` and received only an input code, the scope reason, and field advice (`pr14-toolcov.log` lines 243–252).
2. The request names a real second conversation, not a malformed ID. The behavior fixture creates it and `registerHistory` refuses it because it is outside the active chat scope (`behavior-e.test.mjs`, live-chat case, and `features/chat/src/tools/chat-commands.ts`, `registerHistory`).
3. `ad288f25` converted that gate from a plain exception to a typed `INPUT` refusal, so it no longer followed the incident fallback that included the operation (`git show ad288f25 -- features/chat/src/tools/chat-commands.ts` and `diagnostics/dispatcher.ts`).
4. The reporter rendered the reason with the catalog's `DIFM_INPUT` field advice and omitted the operation from the refusal text (`diagnostics/reporter.ts`, `describeCatalogFailure`, before this fix).
5. The app used one presentation rule for schema errors and explicit access/state refusals, even though only the latter can supply context-specific recovery and the dispatcher knows the operation in either case.

**Root + Layer — App diagnostics.** Reason-bearing input refusals now name the operation and keep the specific reason without adding generic field advice. `chat.history` tells the caller to use the current conversation ID without revealing the other chat. The existing scope assertion is stronger, and the browser download test continues to require exact copy with the appropriate desktop-only recovery.

### 6. Plugin page sent to `template.install`

1. CI received an `INCIDENT` and retry advice, not `DIFM_INPUT` (`pr14-toolcov.log` lines 274–305).
2. The fixture passed a catalog entry explicitly returned as `kind: 'page'`, while `template.install` prepares reviews only for templates (`behavior-e.test.mjs`, catalog case, and `features/views-design/src/tools/views/tools.ts`, `discoveryTools`).
3. The picker already recognized that selection and had a recovery message, but `readTemplate` threw a plain `Error` before reading the template resource (`features/views-design/src/adapters/views/templates.ts`).
4. `ad288f25` removed the view tools' catch-all `ToolInputError` wrapper. The plain error then reached the dispatcher's incident fallback (`git show ad288f25 -- features/views-design/src/tools/views/tools.ts` and `diagnostics/dispatcher.ts`).
5. Template selection classified a known caller mistake with the same exception type as unexpected failures and depended on an outer wrapper to conceal that distinction.

**Root + Layer — App template adapter.** `readTemplate` now types a wrong-kind or missing catalog selection where it can give precise recovery. The plugin-page refusal directs callers to `navigation.open` or `page.pluginAccess`. Unexpected template failures still propagate, and the test still checks review and grant isolation.

### 7. Undeclared terminal executable

1. CI expected `operation … skill.terminal` and received a reason for an unnamed executable plus generic field advice (`pr14-toolcov.log` lines 307–330).
2. The fixture sent a syntactically valid `claude` executable name after approving the declared `gh` command. `cliTarget` correctly blocked the undeclared executable before lookup or execution (`behavior-e.test.mjs`, selected terminal skill case, and `features/extensions/src/tools/skills/access.ts`).
3. `ad288f25` changed that gate to typed `INPUT`, keeping a reason that said only “This executable” (`git show ad288f25 -- features/extensions/src/tools/skills/access.ts`).
4. Converting to a refusal bypassed the operation-bearing incident fallback. The app reporter then rendered the generic field suffix instead of conveying the operation (`diagnostics/dispatcher.ts` and `diagnostics/reporter.ts`, before this fix).
5. The access gate treated declaration membership as ordinary invalid input in its recovery copy, and the shared diagnostic formatting could not distinguish that policy check from schema validation.

**Root + Layer — App skill access and diagnostics.** The same shared formatter restores `skill.terminal`. The refusal names the schema-validated executable and tells the caller to use a declared one. Approval, executable lookup and execution rules are unchanged. The test still checks that only the approved command ran.

### Continuation verification

- `pnpm --filter difm-desktop run build:web` passed. It generated the browser host and its imported workspace artifacts. No full build, gates, standalone typecheck, or full suite ran.
- Ran the CI runner's per-file `DIFM_COVERAGE_EVIDENCE=<temp dir> node --disable-warning=ExperimentalWarning --test <absolute file>` command for `behavior-e`, `behavior-a`, `behavior-b`, and `behavior-c`. All 43 cases stopped during fixture setup at `listen EPERM 127.0.0.1` (18, 7, 10, and 8 respectively). The escalation request failed, so no browser behavior assertions ran. The fixture was configured to use cached Playwright Chromium because the pinned revision is unsupported on this Mac.
- A socket-free smoke run used the built reporter, registry and production handlers. It passed the current-chat versus decoy check, wrong-kind and missing template recovery, exact executable denial before approval, and approved execution of a harmless declared command. It also verified that schema errors retain the field name, expected refusals record no incident, and unexpected error details remain private. `git diff --check` passed.
