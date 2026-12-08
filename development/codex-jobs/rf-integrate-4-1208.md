# Integration 4: browser order, CI gate with full tests, and all 409 coverage exceptions paid, branch codex/refactor

Start from `origin/codex/refactor` at `e22cd934` (Wave 1B part 3). Merge each of these in order with `git merge --no-ff`. After each one, run gates and guards:fixtures and record the counts:

1. `origin/codex/rf-browser-control` (`d0f70fc3`): AINSEP, then Claude in Chrome, then Codex Chrome.
2. `origin/codex/rf-browser-fallback` (`fc412ef8`): Playwright as the last resort, plus `browser.control_status`. It is already rebased on step 1.
3. `origin/codex/rf-ci-gate` (`eeab8859`): this includes `rf-tool-coverage` 910aa887 and `.github/workflows/ci.yml`.
4. `origin/codex/rf-cov-a` through `origin/codex/rf-cov-g`, in order:

   | Group | Branch tip |
   | --- | --- |
   | a | `45639b7a` |
   | b | `ba8d42f9` |
   | c | `35c43104` |
   | d | `45a6dbee` |
   | e | `1bae5469` |
   | f | `7c6eb4db` |
   | g | `b8fc84f5` |

   Each group deleted its own lines from `development/tool-coverage/allowlist.json`. Resolve allowlist conflicts as the union of deletions: never re-add a line, and keep the JSON valid. Each group also edited `run.mjs` the same way, to glob `behavior*.test.mjs` and merge per-file evidence. Keep one correct version that discovers every group's file. Groups b and g removed dead tools. Keep those removals and their parity deletions.

## Owner requirement: CI with full tests
The owner wants CI/CD gates with full tests. Add a third job, `test`, to `.github/workflows/ci.yml`. It uses the same setup-ci action and runs `pnpm test` (the full deterministic unit and integration suite), with `xvfb-run -a` if needed. Run `pnpm test` here first. If anything fails, fix the code with a failing-test-first fix. Never skip, delete, quarantine or weaken a test. If a test truly needs a real engine login, the network or a Mac, keep it running in CI by moving it behind an explicit opt-in env var. List each one in the report with its reason. Update `development/ci.md` so branch protection requires all three checks: `gates`, `tool-coverage` and `test`.

## End state to verify
- `xvfb-run -a pnpm run tool-coverage`: grandfathered **0**, failures 0, and every executable tool covered. If any exception survives, cover it in this job with a real outcome assertion plus a decoy, the same way the group briefs did. The allowlist should end empty (`{}` or `[]`, whichever the checker accepts).
- `pnpm test`, `pnpm run gates` and `pnpm run guards:fixtures` all pass.
- Run `actionlint` on the workflow.
- The 13 frozen canvas files are byte-identical.

Push `codex/refactor` only. Write the report to `development/refactor-integrate-4-report-2026-12-08.md`. Include:
- the step table: merge sha, gates, guard fixtures, general / R1d / storage, and coverage covered / grandfathered;
- the final `pnpm test` totals;
- anything you fixed.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=e22cd934 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/refactor. Never push main.
- Report: what you ran, before/after output, shas, anything left.
