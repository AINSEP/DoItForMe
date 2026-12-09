# Restore lost rationale comments (branch codex/restore-rationale)

Start from `codex/restore-rationale`, cut from `codex/refactor` at `8f5490a3`.

**Why:** with the trusted base `70849242`, the strict general guard reports nine inherited `why/lost-rationale` findings, and CI on the main merge 74662297 failed on them. They come from the command-surface migration and the navigation merge: `apps/desktop/src/main/commands/mcp.ts`, `navigation.ts`, `tool-errors.ts`, `evals/lib/demo-fixture.mjs`, `evals/run.mjs`, `packages/comma…`. See `development/refactor-c3-report-2026-12-08.md` for the full list.

**For each finding:**
- If the reason is still true for the current code, put the rationale back next to the code it explains, updated to the new names (search_tools / describe_tool / run_command instead of search_commands / describe_command / invoke).
- If the code it explained is gone, retire it the way the guard documents for retired rationale. Never raise allowances or edit the guard.

**Done when:** `DIFM_GUARD_BASE=70849242 pnpm run gates` passes with zero lost-rationale findings, and `pnpm run guards:fixtures` and `pnpm test` pass. Also look at the flaky tool-coverage test "Recording captures only a synthetic stream…" (CI run 48208651950) and the SQLite lock at the Sheets fixture seed write in `behavior-c.test.mjs`. Make both deterministic if the cause is clear.

Report: `development/restore-rationale-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=8f5490a3 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/restore-rationale. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
