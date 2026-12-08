# Tool behavior coverage — December 8, 2026

Started from the assigned `codex/rf-tool-coverage` tip `a64f60a4a88c6e9cdd9b58a092528c619ad86192`. At start, the latest `origin/codex/refactor` was `7a5db12df277bd52f122ce569f05fcba1d0766e7`, with the M5/M6 integration already in the assigned tip. The requested rebase reported up to date. The implementation and reviewed bootstrap exception set are at `e83eb05ee9fb161ffd482255ce6405cfbb8c14d4`. The refactor branch advanced to `e480c10e` during verification. This job kept the integration base it started from.

## Coverage and remaining debt

| Live-fixture comparison | Catalog | Executable | Covered | Unavailable | Grandfathered | Gate failures |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Before evidence or bootstrap exceptions, against the same live catalog | 577 | 427 | 0 | 150 | 0 | 427 |
| With passing behavior checks, before exceptions | 577 | 427 | 18 | 150 | 0 | 409 |
| With the reviewed bootstrap exceptions | 577 | 427 | 18 | 150 | 409 | 0 |

The isolated full-chat scope uses a synthetic Claude CLI, the actual MCP list, and the unpaginated registry views built after default bundled plugins mount. It includes plugin and skill loader commands plus one explicitly synthetic AINSEP metadata tool. Commands and MCP aliases are canonicalized without treating UI-only commands as callable. Unavailable rows include UI-only or otherwise inaccessible commands for this scope. Callable means advertised and allowed by the fixture's scope policy, not proven provider readiness or access in every other engine, phone, background, or task scope.

The five behavior checks cover 18 exact IDs, including `get` and `invoke`:

- Calendar create, reschedule, and Trash check the same event ID, etag, persisted interval, and Trash receipt. Exact agenda and Dashboard reads see the moved event without changing the decoy.
- Office creates a local document, reads its revision, edits, saves, and exports it. The saved DOCX has the returned Library ID, correct MIME and SHA-256, and both expected paragraphs in its Word XML.
- Signing uses a fresh, unsigned synthetic PDF. It reads the draft, places one exact empty field on page three, verifies it was persisted, and opens guided signing for the human without generating a signing audit. Signature adoption, signed-copy finalization and real OS signing were not exercised here.
- Action Items reads the exact pending proposal, evidence quote, and review link without making a decision. Navigation confirms the requested Calendar route against the live renderer.

No tracked eval report supplied qualifying evidence. `pnpm run tool-coverage` reads the latest recorded grade results without running cases. Static claims account for all 30 demo flows (85 named actions). The only missing match was **Chrome share → inspect shared tab**. This fixture's metadata-only companion lists tabs but advertises no snapshot tool, and the shared-tab fallback is unavailable in this scope. This is a capability gap, reported separately from behavior failures. Native sharing and browser read behavior are still unverified.

The 409 uncovered executable IDs have an exact entry linked to the coverage todo. This is the initial debt ceiling. Full coverage rejects missing tests for new executable IDs and forces covered, removed, or unavailable exceptions out. Existing guard baselines and ceilings are unchanged.

## Startup timing guide comparison

The work from `origin/codex/rf-om-lessons` at `9a4c3f5d442396c69adc9deb6feefe600c184fc9` is already integrated. Its harness uses an isolated home/profile, real loopback app, headless Chromium, synthetic CLI discovery, and a metadata-only companion. It captures process-to-ready phases, browser navigation response and DOM timings, an exercised Settings control, first CLI and model visibility, plugin toggle, rescan and model selection, and first accepted Chat run. The published report includes before/after timings and explicit Settings and first-run-ID budgets.

The reference guide additionally calls for browser Paint Timing and per-request start/finish/failure accounting with explicit per-request budgets, exclusions for long-lived channels, and a slowest-ten report. The existing harness does not collect those, or directly measure navigation-to-send-ready and action-to-Add-ons-controls-ready as their own cold browser milestones. It prints diagnostics but does not persist the guide's dedicated per-request evidence artifact. Those are follow-ups, not a reason to repeat or replace the integrated timing work. No Jini changes were needed for this gate.

## Verification

- `pnpm run tool-coverage` — passed five live behavior tests and four gate/evidence tests. The catalog was identical across separate fresh runs. The final gate printed 577 catalog rows (427 executable), 18 covered, 150 unavailable, 409 grandfathered, zero failures and one separate demo capability gap.
- `DIFM_GUARD_BASE=7a5db12df277bd52f122ce569f05fcba1d0766e7 pnpm run gates` — passed. The static check printed 409 exceptions against the same 409-entry bootstrap. Both pre-wiring and final guard output reported 291 findings in scope, R1d counts of 186 / 13 / 52, and storage counts of 52 store sites and 108 schema entries with zero raw transactions or statements. Feature conformance passed for 10 workspaces and the playbook check passed for 538 fixture names.
- `pnpm run guards:fixtures` — passed, including storage, demo metadata and general negative fixtures.
- No demo-script cases, evals, journeys, headed sessions or Mac runs. The build and fixture ran in Codex Cloud with Node 24.22.3 and pinned pnpm 10.33.2. No owner profiles, signed-in engine calls, Jini edits, keychain, or safeStorage.
