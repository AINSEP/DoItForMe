# PDF autofill and signing — 2026-12-09

Implemented on `codex/pdf-autofill`, based on `bbd4e0c8`.

## Built

- `pdf.fill_fields` fills placed Text, Date, Name, Email and Checkbox fields in one draft revision after review. It normalizes dates into the field’s format, rejects stale revisions and completed fields, and records an undo before Finish.
- `pdf.apply_saved_signature` applies the owner’s saved signature and initials to all eligible pending fields with one approval. `pdf.fill_and_sign` reviews the values and marks together, then saves the flattened signed copy and certificate. The original stays unchanged. A conflicting edit or changed appearance stops finalization without a partially filled draft.
- `pdf.ask_field_value` uses Jini’s choice card for information that is genuinely missing. When there is no saved mark, `pdf.create_signature` offers to create it once. It waits for the owner to type or draw the reusable mark and returns to the same chat turn. Only the viewer can submit artwork.

## Files

- PDF commands, validation, rendering and storage in `features/documents/src/{tools,adapters,core}` and `packages/pdf/src/signing.ts`. View and signing controls in `features/documents/src/react/pdf/`.
- Card plumbing in `features/chat/src/adapters/`, `packages/contracts/`, `packages/commands/` and desktop command wiring. Agent guidance in `desktop-agent-turn-policy.ts` and the playbook’s `references/pdfs.json`.
- Viewer and tool mappings in `development/parity/route-tool-parity.json`. New scenarios in `evals/scenarios/pdf-signing-autofill.json` and a synthetic CI behavior case in `development/tool-coverage/behavior-b.test.mjs`.

## Five Whys

1. The assistant sent the owner to the form because the old turn policy and playbook called draft completion a human step.
2. That wording matched the tools. `pdf.fill` wrote only to AcroForm widgets, while `pdf.update_field` changed empty draft fields’ geometry and assignments, not values.
3. The viewer could write text, dates and checkboxes through the renderer-only `pdf.signingEdit`. The assistant’s saved-signature command accepted only one Signature or Initials field at a time.
4. Existing parity and scenarios covered placement, manual handoff, or finalization of a precompleted draft. None required the assistant to fill draft values or approve values and marks together.
5. The app had no draft-value batch or combined review transaction. The registry could approve one command, but chaining the old commands could not approve or commit the whole requested outcome as one action.

**Root + Layer** — App. The signing boundary treated field values as human-only instead of separating draft values, owner-created artwork, and owner approval of the final signing action.

## Verification

Ran `features/documents/src/tools/pdf/signing-autofill.test.ts`, `features/chat/src/adapters/chat-choice.test.ts`, and `evals/lib/scenarios.test.mjs` directly with Node 24 and `tsx`. **19 passed.** Tests cover write-before-approval prevention, decline, undo, invalid dates, completed fields, stale drafts and appearances, cancellation, one-batch marks, and a real signed PDF with unchanged source bytes. Scenario-loading tests confirm both new cases are outside the unchanged 30-case demo suite.

The first direct run could not resolve unbuilt workspace `dist` files. The passing run used `--conditions=@difm/source --import tsx --import /tmp/difm-pdf-autofill-source-1209.mjs` to resolve local packages to source without building. `git diff --check` passed.

Per the brief, no evals, journeys, browser runs, broader suites, gates, lint, typecheck or build were run. The new CI behavior case and live main/dock flows remain unverified in this worktree. The older `demo-help-sign-open-contract` case still asserts immediate manual handoff for a bare signing request. Its check was left intact, but the requested no-mark choice now comes first. Explicit manual handoff remains available through `pdf.start_signing`. No Jini package changes, owner profile access, or port 5176 use.

## Item 4 — One bottom sheet

