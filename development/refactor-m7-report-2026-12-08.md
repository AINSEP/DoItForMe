# M7 compatibility-stub sweep · 2026-12-08

Branch `codex/rf-m7-stubs` started at `8c3f9204f6cdf9ca5491a496b90c548f4504489c`. All guard runs used the trusted base `ca344e3277481cf0a4051b271712472dc99b0ff9`. The last source commit checked for tool coverage was `829e5016b5dd977505cd2e865940a6a58ee34fed`.

## Batches

Guard counts below are general findings / R1d findings / storage schema entries. The storage guard also reported 52 store sites, zero raw transactions, and zero raw statements at every checkpoint. The test count is 52 desktop + 6 deterministic regressions + 1 headless workbook regression.

| Batch | Commit | Stubs deleted | Caller files rewritten | Gates | Guard fixtures | Tests | Guard counts |
| --- | --- | ---: | ---: | --- | --- | --- | --- | --- |
| Starting baseline | `8c3f9204` | — | — | Pass | Pass | — | 268 / 251 / 108 |
| Main | `370362e9` | 106 | 63 | Pass | Pass | 59/59 | 266 / 251 / 108 |
| Renderer | `af1cc42a` | 61 | 13 | Pass | Pass | 59/59 | 266 / 251 / 108 |
| Tooling and remaining callers | `829e5016` | 21 | 69 | Pass | Pass | 59/59 | 266 / 251 / 108 |

The 192 M7 rows yielded 188 deletions and four retained paths. No M7 row or live caller was found in the app-local feature leaves or in `plugins/agent`, so neither area needed a separate source batch. The main batch repointed the automatic plugin catalog's diagnostic path to the actual feature source. The final batch typed phone shutdown from the existing `wirePhoneRuns` host port and then removed the now-unreferenced old binder. The active host port still injects the scoped-MCP policy.

| File count | Before | After |
| --- | ---: | ---: |
| Tracked `apps/desktop/src/main` files | 327 | 205 |
| Appendix A M7 paths in `apps/desktop/src/main` | 125 | 3 |
| Tracked `apps/desktop/src/features` files | 2 | 2 |
| Appendix A M7 paths in `apps/desktop/src/features` | 0 | 0 |
| Appendix A M7 paths in `apps/desktop/src/renderer` | 67 | 1 |

## Retained M7 paths

- `main/fast-api-executor.ts` resolves and binds the optional packaged runtime with injected host ports. Its computed loader is an explicit guard-model entry, and replacing it with an eager or raw package import would change the loader contract.
- `main/chat-startup-tools.ts` is still the host entry used by the root turn-one checker. The app now imports the package directly, but the root checker has no declared `@difm/chat` dependency or equivalent host entry. Removing it would require a dependency change or a private import.
- `main/computer-use/tools.ts` remains the host entry for the root static inventory generator, which has no declared `@difm/extensions` dependency. The app caller now uses the public package entry directly.
- `renderer/pages/design/sketch-editor-compat.ts` is the shared Vite and TypeScript alias target for the old sketch-editor import in four immutable canvas files. Keeping the shim lets both resolvers follow the published `@jini-ai/canvas/adapters/excalidraw` export without changing frozen source or hard-coding a package-internal declaration path.

## Verification

- Resolved static, type-only, dynamic, and manifest edges with the repository's TypeScript AST scanner and workspace resolver. Searched separately for modeled loaders, loader tables, build and Vite aliases, path strings, parity JSON, eval fixtures, and plugin manifests. For each batch, rescanned while candidate files still existed and confirmed zero live callers before removal, then checked source and emitted desktop/web modules again after the builds. Historical Appendix A and renderer-effect adoption paths are retained as historical records, not live callers.
- Verified all 13 frozen file blobs against `6df266481b0312ff1a37fdefc1eada68ef1a415c`, and confirmed the two `ViewCanvas` leaves and 17 other pinned paths are byte-identical to the branch start. The renderer still emits a separate `EmbeddedEditor` chunk, with the original `ViewCanvas` lazy import intact. PDF and Action Items imports remain lazy, and the live deck export retains its dynamic import.
- The parity manifest and gap baseline are unchanged. The gate reports **695 routes and IPC actions, zero classification errors**, before and after, so no live parity key was deleted. The general guard dropped two stale directed type-cycle allowances when `PhoneScope` moved to contracts. R1d and storage stayed flat. The guard reported 2 → 2 runtime and 41 → 39 type-cycle edges. The workspace import graph had 85 → 85 edges and no new package cycles.
- `xvfb-run -a pnpm run tool-coverage` reported **424/424 executable tools covered, 149 unavailable, zero grandfathered, zero failures**. `pnpm run gates`, `pnpm run guards:fixtures`, and `pnpm test` passed after each source batch. Tests and coverage used the repository-supported headless `/usr/bin/chromium` fallback because the pinned browser download host was unavailable in Cloud. The capability summary separately lists one demo claim gap, `demo-script-chrome-share` (inspect shared tab). It is not a tool-coverage failure. No evals, journeys, demo-script cases, or headed runs were launched. No Jini changes were needed.
- A targeted smoke check resolved the rewired tooling imports. The optional standalone static inventory generator still stops at its pre-existing named import of `names` from `main/commands/aliases.ts`. That export is absent at the starting revision too. This is distinct from the required tool-coverage gate.
