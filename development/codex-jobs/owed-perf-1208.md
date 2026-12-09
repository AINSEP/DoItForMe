# Owed to the owner, part B: desktop freeze, Codex per-message startup, dev live reload (branch codex/owed-perf)

Start from `codex/owed-perf`, cut from `codex/refactor` at `f2b33165`. Source: `development/owner-request-audit-final-2026-12-08.md`, "Still owed".

1. **#112 Desktop freeze (chat and then the whole app looked frozen):** find the likely causes in the code: synchronous SQLite or file I/O on the main process, large IPC payloads, unbounded renderer re-renders during streaming, long JSON parses, or awaits on a slow engine in the UI path. Rank them with file:line evidence. Fix the top causes. Add a deterministic main-process stall watchdog: log any event-loop block over 200 ms, with the operation name, to the diagnostics log. Add a test that a streaming turn with 2,000 events keeps the main loop responsive.
2. **#110 Codex per-message startup, about 50 s:** verify whether every chat message starts a new Codex process or session, or resumes one. Use a fake codex binary, not a real login. Make follow-up messages resume the existing session or process, and prove it with a deterministic test that counts spawns across 3 messages. Report the measured overhead per turn with the fake binary.
3. **#107 Dev live reload:** `pnpm run dev` should hot-reload the renderer, and restart the Electron main process on main-process changes. Document it in the README dev section. Verify browser mode on its own port, never 5176.

Report: `development/owed-perf-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=f2b33165 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/owed-perf. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