- Files Viewer now uses a 52 px collapsed bar and a 40% initial expanded height. The same component hosts Fields, Signers, Sign, Details, Labels, and Actions. A PDF with a signing draft in progress shows Next field, completed/total, and Finish. Other previews show their file name and main actions.
- The handle expands on click or drag, resizes with pointer or arrow keys, and collapses on Escape. Height is remembered in app settings for PDFs and Files view preferences for other files. The sheet is in the layout below the viewer so it cannot cover the zoom toolbar. The scroll area adds bottom padding equal to the measured sheet height. Zoomed pages can scroll horizontally.
- Checked the installed `@jini-ai/ui` 0.7.11 public exports, including admin-widgets, panel-kit, tab-strip, and React kit. There is no reusable bottom sheet or drawer. The connector drawer is connector-specific. The shared sheet uses Jini’s TabBar, icons, CSS variables, and the app’s existing admin-widgets and ui-kit styles. Icon tooltips use the English/Spanish i18n strings.
- `pdf.set_view` and `files.view` give the assistant the same expand, collapse, tab, and height controls. `pdf.view_state` reads the PDF state. Updated renderer contracts, parity, and the playbook.
- Files include `ViewerSheet.tsx`, `viewer-sheet.css`, `ViewerPage.tsx`, `PdfFile.tsx`, `pdf.css`, `view-commands.ts`, and desktop PDF settings wiring. The sheet unit test exercises click, drag, keyboard resizing, and remembered height. Command tests cover tab selection and persistence through a new view instance.

## Item 6 — Continuous scrolling

Every page has a stable placeholder based on its cropped, rotated size. PDF.js draws only the pages near the viewport, plus the focused page while the user is editing. The counter follows the scroll position. Arrows, Find, field jumps, and `pdf.set_view` scroll the page stack. `pdf.view_state` reports the observed page. An observation from before a page jump cannot override that jump. Signing and native overlays remain anchored in page coordinates when scrolling or zooming.

Files include `PdfViewer.tsx`, `scroll-pages.ts`, `view-state.ts`, `view-commands.ts`, and the PDF adapters. Direct tests cover a mixed-height seven-page scroll window, lazy mounting bounds, programmatic jumps, and scroll observations.

## Item 7 — Human labels for native fields

Widget labels use inherited PDF `/TU`, then nearby page text, then a cleaned field-name fallback. The Fields tab groups widgets by page and shows nearby checkbox and radio option text. Clicking a row scrolls to its widget and highlights it. Editing happens on the page. Required for new fields appears only in signing placement mode. `pdf.inspect` and `pdf.signing_state` share the labels and widget coordinates. Exact names and option values are retained for `pdf.fill`.

Files include `pdf-lib-widgets.ts`, `form-labels.ts`, `PdfFields.tsx`, `SigningControls.tsx`, and the PDF read/view commands. Tests cover the three label sources, option text, a rotated/cropped page, read-command parity, and jumping to a native widget on page two.

## Item 8 — Never two panels

The Files Viewer renders the sheet itself for non-PDFs and supplies its file tabs to the PDF’s sheet for PDFs. There is no second file inspector or signing side panel. The header calls the same view state that the bottom handle and PDF Sign button use. All six tabs share one tab panel. The sheet test checks that a header toggle, tab change, and collapse/reopen leave one sheet and one expanded tab panel.

## Item 9 — Move and resize handles

The left grip moves the box and the bottom-right handle resizes it. They capture separate pointer gestures, use the zoomed page’s coordinate space, clamp to page bounds, and support arrow keys. The gesture preview stays visible until the save returns. The renderer sends the revision captured at the start of the gesture through `pdf.signingEdit` to `pdf.update_field`. A successful save advances the renderer’s draft revision. A stale save is rejected and refreshes the draft.

Changed `PdfSigningPage.tsx`, `field-geometry.ts`, `PdfSigningWorkspace.tsx`, `signing-state.ts`, and `pdf.css`. Tests cover pointer down/move/up and lost capture, both coordinate transforms, resize minima and page clamps, optimistic geometry until save, the actual registry dispatch, and stale-revision rejection.

**Root + Layer — App.** Both handles occupied the same hit area. The gesture cleared its preview on pointer-up, before the persisted revision arrived. The renderer could therefore paint the old geometry during the write. Capturing the gesture’s starting revision and holding its preview until the stored revision returns fixes the two interaction paths at their source.

## Item 10 — Live native form layer

