# R1d error boundaries and observability — 2026-12-06

Started on `codex/refactor` at `ae8f2edb`. The private Tovu and Open Marketing sources were not available on this Cloud machine. The R1d brief and the R1b/R1c transport and command inventories supplied the integration seams. No Jini dependencies, Library page or library-media feature files changed.

## Boundaries and operation coverage

- **Composition.** Electron and the loopback browser host use one published Jini reporter each, including the existing Jini assistant host and its tool executor. The reporter writes an owner-only local log of up to 200 fixed-metadata records. The optional observability port defaults to Jini's noop and no external reporter or vendor is configured. When a port is injected, the adapter runs exception messages and stacks through `redactSecrets` and forwards only fixed diagnostic copy and bounded, pathless frame coordinates. The local log retains only the ID, time, operation, code and optional screen, never the exception or stack. The renderer event has exactly the screen label and fixed `RENDER_CRASH` code as attributes.
- **Operation dispatcher.** Jini `runOperation` covers the R1c registry (registered command IDs, undo and inverses), every invoke registrar from the R1b transport inventory (names derived from mounted channels), and the native Stop banner event. Browser HTTP covers the renderer document and assets, widgets, connection, WebSocket upgrade, RPC transfers and AG-UI open/Stop. The local assistant HTTP listener and its mounted Jini route patterns are also wrapped. Neither operation names nor labels come from a request URL, request body, entity ID or exception message.
- **Failure outcomes.** Typed catalog refusals yield fixed words and a code without an incident. Unclassified failures produce one ID, one local record and one report to the active port. IPC, browser RPC and the assistant executor retain that ID across boundaries. Electron and the browser host install Jini's fatal exception and rejection handlers. Electron uses one app-level listener each for renderer and child exits, without duplicating the former window log or forwarding raw renderer console errors.
- **Renderer.** The shell has an independent boundary and each routed page, including Chat and the dock, is isolated. The page fallback remounts that page first, then offers a fresh renderer load if the remount also fails. The shell fallback reloads the renderer. Both have translated English and Spanish controls for Reload page and Copy details. The fallback shows a selectable ID even if telemetry or clipboard access fails. The Jini 0.7.4 limitation in the brief does not match this checkout, which pins 0.7.6. Its public `mountRecoveringRenderer` uses `UiFailureProvider` internally. The boundaries stay app-owned as requested. A future adoption would replace the root mounting in `renderer/main.tsx` and provide recovery through the app-side port next to `renderer/diagnostics/boundaries.tsx`.

## Diagnostic commands and owner Mac checks

The commands use the existing registry and carry parity entries. The renderer uses the same registry for recovery. Its fixed crash-report notification is transport-only, not an assistant command.

| Command | Chat hand-check prompt |
| --- | --- |
| `diagnostics.errors.list` | “List my five most recent DIFM errors. Give me the operation and error ID for each.” |
| `diagnostics.errors.get` | “Look up this exact error ID and give me the shareable details: ERR-…”. Repeat with a well-formed missing ID and verify that the refusal creates no new incident. |
| `diagnostics.errors.sendTest` | “Send one DIFM diagnostic test error and tell me its error ID. Then look it up.” Verify a single new `TEST_ERROR` row and, if a port is active, a single error report. |
| `diagnostics.page.reload` | “Reload this crashed page without leaving the workspace.” Ask in the dock beside the failed page. With two tabs open, verify only the originating tab recovers. Switch routes before the reply and verify the new route is left alone. |

Use disposable data and a free browser-mode port other than 5176. In a throwaway source checkout, introduce a one-time render exception in a non-Library routed page. Check that the sidebar and dock remain available, the alert has one ID, Copy details copies only that ID, and Reload page remounts the page. Reject clipboard permission once and verify the ID can still be selected. Repeat the fallback in Spanish and with the host disconnected. Introduce an equivalent shell fault and verify reload still works without a mounted workspace. In a disposable Electron debug launch, trigger one renderer exit and one utility-process exit and confirm one new ID per event. Run the four prompts above through a real in-app engine, using full Chat for the log commands and the dock for page recovery. Remove any temporary fault injections.

## Ratchets and Cloud verification

| Guard | Before | After |
| --- | ---: | ---: |
| Existing exact allowance | 1,539 | 1,534 |
| Error catch uses caught value | 436 | 432 |
| Error copy is specific | 20 | 18 |
| Catch copy comes from reporter or catalog | 161 | 153 |

The existing allowance lost five entries: cyclomatic and cognitive complexity for both `CommandRegistry.invoke` and `CommandRegistry.undo`, and cognitive complexity for `runBrowserHost`. The separate error allowance starts from the exact findings at `ae8f2edb`. The 14 drops are:

- Four unused catches in the assistant bridge writer, widget serving, RPC transfer cleanup and command result observation.
- Two generic copy findings in the old IPC and browser RPC failure envelopes.
- Eight catch-copy findings in desktop startup and shutdown, window load, the HTTP renderer response, browser startup (two), RPC cleanup and command undo.

Refreshed with `DIFM_GUARD_BASE=bc7baabc pnpm run guards:prepare` without generated web-host files. No allowances, exemptions, thresholds, original size baseline or frozen canvas files were changed beyond the listed drops and the initial error-rule baseline.

- Node 24.22.3 and pnpm 10.33.2. Frozen dependency installation passed.
- After `git pull --rebase origin codex/refactor`, both `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed. Parity checked 603 routes and IPC actions with no classification errors. The transport, turn-one tools, desktop typecheck, main/preload and renderer builds, exact ratchets, and 538-name playbook gate all passed. All 13 frozen files are byte-identical at their original paths.
- The emitted browser host started with a disposable profile on a free port. The loopback hand-check passed for document bootstrap, token and tab validation, a typed invalid-input refusal, a deduplicated renderer reference, the reload command, and the AG-UI Stop response and malformed-body refusal.
- A disposable manual composition check exercised a configured observability port, one incident through nested command/IPC/HTTP and Jini tool-executor paths, safe refusals, redaction, persistence, the four diagnostics commands, renderer-event deduplication, and fatal rejection handling.
- The bundled Chromium download was denied by Cloud with HTTP 403. Interactive UI, real-engine chat and native Mac checks are listed above. No test suites, evals or journeys ran.
