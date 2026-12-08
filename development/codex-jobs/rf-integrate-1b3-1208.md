# Wave 1B integration part 3 (fixes on top of M1–M6), branch codex/refactor

Start from `origin/codex/refactor` at `7a5db12d` (M1–M6, demo runner and OM lessons merged; general 291, R1d 251, storage 108). Merge these, in order, each with `git merge --no-ff`, running gates + guards:fixtures after each step and recording the counts:

1. `origin/codex/rf-calendar-time` (`100cee7b`, fix `d8405b99`): workspace clock in the chat turn, wall-clock Calendar inputs, duration-preserving moves, explicit unavailable result, reload-scope restore. Was cut from `542a4298`, before M5/M6. M5 moved Chat/engine code, so re-home any hunk in `features/chat/src/core/turn-prompt.ts` or `apps/desktop/src/renderer/assistant-*.ts` to its post-M5 owner. Keep both tests passing: `TZ=America/Los_Angeles` and `TZ=Europe/Berlin` `node --conditions=@difm/source --import tsx --test apps/desktop/src/main/calendar-time.test.ts apps/desktop/src/renderer/assistant-reload.test.ts` (paths may move with the merge).
2. `origin/codex/rf-audio-ipc` (`2cf56894`, fix `f395c750`): typed cancellation for voice IPC at shutdown, Meetings flush before close. Keep `audio.test.ts` and `meeting-shutdown.test.ts` passing.
3. `origin/codex/rf-ui-guards` (`3336e577`, impl `69dfdc91`): the UI guard upgrades. Snapshots may only shrink. Resolve snapshot conflicts with exact row deletions, never additions.
4. Only if `origin/codex/rf-tool-coverage` has a report `development/tool-coverage-report-2026-12-08.md` showing gates passed when you start: merge it last. Otherwise skip it and say so.

Run the named regression tests after the merges, in this sandbox. Conflicts: keep both sides' intent. Never drop a test or weaken an assertion. Verify the 13 frozen canvas files are byte-identical.

Push `codex/refactor` only. Report: `development/refactor-finish-integrate-1b3-report-2026-12-08.md`, with the step table (merge sha, gates, guard fixtures, general / R1d / storage) and test output.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=985687bacac9a6285a5ba5ff2721e40a619450d1 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/refactor. Never push main.
- Report: what you ran, before/after output, shas, anything left.