Text inputs, checkboxes, radio options, and dropdowns are positioned over each page from the PDF’s widget rectangles and prefilled from the AcroForm. The canvas omits interactive widget appearances so they do not show behind the controls. Signing placement only captures the page while placing or dragging a signing field. Save edited copy calls the same registered `pdf.fill` command as the assistant and saves a separate Library draft for review. The source bytes are never rewritten and the new draft retains its form widgets. Existing signed and protected PDFs remain read-only.

### Five Whys

1. Why couldn’t the owner type on the W-9 page? The screen presented passive pixels, with the controls in a separate panel. The AcroForm was still in the bytes.
2. Why passive pixels? The viewer drew each page on an HTML canvas with PDF.js `PDFPageProxy.render`. A canvas paints the page’s appearances but does not create input elements.
3. Why a canvas? The original PDF module (`f027696f`) deliberately exposed an engine-neutral viewer port and a browser PDF.js worker/canvas adapter. It gave the renderer a common visual surface for text and scanned PDFs without embedding a browser PDF viewer. The similarly named Node `raster.ts` was added for OCR (`ef30eb58`) and is not the Files Viewer’s render path.
4. Why no additional form layer? The old viewer contract exposed page render/text methods and the inspection contract exposed field names, types, and values, not the page/rectangle per widget. The app could draw an appearance and edit a field by name but could not position a live control over it.
5. Why did a filled copy still feel flattened? AI fill and the editing adapter preserved the form, but the viewer reopened only its painted appearances. The app treated appearance rendering, form editing, and signing overlays as separate flows and did not connect native widget metadata to the page or to the same save command.

**Root + Layer — App.** The viewer had no interactive rendering layer for AcroForm widgets even though the PDF editing adapter retained them.

Changed `PdfFields.tsx`, `PdfFile.tsx`, the PDF.js browser adapter, and the renderer/registry contracts for `pdf.fill`. `PdfFields.test.tsx` types into a generated PDF’s page controls, saves the data as both the viewer and assistant, checks the reopened controls and values on both pages, and verifies byte-for-byte source preservation.

## Follow-up verification and Git

Ran only the five new or touched item-focused unit files directly with Node 24 and `tsx`: `ViewerSheet.test.tsx`, `scroll-pages.test.ts`, `PdfSigningPage.test.tsx`, `PdfFields.test.tsx`, and `signing-autofill.test.ts`. **22 passed.** Used the source-resolution hook recorded above and a temporary tsx config enabling automatic JSX for test files. No browser, evals, journeys, full test suite, build, lint, typecheck, or gates were run per the brief. This leaves full Electron layout and live-engine chat hand-checks unverified. No Jini edits, owner data, or port 5176 use.

The job brief itself remains untracked. Staging uses explicitly named paths.

## Review fixes

- Both saved-mark commands now select unassigned signature and initials fields automatically only if no field names a different signer. In a mixed-signer draft, each command can target an unassigned mark only by explicit `fieldId`. A field assigned to another signer still cannot receive the owner's saved mark. `pdf.signing_state` distinguishes explicit and batch eligibility, and the command descriptions tell the assistant to ask when it cannot identify the owner's line.
- Escape from inside PDF Find closes Find and returns focus to its toolbar button without collapsing the sheet. The next Escape can collapse the sheet.
- The PDF and file viewers keep their ordinary padding without reserving the in-flow sheet's height a second time. `--viewer-sheet-bar` is derived from Jini spacing tokens, and a drag from closed starts at the sheet's measured height. The sheet-height observer and the duplicate pixel constants are gone.

### Five Whys — signing another party's line

References below are to the reviewed revision, `6022fc9b`.

