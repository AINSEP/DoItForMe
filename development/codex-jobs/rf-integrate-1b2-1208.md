# Job: integrate Wave 1B part 2 into codex/refactor (2026-12-08)

Coordinator brief. Base: `codex/refactor` after integration 1 (`rf-integrate-1b-1208.md`) landed green.

## Do
1. Merge in this order with `git merge --no-ff`: `origin/codex/rf-m5`, `origin/codex/rf-m6`, then
   `origin/codex/rf-demo-runner` (only if its report `development/demo-runner-report-2026-12-08.md` exists
   and says gates passed; otherwise skip it and say so).
2. After M5 and M6, apply that job's "Serial-lease changes" section from
   `development/refactor-finish-m5-report-2026-12-08.md` / `-m6-` against the merged tree. Re-derive hunks that
   no longer apply. Never raise a ceiling, add an allowance, rekey or recapture. Guard counts only go down.
3. Keep both sides' intent on conflicts. The 13 frozen canvas files stay byte-identical.
4. `DIFM_GUARD_BASE=985687bacac9a6285a5ba5ff2721e40a619450d1 pnpm run gates` and `pnpm run guards:fixtures`
   after every merge. Stop at the first step you can't make green and report it.
5. Push to `codex/refactor` only. Never `main`.

## Don't
Run tests, evals, journeys, Vitest, Playwright or the demo cases. Edit Jini, use OS keychain/safeStorage,
touch port 5176, commit build output or secrets.

## Report
`development/refactor-finish-integrate-1b2-report-2026-12-08.md`: per step the merge sha, lease hunks applied,
conflicts and resolutions, gates result, guard counts (general / R1d / storage) vs 587 / 329 / 114.
