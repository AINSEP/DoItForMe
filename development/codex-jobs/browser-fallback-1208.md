# Job: Playwright built-in browser as the last-resort browser fallback (2026-12-08)

Owner's rule (corrected 2026-12-06, shared by all apps): browser control is an ordered fallback, NEVER "AINSEP only":
1. AINSEP in the person's everyday Chrome (when connected).
2. Claude in Chrome, when the engine is Claude.
3. The ChatGPT/Codex browser extension, when the engine is Codex.
4. **Playwright with the built-in browser, as the last resort** when none of the above is available.
The earlier "AINSEP only" relay was wrong. Do not remove the Playwright/Docker Chromium tools.

This stacks on `codex/rf-browser-control` (steps 1–3). **Start:** if `origin/codex/rf-browser-control` has `development/browser-control-order-report-2026-12-08.md`, rebase this branch onto it. If it doesn't, stop and report "waiting on rf-browser-control". Branch: `codex/rf-browser-fallback`. Push only this branch.

## Work
- Find every place on the base that strips, disallows or never attaches the Playwright / built-in browser tools for in-app AI turns (engine policy in `features/chat/src/core/engine-policy.ts`, `apps/desktop/src/main/task-runner-host.ts`, action-mode store, `browserRunGuidance()`, turn-one tool checks). List them in the report with file:line.
- Add step 4 to the same resolver: still exactly ONE browser tool server per turn, chosen by the order. Playwright is attached only when steps 1–3 are all unavailable. It uses DIFM's own built-in browser with a temp profile, never the owner's Chrome profile or userData.
- `browserRunGuidance()` states the full four-step order, and when on step 4 tells the user that connecting AINSEP gives the AI their real Chrome.
- The AI must be able to say which browser path is active and why (a read/context command plus a parity entry). This is the iron rule.
- Failing-then-passing unit tests for the resolver: all four steps, plus "nothing at all" (explicit unavailable result, no silent no-op), for both Claude and Codex engines.
- Update `development/scripts/check-turn-one-tools.mts` to assert the four-step rule.
- Evals keep their isolated eval browser; don't weaken it.

Report: `development/browser-fallback-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=<the rf-browser-control tip you rebase onto> pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only your own branch. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
