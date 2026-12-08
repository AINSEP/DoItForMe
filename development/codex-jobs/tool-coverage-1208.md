# Every-tool behavior coverage gate (from Open Marketing), branch codex/rf-tool-coverage

The owner wants what Open Marketing has: every tool the AI can call must have a passing behavior check, or sit on an exceptions list that can only shrink. OM's reference files are in `development/codex-jobs/tool-coverage-ref/`: `guide.md`, `om-gate.mjs` and `om-report.mjs`. OM's numbers: 225 executable tools, 25 covered, 200 grandfathered, 0 failures.

Start from the latest `origin/codex/refactor`. If integration 2 (M5/M6) has pushed by the time you start, rebase onto it, because M5 moves the Chat/Extensions/engine tool catalog.

1. **Catalog:** in a fresh, isolated fixture (synthetic engine, throwaway data dir, default bundled plugins loaded), list the live, unpaginated MCP/registry tool catalog the AI sees as `[{name, available}]`. Include plugin tools and callable skill loaders. Listing must not call a handler, reach a vendor or read credentials.
2. **Evidence:** tool IDs are covered only by passing tests that assert a concrete result or durable receipt (Vitest integration tests, and demo/eval cases recorded as passing). Merely discovering or mentioning a tool does not count. Add a small test-side recorder that writes `covered-tools.json` only for passing assertions.
3. **Gate:** copy `om-gate.mjs` to `development/tool-coverage/gate.mjs` and adapt it. Add `allowlist.json` (one todo reference per exception), shrink-only against the base: additions are rejected, and stale or newly covered exceptions must be removed. Also add capability claims for the 30 demo-script flows (`evals/scenarios/demo-script-*.json`), printing missing matches separately.
4. **Wiring:** DIFM CI does not run tests, so do not add tests to CI. Add `pnpm run tool-coverage`: it builds the catalog, joins it with the latest evidence, and runs the gate. Run it here in Codex Cloud. Put the static shrink-only allowlist check into `pnpm run gates`.
5. Write real behavior tests for the ~10 tools the demo script depends on most (calendar create/move/trash, office edit/export, signing, inbox, agenda reads, navigation.open), so the covered count starts above zero.

Also read `startup-timing-guide.md`. Compare it with what codex/rf-om-lessons already built, and note any gap in the report. Don't redo that work.

Report: `development/tool-coverage-report-2026-12-08.md`, with catalog / covered / unavailable / grandfathered / failures counts.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=<the base you start from> pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only your own branch. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
