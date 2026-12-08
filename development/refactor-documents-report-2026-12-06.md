# R2 Documents — 2026-12-06

Documents is now the private, five-export `@difm/documents` workspace. The slice started at `000bb188` and rebased onto Messaging–Notifications, Extensions and Tasks through `d5b54578`. The feature cutover and Electron capture replacement are separate commits. The slice does not edit Jini, change a document schema or add a registry.

## What moved

| Before | After |
| --- | --- |
| `main/pdf/{catalog,library,access,schemas,tools,page-commands,view-commands,signing-*}` | PDF library and catalog policy in feature core, signing persistence and image/certificate adapters in `./adapters`, and the Zod commands in `./tools`. The app retains the native picker/save, sender checks, feature-neutral PDF engine and PDF.js worker bundle entry. |
| `main/sheets-wiring.ts` and `main/sheets/{tools,ipc}` | Workbook open/copy and Office contribution in feature core. Assistant inspect/query/save and local list/open/edit schemas live in `./tools`. The app binds the Library byte store, workbook engine and compatibility wire. `@difm/sheets` and its CSV/XLSX/DuckDB/Univer adapters stay reusable. |
| `main/slides/{store,html,static-html,review,tools,guidance,assets}` | Deck revisions and chart ranges in feature core, existing SQLite tables and sanitization in adapters, and commands in the catalog. The app bridges Library images and permissions, Design CSS compilation, Chat navigation and renderer delivery. |
| `renderer/pages/{pdf,pdfs,sheets,slides}` | PDF and Slides pages, controls, slide designs, relative CSS and Spanish catalogs in `./react`. The app supplies commands, shell components and hooks as props. Legacy URLs, lazy pages and the frozen canvas's `DeckEmbed.tsx` import still resolve. The renderer PDF.js worker import stays in its app adapter. Sheets remains in the existing Views editor and retains the legacy Library aliases. |
| App PDF, sheet and slide contracts | Shared DTOs, syntax and slide style are in `@difm/contracts`. Historical app entries re-export the required names. A type-only viewer asset request now uses the reusable PDF kernel's pure entry. |

`main/composition/slices/documents.ts` mounts the same `./tools` commands on checked Electron IPC, authenticated browser RPC and assistant MCP. The typed renderer action allowlist adds 19 projections to commands that already exist. The parity JSON appends one classification per projection and the transport gate inventories both existing multiplexed document wires. PDF share and native file choices still require the operator. Signing draft assistance still uses the existing current-revision checks and approval metadata. R1d's page boundary stays in the shell. Operations go through its dispatcher, while intentionally nonfatal catalog counts, capture cleanup and saved-deck preview failures report directly.

The app consumes `OfficeDocumentsPort` and `OfficeDocumentsSlot` from `@difm/contracts`. The workbook port still supplies original XLSX bytes for export, and the renderer slot keeps the Office ID, title and extra quick-note contribution. Views keeps `embedded-exports.ts`, `html-to-docx`, `pdfmake` and the embedded editors. Documents uses `ChatDocumentSlot` for structured exports, preserving the initiating-renderer claim, revisions and byte limit. The app leaves the rest of the live document exchange and the two Word worker paths unchanged.

`FileExporter` binds to Library storage, `PdfMerger` to PDF-lib, and the slide capture port to the host. Electron captures via offscreen `webContents.capturePage` and prints via `printToPDF`. Browser mode retains the Playwright Chromium adapter and CDP print/capture. Font and image readiness, cancellation, PDF vector output, PNG sizing, slide notes, and the 64 MB export limit remain in the export flow. No Jini screenshot release was assumed. Extensions owns the app’s production `playwright-core` dependency. Documents keeps the browser-host path and the root dev/eval dependency. Its native Electron capture does not load Playwright. The staged install exposed a missing Univer peer, so `@difm/sheets` now directly declares the already pinned `rxjs` runtime version.

`./testing` exports memory and SQLite fixtures for deck, signing and markup persistence, `runDeckPersistenceContractTests(factory)`, `runPdfSigningStoreContractTests(factory)` and `runSlideMarkupsContractTests(factory)`, and capture/export doubles. No production code imports it.

## Guard ratchets

Trusted base `bc7baabc`. The counts below show the Documents-only change and the subsequent integration with the other Batch 2 slices.

| Finding group | At `000bb188` | Documents only | Integrated |
| --- | ---: | ---: | ---: |
| General findings | 1,285 | 1,155 | 784 |
| Boundary findings | 177 | 170 | 114 |
| Runtime cycle edges | 2 | 2 | 2 |
| Additional type-cycle edges | 108 | 101 | 68 |
| Hook injection | 753 | 648 | 400 |
| Renderer effects | 181 | 166 | 104 |
| Cognitive complexity | 28 | 25 | 22 |
| R1d error findings | 519 | 503 | 408 |

