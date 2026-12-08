# Refactor finish: planning job (write-only), 2026-12-07

**Goal.** The owner wants the DIFM refactor *finished*, not ratcheted. Waves 0–4 are on main; the DIFM Calendar plugin is on `codex/refactor` (`ae381bb3`). This job writes **one plan**. It changes no product code. The coordinator approves the plan, and then the waves it describes are dispatched as separate Codex jobs.

Output: `development/refactor-finish-plan-2026-12-07.md` on `codex/refactor`. Push it, and nothing else, to `codex/refactor`.

## What "finished" means

1. **App keeps only the app.** `apps/desktop/src/main` and `apps/desktop/src/renderer` hold only the shell, composition (`main/composition/**`, `renderer/composition/**`), Electron/native host adapters, the web host, preload, and thin route adapters. All feature logic lives in a root workspace package under `features/<f>` (or in `plugins/agent/<id>` for vendor or use-case code, and removable features such as the calendar).
2. **No in-app slices left.** `apps/desktop/src/features/*` (calendar, codex-startup, command-gate, files, first-call, meeting, page-check, schedules, tasks-run) is either promoted into a root feature package, merged into an existing one, or classified as app-level with a reason.
3. **No cycles.** Zero runtime and zero type-only cycles (dependency-cruiser and the boundary edge table), including the chat bridge cycles around turn policy, the scoped registry, the Tasks host, activity and plugin/browser.
4. **Guard debt paid to zero, or justified.** All baselines go to zero: general allowances (~595–611), R1d (caught-error-use, specific-copy, reporter-copy, ~329), storage (store sites, 114 unledgered schema findings), boundary legacy edges, complexity, size and hook-injection. An entry may remain only with a one-line written justification that the coordinator approves (e.g., a generated file or a vendor shape). The target is ≤ 5% of today's total.
5. **Dependency injection everywhere.** Every feature package takes its side effects (DB, fs, network, clock, Electron, engines) through ports declared in the package and bound once in composition. No feature package imports app internals, siblings' internals, or concrete drivers.

## What the plan must contain

1. **Current numbers.** Run `pnpm run guards:prepare` (or read the baselines) at `ae381bb3` and give exact counts per guard and rule, plus the top 20 files by allowance count.
2. **File-by-file inventory.** Classify every file in `apps/desktop/src/main/**`, `apps/desktop/src/renderer/**` (outside `shell/`, `composition/`, `shared/`) and `apps/desktop/src/features/**` as one of: `app-level (stays)`, `compat stub (delete when callers move)`, or `moves → features/<f>` / `→ plugins/agent/<id>`. Each gets a one-line reason. A table is fine; group by destination.
3. **Cycle list.** Every remaining cycle, with the specific edge to cut and the port or bridge that replaces it.
4. **Debt paydown per rule.** For each guard rule, say how its entries get fixed (codemod, mechanical, or by hand), the estimated count, and which job owns it. R1d entries need real typed error handling, not suppressions.
5. **Jobs and waves.** Split the work into Codex Cloud jobs. Each job gets an exclusive write scope (no two parallel jobs touch the same file), a size, its dependencies, and its gate evidence. Order:
   1. moves and stub deletion;
   2. cycles;
   3. debt paydown per package;
   4. a final ratchet to zero, where baselines become empty files and the gates fail on any new entry.

   At most 6 jobs run in parallel per wave. Each job ends with `pnpm run gates` and `pnpm run guards:fixtures` green and writes `development/refactor-finish-<job>-report-<date>.md`.
6. **Test coverage map (write-only).** Map every page and user-facing control → its registry command → the eval scenario or journey that covers it in plain user phrasing. List the gaps. Add one job that writes the missing plain-language scenarios, the way the calendar job did. **Never run** evals, journeys, vitest or Playwright.
7. **Owner Mac checks.** For each wave, give the short list of real chat prompts to send in the app afterward.
8. **Risks.** Note what could regress: IPC and wire contracts, persisted schema names, registry IDs and parity, lazy and Vite split points, packaged asar paths and worker URLs. Also say which frozen files stay frozen.

## Hard rules (from AGENTS.md, unchanged)

- No product code changes in this job; plan only.
- Never edit Jini (`@jini-ai/*`). Report needed Jini changes in `development/`.
- Never use OpenCode, the OS keychain, or safeStorage. Never touch port 5176 or the owner's userData.
- Keep wire and persisted contracts, command IDs, and parity entries stable. A move may not reset a ratchet budget.
- Every user-facing control keeps a registry command (iron rule). Moves must not drop any.
- Don't run test suites, evals or journeys. Gates and `guards:*` are allowed.