1. Why could an owner's mark land on someone else's line? When the planner selected an unassigned mark, it wrote the owner's artwork and replaced the blank signer with the saved name (`features/documents/src/adapters/pdf/signing-fields.ts:164–171`).
2. Why could the other party's line be unassigned? The workspace adds placed and detected signing fields with the current signer trimmed, which can be empty for signatures and initials (`features/documents/src/react/pdf/PdfSigningWorkspace.tsx:78,252`). A blank assignment does not identify the signer.
3. Why did the planner select it anyway? Automatic selection called the same field-local `canUseAppearance` check used for an explicit target. That check accepts a blank signer and the filter never checked the other fields in the draft (`features/documents/src/adapters/pdf/signing-fields.ts:45–50,136–137`).
4. Why did neither command catch the ambiguity? Both passed automatic selection to the same planner, and the approval card then displayed the planner's selections. Approval reviewed the plan but did not independently establish which blanks belonged to the owner (`features/documents/src/tools/pdf/signing-batch-commands.ts:18–22,30–31`).
5. Why did regression coverage not catch it? The existing batch test explicitly expected an unassigned initial to receive the owner's mark even while a field named `Sample Witness`. It tested per-field compatibility as if it were draft-wide permission to select (`features/documents/src/tools/pdf/signing-autofill.test.ts:124–137`).

**Root + Layer — App.** The batch planner reused a single-field appearance compatibility check as an automatic ownership rule, so it treated unknown signer assignments as the owner's in drafts with another named signer.

### Review verification

Ran only `signing-autofill.test.ts`, `PdfViewer.test.tsx`, and `ViewerSheet.test.tsx` with Node 24's test runner, `tsx`, and the same source resolver and JSX config as above. These files use `node:test` and the repo does not configure Vitest. **18 passed.** The signing regressions check both command paths with an `Other Party` field, including a differently assigned non-mark field, and verify that explicit selection cannot mark a field assigned to someone else. Before the fix the combined-command regression reached approval instead of refusing the ambiguous mark.

`git diff --check` passed. No gates, broader suites, browser runs, lint, typecheck, build, journeys, or evals were run. The job brief and review remain untracked.

## CI fixes

- `a64f757a` embeds all three typed signature fonts in full. The new raster regression signs a fresh, blank PDF with each font and compares the rendered ink width and coverage with a full-font reference. It covers the reported name and every lowercase and uppercase Latin letter. On the old code, Allura rendered the reported name at 427 px versus 469 px and the alphabet at 1974 px versus 2164 px. All six comparisons pass with the fix.
- `1b677bf8` restores `HUMAN_REQUIRED` for an explicitly requested saved mark when none exists, before collecting approval. The new registry case covers both `pdf.apply_saved_signature` and `pdf.fill_and_sign`. It verifies neither runs, opens approval, nor changes the draft. The different-signer and ambiguous-unassigned-field guards are unchanged.
- `4055521c` declares test-only React DOM `19.3.1` and its types in Documents. The feature checker then surfaced undeclared `jsdom` imports in `PdfFields.test.tsx` and `ViewerSheet.test.tsx`, so the two features now declare the existing workspace versions of `jsdom` and its types. The lockfile reuses existing resolutions.
- `bcee1b6f` narrows PDF detection vocabulary to finding signature positions and makes draft reads explicit. The SQLite probe identified the three wrong first hits: `read the signing draft fields` chose `pdf.detect_sign_fields`, `open stickies` chose `stickies.pin`, and `switch to the light theme` chose `deck.apply_theme`. The earlier Jini verification recorded 27/29, so the evidence does not support attributing all three misses to the new PDF commands. The vocabulary now distinguishes the Stickies board from opening a pinned sticky and application appearance from a slide theme. Expected answers and thresholds are unchanged.

### Five Whys and root layers

