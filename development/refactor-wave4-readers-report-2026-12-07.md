# W4b — readers and capture (2026-12-07)

## Scope

- npm returned `E404` for `@jini-ai/file-reader@0.7.8`, and neither reader package was in the starting `node_modules`. However, npm did return **`@jini-ai/file-processor@0.7.8`**. Its published tarball and export map contain `./read/pdf`, `./read/docx` and `./read/xlsx`, so the skip condition did not apply.
- `features/library-media/src/adapters/file-reader.ts` binds the published reader to the existing, already-authorized Library item, with no filesystem roots. The existing Library excerpt path, including `library.get`, uses it for PDF text, DOCX text and XLSX display values. Existing OCR still takes precedence. The adapter preserves the caller's text cap, reports Jini's truncation, and forwards chat cancellation. The package manifest and lockfile add the reader and its parser peers, all Jini imports remain on `0.7.8`.
- `features/documents/src/core/slide-ports.ts` exposes Jini's `captureScreenshot` signature at the slide adapter boundary. The Documents renderer and its fake use the port. `apps/desktop/src/main/slides/electron-capture.ts` supplies Jini's native Electron render adapter, backed by an isolated offscreen `BrowserWindow`. `screenshot-port.ts` keeps the capture scoped to one slide. Native capture never opens the live app or an external URL. `render.ts` keeps the existing Chromium fallback for the Node web host. The existing `deck.capture` and `deck.export` commands still own the same routes and output shapes.
- No files moved. No new command, route, parity entry, allowance, exemption, frozen-file change, or Jini edit. The shared lockfile changes are additions only.

## Verification

- Cloud used Node 24.22.3 and pnpm 10.33.2. Frozen installation passed. No automated test suite, eval or journey was run.
- `pnpm run gates` and `pnpm run guards:fixtures` passed with `DIFM_GUARD_BASE=bc7baabc` after `git pull --rebase origin codex/refactor`.
- The emitted Library adapter read synthetic PDF, DOCX and XLSX fixtures, including PDF pagination, XLSX workbook names and a cached formula value. It preserved the character cap, refused malformed content and honored pre-cancellation.
- The emitted browser host used a disposable loopback profile. Its normal renderer RPC imported all three formats, read their Library text, created a deck and returned a 960 × 540 `deck.capture` PNG. It refused the connection request without local authentication.
- Linux Electron 43.8.13 under Xvfb captured the expected pixels at 960 × 540 and 1920 × 1080, exported a one-page PDF and a PPTX, blocked an external resource even without a document CSP, honored cancellation and destroyed its temporary windows. macOS packaging and real-engine chat remain owner checks.
- Branch baseline to W4b counts: 614 → 614 primary findings, 343 → 343 error findings (256 generic catches, 14 specific-copy, 73 reporter-copy). Storage stayed at 57 store sites and 118 schema findings with zero raw transaction sites or statements. No debt dropped, so no baseline preparation was needed. Parity stayed at 683 routes and IPC actions, 404 visible command/bridge IDs and 132 UI-only IDs, with zero classification errors.
- The later integration base includes W4d's three guard drops (611 primary findings) and W4c's extra visible command/bridge ID (405 total). Neither is a W4b change.

## Owner Mac hand-check

Use a disposable profile. Import a PDF with `QUARTZ PDF PAGE 1` on the first page, a DOCX containing `QUARTZ WORD PARAGRAPH`, and an XLSX whose `Quarter` sheet has headers `Item` and `Net` and the first data row `QUARTZ` and `3`. Share the three Library items with chat. Open each item in Library and confirm the excerpt matches. Also open the spreadsheet editor and check that a formula cell still shows its formula, not just its cached display value.

In main chat, attach the three items and paste this prompt.

> Use `library.get` on each of the three attached files. Quote page 1 of the PDF, the first paragraph of the Word file, and the header and first data row of the Quarter worksheet. Tell me if any excerpt is truncated. Do not modify the files.

Open a disposable HTML deck in Studio → Slides. Open **Mark up slide** for slide 1 and check the full slide and its aspect ratio. Export PNG, PDF and PPTX from the UI. The PNG export should be 1920 × 1080. The PDF and PowerPoint should show the same slide content without cropping.

With that deck open, paste this prompt into the side panel.

> Use `deck.get` to identify slide 1 and its current revision, then use `deck.capture` to inspect it. Describe the visible title and any clipping. Export the current deck as PDF with `deck.export` and link the result. Do not edit the deck.

## For tovu-04

The published package already covers bounded extraction. Its DOCX and XLSX readers return text and display rows, not formatted document HTML or an editable workbook with formula metadata. DIFM kept rich DOCX import, content-preserving Notes import, legacy `.doc` handling, the formula-preserving sheet editor, and the PDF viewer, layout, signing and OCR paths. The published Canvas browser capture adapter needs host-authorized offline HTML and is not the Electron backend. W4b binds the native desktop render adapter for slides without editing the frozen Canvas sources or the workspace-wide page tools.
