> **Codex Cloud run.** Open a PR against `main` when done. No product code changes. No `npm test`/vitest/e2e/evals.

# Job: find what is stale (branches and the work list)
1. For every item in development/codex-jobs/program-2026-12-05.md: done, partly done or open on current main, with file:line evidence. Name what is left for partial ones.
2. For every remote branch other than main: merged or superseded (safe to delete), or holding unmerged work (what, and whether it is worth keeping). Check with patch equivalence, not just ancestry. Delete nothing.
3. Check open GitHub issues; say which can close.
4. Propose follow-up jobs in non-overlapping file areas, in run order.
Output: development/audit-stale-2026-12-05.md.
