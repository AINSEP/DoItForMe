# Merge main into codex/refactor (overnight, 2026-12-06)

Goal: bring main's 18 commits that the refactor branch lacks (merge-base 7391a9ae → main 92c56c21) into `codex/refactor`. They include the AINSEP evals work, the stricter `desktop-agent-turn-policy.ts` (`browserHandoffGuidance`, approval needed before consequential actions), sample designs in Studio Design and the AINSEP eval scenarios.

Rules: AGENTS.md plus `development/codex-jobs/wave2-cloud-overrides.md` (gates, ratchets down only, no test suites, push rules).

1. `git fetch origin main codex/refactor`, check out `codex/refactor`, then `git merge origin/main` (a real merge commit, not a rebase).
2. Resolve conflicts by keeping the refactor's structure (feature packages, five layers, one registry) and porting main's behavior into it. When a main file moved into a feature package, apply main's change to the new location. Never drop main's safety-policy changes.
3. Every new main command keeps its registry entry and parity entry.
4. Run both gates with `DIFM_GUARD_BASE=bc7baabc`. Ratchets only go down. If main's code adds findings, fix them rather than raise an allowance.
5. Write `development/refactor-merge-main-report-2026-12-06.md`: the conflicts and how you resolved each, gate results, and anything you weren't sure about (flag it for the owner's morning review).
6. `git pull --rebase` is not allowed for a merge commit: if the push races, fetch, merge `origin/codex/refactor` into your merge, re-run the gates and push. Never force.
