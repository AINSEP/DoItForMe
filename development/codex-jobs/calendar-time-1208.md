# Calendar wrong-time fix (#1 demo risk), branch codex/rf-calendar-time

In a job interview, "add this to my calendar" in chat saved the local Calendar event at the wrong time or not at all, and the Google fallback failed too. Read `development/demo-audit-2026-12-08.md` (risk 1, near line 236), `development/refactor-local-calendar-report-2026-12-07.md`, `evals/scenarios/demo-script-01-calendar.json` and `evals/scenarios/calendar-plain-chat.json`.

1. Failing NON-model tests first: drive the same `calendar.create` / move path the AI tool uses, under `TZ=America/Los_Angeles` and one other zone. Cover a DST edge, all-day, and a move that keeps duration. Assert stored start AND end, and the rendered local detail. Prove the absent-plugin case returns an explicit unavailable result with no To-do or Google substitute.
2. Fix the root cause. Record failing-then-passing output.
3. Check "[Jenzi] assistant loses its scope after reload" in the private lessons tracker (agents on the owner’s machine have its path) against DIFM: after a page reload, the selected app/item/page scope must still reach the next assistant turn's context. Failing test then fix, or Not affected with the exact reason (file:line).

Report: `development/calendar-time-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=542a429859d44b80229a9b0820f9c331cae8f2be pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only your own branch. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
