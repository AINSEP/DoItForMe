# Audio request INTERNAL_ERROR near window close, branch codex/rf-audio-ipc

`ipc.difm.audio.request` returned INTERNAL_ERROR twice in the refactor desktop app on 2026-12-07, both near window close. Find whether this is harmless shutdown noise or a real bug (lost recording, dangling stream, unhandled rejection, a handler called after teardown).

1. Trace the handler, the Meetings/recording owner (merged from M4) and the shutdown order.
2. Write a failing test that reproduces the error by closing or tearing down mid-request.
3. Fix it so a request during shutdown gets a typed, expected cancellation (no INTERNAL_ERROR), and so no recording data is lost. If it is real data loss, say so plainly.

Report: `development/audio-ipc-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=542a429859d44b80229a9b0820f9c331cae8f2be pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only your own branch. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
