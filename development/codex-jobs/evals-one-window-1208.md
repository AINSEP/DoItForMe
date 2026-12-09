# Evals: one browser window for headed runs, branch codex/evals-one-window

Start from `codex/evals-one-window`, cut from `codex/refactor` at `70849242`.

The owner watches the headed AI demo suite (`pnpm run evals --suite demo --engine codex --judge codex --headed`) on the Mac. Today `evals/run.mjs` opens a new browser context, which means a new window, for every case (around line 193) and closes it after (lines ~535 and ~620). The window keeps disappearing and reappearing, so it's hard to watch. The owner asked: run it all the way through without closing the browser each time.

1. With `--headed`, keep ONE context and page for the whole run. Between cases, navigate that same page to the next case's app host. Before each case, reset per-case isolation: clear cookies, permissions, localStorage, sessionStorage, IndexedDB, Cache Storage and service workers for the app origin. Assert the page starts each case on a clean origin, as fresh as a new context.
2. Cases that need their own context, such as video capture or AINSEP/extension cases, keep today's behavior. List them in the report.
3. Headless runs (`--cloud-fixture` and CI) are unchanged.
4. Add `--new-window-per-case` to restore the old behavior.
5. Prove case isolation: run 3 demo cases back to back in a single window with `--cloud-fixture`-style fixtures where possible, and show no state leaks from case 1 into case 2 or 3. Don't run real engine cases. You can't log in to an engine; the owner runs those.

Also check two problems the owner's real run hit at main 2279ab1d. Don't fix app code; report the cause with file:line:
- calendar-main/dock: `page.evaluate: The action received invalid input` from browser-rpc decodeResponse at setup.
- docs-main/dock: `Invalid fixture baseline: capture:doc-decoys Expected at least 2 rows, got 0`.
If the cause is in the eval fixtures or setup rather than the app, fix it here.

Gates, guards:fixtures and `pnpm test` must still pass. Write the report to `development/evals-one-window-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=70849242 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/evals-one-window. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
