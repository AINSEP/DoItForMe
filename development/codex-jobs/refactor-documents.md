# R2 — PDF, sheets and slides

- Depends on R1c and the Library–Media package pilot. Agree Office/Sheets and Views export seams first. Separate behavior-preserving moves from capture/export replacements.
- Create `features/documents` (`@difm/documents`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own `main/{pdf,sheets,sheets-wiring.ts,slides}` and `renderer/pages/{pdf,pdfs,sheets,slides}`. Fold app-specific PDF/Sheets domain wiring into Documents and keep reusable `packages/{pdf,sheets}` engines and adapters. Preserve pinned entries like DeckEmbed without editing frozen files.
- Bind typed Zod procedures in app `main/composition/slices/documents.ts` for IPC and HTTP. Use app `bridges/` for Office sessions, Library assets and Views export/editor services. Views owns `embedded-exports.ts`. Supply optional contributions through composition.
- Preserve PDF.js fonts/cMaps/workers, native dialogs, sheet limitations, slide HTML/PPTX/PDF fidelity, renderer live-document routes and protected workspace/revision semantics. Keep signing human-only with existing AI support.
- Use narrow `FileExporter`, `PdfMerger` and capture ports with static adapters. Keep local html-to-docx and pdfmake until a verified replacement. Use the app’s offscreen Electron `webContents.capturePage` adapter for native capture, not a Node/web import of Electron. Preserve browser-host output until verified replacement or owner-approved typed absence, including readiness, cancellation, dimensions, print and byte limits.
- Coordinate playwright-core shipping with Extensions and keep any remaining dev/eval users resolvable. Await verified Jini release for screenshot port wiring. Do not edit Jini.
- Move commands/context and inject hooks as props, never a hooks Provider. Export document port doubles and `run<Port>ContractTests(factory)` in `./testing` for memory and SQLite where persisted.
- Done when both hosts preserve document capabilities/assets or documented owner-approved availability. Record adapter ownership and non-growing baseline transfers.
- Mac: only `node --check` on applicable touched files. Report Cloud and owner staged PDF/assets/slide and AI/UI scenarios in `development/`. Do not push.