`guards:prepare` removed 105 hook findings, 15 renderer effects, seven additional type-cycle edges and three cognitive-complexity findings. R1d dropped nine ignored catches and seven uncataloged catch messages. The four remaining fullscreen catches were transferred by an exact rename. No allowance increased and all 13 frozen files kept their original bytes.

## Cloud verification

- Node 24.22.3 and pnpm 10.33.2. Re-ran `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` after rebasing onto all three sibling slices. Parity classified 651 routes and IPC actions with zero errors. Transport, turn-one MCP, typecheck, Electron main/preload and renderer builds, feature conformance, both ratchets and the playbook fixture gate passed.
- Disposable loopback checks passed on the emitted browser host and explicit `@difm/source`. They covered auth rejection, PDF multipart import, list/read, cMap/font/WASM bytes, signing state, form-fill download, CSV open and edit-copy, Office workbook handoff with XLSX formula and number-format preservation, deck revision rejection, and HTML preview plus PNG/PDF/PPTX export. The PNGs measured 960 × 540 for review and 1920 × 1080 for export. The exported PPTX contained the slide and its notes.
- Electron Builder 26.18.0 staged Linux x64 on Electron 43.8.13 from a clean frozen install before the Extensions integration. All five feature entries resolved from emitted ASAR files with no workspace link or feature source. The packaged PDF engine loaded cMaps, standard fonts and WASM, the renderer contained the PDF worker chunk and signature fonts, DuckDB answered a worksheet query, and the SQLite deck adapter opened a saved record. Under Xvfb the staged capture adapter returned both PNG dimensions, exported a 960 × 540 PDF and a PPTX, and respected a pre-cancelled request.
- No automated test suites, evals or journeys ran. The pinned Playwright Chromium download returned 403. Browser-host export used the existing explicit Chromium path, while the interactive renderer UI and real-engine Chat remain owner checks.

## Owner Mac hand-check

Use a disposable workspace and a separate Electron profile. In browser mode use a free port other than 5176. Repeat the applicable prompts in full Chat and the docked assistant. Run the staged build outside the source tree so missing files cannot be supplied by the checkout.

| UI and staged check | Exact chat prompt |
| --- | --- |
| Import a disposable form with the native picker and via drag and drop, cancel a picker, share and unshare the PDF, rename it, search for a field, preview the edit and download the saved copy. Test the same flow with a PDF that needs cMaps, standard fonts and the PDF worker. | “Open the shared PDF named Form fixture. Find the line labeled Applicant, tell me the page, and make a review draft that fills the Applicant field with ‘Demo Applicant’. Do not sign it.” |
| Place required signature, date and checkbox fields. Try a stale edit, review the selected signer and pending fields, and cancel then apply a signature from the human UI. Finish a disposable copy, open the read-only result, and restore a trashed draft. | “Open the signing workspace for Form fixture and prepare the Applicant signature and date fields. Tell me which required fields remain. Do not draw, type, upload, or apply a signature.” |
| Open a named CSV and an XLSX from Library and Office. Edit a cell, change tabs, export XLSX and CSV, reopen both outputs, and verify the original XLSX formatting and formulas are preserved where supported. Confirm unshared siblings stay unavailable. | “Open the shared Budget workbook, tell me the worksheet and selection, set B2 to 42 on that worksheet, and export a copy as XLSX. Leave the original Library file unchanged.” |
| Create a structured deck and an authored HTML deck. Change title, theme and slide order, undo one edit, then open presenter and audience modes. Export PNG, PDF and PPTX. Compare image/chart positions, notes, CSS/fonts, page sizes and editable PowerPoint text where applicable. Cancel one export and retry. | “Open Demo deck. Move the second slide up one position using its saved revision. Confirm the new order, then export the full deck as PDF and PowerPoint and give me the Library links.” |
| Open an embedded deck in a saved Views canvas and in Chat. Verify preview, navigation, undo and the route to Slides. Change tabs during a structured export and verify that an unrelated renderer cannot claim it. Exercise preview, markup, note and clear/retry controls on an HTML slide. | “Show the saved revision and slide IDs for Demo deck. Capture the first HTML slide, then open its saved markup and tell me the review note. Do not edit the deck.” |
| Check native PDF open/save cancellation, preview, signature font rendering and sign flow on macOS. In an Office Doc, select text, switch files and verify the same pending draft and Word/PDF export behavior. | “Tell me which Office text I selected and its stored revision. Export the accepted text to PDF and Word without accepting any pending suggestions.” |
