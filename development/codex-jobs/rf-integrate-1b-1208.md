# Job: integrate Wave 1B part 1 into codex/refactor (2026-12-08)

Coordinator brief. Base: `codex/refactor` at the commit containing this file.

## Do
1. Merge, in this order, each with `git merge --no-ff`:
   `origin/codex/rf-m1`, `rf-m2`, `rf-m3`, `rf-m4`, then `rf-demo-script`, `rf-demo-gate`.
2. After each Mx merge, apply that job's "Serial-lease changes for the coordinator" section from
   `development/refactor-finish-mN-report-2026-12-08.md` (lockfile importers, app entry points,
   storage bootstrap, guard snapshots, parity/channel/preload hunks). Re-derive hunks against the
   merged tree when they no longer apply cleanly; never raise a ceiling, add an allowance, rekey,
   or recapture a baseline to make things pass. Guard counts may only go down.
3. Resolve conflicts by keeping both jobs' intent. The 13 frozen canvas files stay byte-identical.
4. Run `DIFM_GUARD_BASE=985687bacac9a6285a5ba5ff2721e40a619450d1 pnpm run gates` and
   `pnpm run guards:fixtures` after every step (the 6 merges). Stop at the first step you cannot make
   green and report it.
5. The demo coverage gate: wire `node development/demo-coverage/check.mjs` into `pnpm run gates`
   only if its report says it passes on the merged tree; otherwise leave it unwired and say why.
6. Push to `codex/refactor` only. Never touch `main`.

## Don't
- Don't merge `rf-m5` or `rf-m6` (still running).
- Don't run tests, evals, journeys, Vitest, Playwright, or the demo-script cases.
- Don't edit Jini (`@jini-ai/*`), use the OS keychain/safeStorage, or touch port 5176.
- Don't commit build output or secrets.

## Report
`development/refactor-finish-integrate-1b-report-2026-12-08.md`: per step the merge sha, the lease
hunks applied, any conflicts and how they were resolved, gates result, and the guard counts
(general / R1d / storage) after each step. Final counts versus 587 / 329 / 114.
