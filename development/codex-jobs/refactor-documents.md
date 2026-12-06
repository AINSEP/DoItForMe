# R2 — PDF, sheets and slides

- Depends on Waves 0–1. Move behavior first. Treat capture/export replacement as a separately reviewable follow-up within this lane.
- Own `main/{pdf,sheets,sheets-wiring.ts,slides}` and `renderer/pages/{pdf,pdfs,sheets,slides}`. Keep frozen import paths such as the DeckEmbed entry working.
- Keep Office session navigation, shared Library assets and Views embedded editors on declared ports. Views owns `embedded-exports.ts`. Coordinate any shared exporter API before either lane touches it.
- Preserve signing as human-only with its existing AI assistance, protected workspace/revision behavior and native file dialogs.
- Preserve PDF.js/font/cMap/worker asset resolution, sheet adapter limitations, slide HTML/PPTX/PDF output and renderer live-document route.
- Define narrow export, merge and capture ports only if needed. Own agreed `packages/{pdf,sheets}/` subpaths. Coordinate manifest/lockfile edits with the integrator.
- Use statically imported Electron capture only in the Electron composition adapter. Keep Node web host and Vite graphs Electron-free at runtime.
- Do not remove browser-host capture until it has a verified replacement or owner-approved typed degradation. Keep root playwright-core for its separate dev/eval consumers.
- Preserve isolated capture, cancel/cleanup, output dimensions, print fidelity and byte limits. Jini page.screenshot wiring waits for the verified release.
- Done when both transport paths preserve document capabilities, exceptions, prompts and saved outputs, or documented owner-approved availability.
- Mac verification is source/output-path review and only `node --check` where applicable. Cloud gates and owner staged-app PDF/assets/slide smoke remain required.
- Report adapter ownership, remaining dependencies, and pending host checks. Do not push.
