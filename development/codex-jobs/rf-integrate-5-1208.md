# Integration 5: the 5 cloud demo bug fixes, branch codex/refactor

Start from `origin/codex/refactor` at 560e0696 (integration 4: browser order, CI with gates + tool-coverage + test, 0 coverage exceptions). Merge `origin/codex/rf-demo-bugs` (`6f97c0d8`) with `git merge --no-ff`. That branch carries the cloud demo run's fixture and recording fixes (`bc9c57be`), the 5 bug fixes and `pnpm run test:demo-regressions`.

Conflicts to expect:
- Integration 4 repaired the 13 pre-existing desktop test failures. Keep its fixes.
- Keep demo-bugs' `test` script change, so `pnpm test` runs the desktop suite plus `test:demo-regressions`.
- `schedule.retryDelivery` became an AI command. It needs a live behavior check in `development/tool-coverage/` with a decoy, so coverage stays at 0 exceptions with the new tool counted.
- Group b/c/d edits in schedules.ts, PDF access and views embedded-tools may overlap with these fixes. Keep both sides' intent.

## End state
- `pnpm test` passes in full: the desktop suite plus all 7 demo regressions.
- `xvfb-run -a pnpm run tool-coverage` shows 0 grandfathered and 0 failures.
- `pnpm run gates` and `pnpm run guards:fixtures` pass.
- The 13 frozen canvas files are byte-identical.

Push `codex/refactor` only. Write the report to `development/refactor-integrate-5-report-2026-12-08.md`, with the merge sha, test totals, coverage totals and the guard counts.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_560e0696=560e0696 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/refactor. Never push main.
- Report: what you ran, before/after output, shas, anything left.
