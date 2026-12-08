# Refactor finish: coordinator approval, 2026-12-08

The plan `development/refactor-finish-plan-2026-12-07.md` (6867fbf9) is **approved**, with the decisions below. Every wave job reads the plan, this file and its own brief.

## Decisions on the plan's open questions

1. **Frozen canvas (13 files).** Keep the freeze. The 29 frozen rows are approved as exact exceptions: each is bound to its rule, path, key and adoption blob, with a one-line justification. That is 2.8% of rows, under the 5% cap. First try fixing the CSS resolver (`module:@excalidraw/excalidraw/index.css`). If the owner later lifts the freeze, a follow-up job pays those rows off.
2. **`apps/desktop/src/features`** does not need to be physically empty. The two logic-free frozen-path forwarding leaves (first-call `pageEntity`, page-check `isTaskBinding`/`resolveNodeDisplay`) may stay, plus the minimum host façades the plan lists. No local feature modules and no binder.
3. **Exception plumbing.** Use a separate exact-identity exception ledger (plan §Finish criteria 3), not leftover rows in the existing baselines.
4. **Deferred checks** (blanket max-params, dynamic catalog interpolation) stay out of scope.

## How the jobs land

- **Wave 1A (M0) runs alone** and pushes to `codex/refactor` after green `pnpm run gates` and `pnpm run guards:fixtures`.
- **Parallel jobs (1B, 2, 3A, 3B)** each branch from the `codex/refactor` SHA the coordinator names in their brief and push only to their own branch, `codex/rf-<job>` (e.g. `codex/rf-m1`). The coordinator merges them in order, and the serial-lease writes happen in that merge step. Parallel jobs must not commit guard snapshots, the lockfile, shared manifests, `tsconfig*`, the composition root or the parity inventories. List what those files need in the job report instead.
- **Nothing goes to `main`.** The owner approves main merges.

## Owner rules that apply to every job

- **Demo reliability is the owner's top priority** (2026-12-08). The DIFM Calendar plugin and every demo flow must keep working after each wave. Any change to `plugins/agent/difm-calendar`, chat dispatch, approvals or the command registry has to be called out in the job report.
- **Codex credits.** If credits run low, stop at a clean point, push what is green, and write where you stopped in the report.
- Don't run test suites, evals, journeys, Vitest or Playwright. Gates and `guards:*` are allowed.
- No Jini edits, no OpenCode, no keychain or safeStorage, never port 5176 or the owner's userData, no secrets and no build output in git.