- **Signature rendering.** The signed copy showed fewer letters, and two PDF viewers showed the same defect. The app drew a typed mark into the page rather than baking in the viewer preview. `signingFonts` embedded the script font with subsetting enabled. Rendering the same text with the full font restored the missing ink, isolating the failure to Fontkit's subset rather than coordinates or preview CSS. Earlier signing checks verified that a copy existed, not that every glyph survived. **Root + Layer — App.** The signing adapter used a font-subset path that drops shaped Allura glyphs.
- **Signing refusal.** The explicit no-mark request reached the incident path instead of the operator handoff. The transport recognizes typed registry refusals but not generic errors as `HUMAN_REQUIRED`. The generic error came from the batch planner before `readBatch` could classify the result. `6022fc9b` originally produced an empty plan when no mark was saved, but `c640b996` added an early generic throw for the explicit `fieldId` branch. The existing registry regression only invoked the no-`fieldId` case. **Root + Layer — App.** The command boundary assumed the planner would return an empty plan for this user-action prerequisite.
- **Package conformance.** The guard reported an undeclared import even though the local tests resolved it. The new viewer tests import React DOM and jsdom, but their feature manifests did not list every direct import. Workspace-root dependencies made local resolution succeed. The guard instead checks declaration ownership, accepting dev dependencies for test files. Regenerating the lockfile alone could not declare those dependencies. **Root + Layer — App.** New feature tests implicitly depended on workspace-root tooling instead of declaring their own test dependencies.
- **Ranking.** SQLite returned the wrong top hit on three queries. The visible metadata shared words for different actions such as reading versus detecting fields, opening the board versus a sticky, and applying an app versus slide theme. The index ranks those words and does not infer which app object the user meant. The PDF change introduced additional draft vocabulary without separating read from detect, and the two non-PDF intents did not have specific terms in the desktop keyword map. The aggregate baseline allowed 27/29 and did not print individual misses. **Root + Layer — App.** The command metadata did not clearly separate the competing intents.

### CI-fix verification

- `pnpm install --lockfile-only` passed. `node development/scripts/check-feature-packages.mjs` passed for all 10 features.
- The focused Node/tsx run of `signing-autofill.test.ts`, `PdfFields.test.tsx`, and `ViewerSheet.test.tsx` passed all 20 tests. The explicit missing-signature test failed before the fix with the old generic planner error.
- All six new PDF.js and `@napi-rs/canvas` signature render comparisons passed. Running the touched PDF fixture test file also exposed unrelated hybrid-XFA failures. The fixture still expects hybrid forms to be rejected, while the unchanged policy from `33a2d064` permits the AcroForm fallback. Those assertions were left intact.
- Compared subset and full DejaVu Sans rendering in `pdf-lib.ts` for editable and flattened forms and in `text-pdf.ts` for plain text. The reported name, Latin alphabet, and accented Latin, Greek, and Cyrillic sample showed no missing glyphs and matched their full-font references. A separate decomposed-accent and ligature stress line shifted ink positions but did not lose ink. The DejaVu paths were left unchanged.
- The web host build succeeded. The standalone in-process probe called the app's registered `search_tools` surface with the unchanged 29 queries and the SQLite catalog. Top-1 improved from 26/29 to 29/29 in both chat contexts. This did not exercise browser transport. Both requested synthetic behavior files were attempted, but their browser fixture could not bind `127.0.0.1` (`EPERM`) and the escalation request could not run. No real engine, owner profile, full gates, full app test suite, journeys, or evals were used.
- The four source commits use explicit paths and a `Root:` line each. No job Markdown was staged. This report is updated only in the worktree.

## Lint fixes

- `21c2b30f` resolves the 7 strict and 67 new or worsened findings in the supplied gates log. It splits long or complex functions at validation, rendering and interaction boundaries. Viewer sheets receive explicit close handlers, and Files viewer actions use the existing typed `pdf.set_view` command. PDF file-tab content is passed as React nodes, so no view bridge is needed to render it. Components receive custom hooks as props.
- Shared command ports and PDF form types live in leaf modules, breaking the reported type cycles. The five renderer unit test files now live under each feature's `src/testing` layer, where Node and adapter imports belong. The signature font fixture uses literal asset URLs. No rule, baseline, budget or allowance changed.
- The CI lint, hook, boundary and i18n scanners reported no regressions against `bbd4e0c8` in the checked scope. Feature-package conformance and `git diff --check` passed.
- The seven touched feature unit test files passed all 31 tests with Node 24 and tsx. The touched PDF fixture file passed 118 of 128 results, including all six signature font comparisons. Its only failures were the nine previously documented hybrid-XFA assertions and their parent test. Those expectations and the existing fallback policy were left unchanged.
- No full gates, typecheck, build, or unrelated tests ran. The source commit used explicit paths and excluded `development/codex-jobs/`. This tracked report was committed separately by path.
