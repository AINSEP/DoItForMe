# Wave 2 · C3 cycle cut (M), branch codex/rf-c3

Start from `codex/rf-c3`, cut from `codex/refactor` at `70849242`. That base has M7, the stub sweep, merged: 188 stubs gone, plus the CI guard-fixture fix. C1, C2 and C3 run in parallel on separate branches, so stay strictly inside your scope.

Do row C3 of `development/refactor-finish-plan-2026-12-07.md` §2, using the "Cycles · cut set and replacements" table and Appendix B.

**Scope:** C3: `packages/editor/**` only, cuts C3.1 (EditorTranslate type leaf) and C3.2 (ToolMenu/ToolButton/MenuAction leaf). If an external caller edit is unavoidable, list it in the report rather than editing outside scope.

**Proof required:** Both editor-kernel strongly connected components are gone (C3: 4 → 0, and the `boundary/runtime-cycle` row 2 → 0). The public barrel exports are byte-for-byte the same names, including the formatting, image and comments exports.

- Every cut uses the replacement the plan names, or an equivalent you prove. A new port must not itself close a cycle. After your change, rescan the full graph and show that dependency-cruiser reports zero cycles in your component.
- No behavior changes and no new package cycles. The 13 frozen canvas files stay byte-identical against `6df26648`.
- After each logical step, run gates, guards:fixtures and `pnpm test`, then commit.

## End state
- `pnpm test` passes in full (59/59 or more).
- `xvfb-run -a pnpm run tool-coverage` shows 0 grandfathered and 0 failures.
- `pnpm run gates` and `pnpm run guards:fixtures` pass. Guard counts (general / R1d / storage, currently 266 / 251 / 108) stay the same or go down.
- Parity stays at 695 with 0 errors.
- The cycle counts for your rows drop to 0.

Write the report to `development/refactor-c3-report-2026-12-08.md`. Include a step table (commit, cut, edges removed, gates, tests, guard counts), the cycle proof, and anything you left with its reason.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=70849242 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/rf-c3. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
