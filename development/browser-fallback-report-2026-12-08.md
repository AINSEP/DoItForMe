# Browser fallback — 2026-12-08

Started at `91010f44fa63d61ad64dfd3b3362e8e7df14ecd9` on `codex/rf-browser-fallback`. Verified the prerequisite report and rebased onto `codex/rf-browser-control` at `d0f70fc3d1d8c2072db44776d2a26e3c6bc1d754`. The rebased brief is `15429430`. Implementation and tests are in `2c406067c172ccc1fdbc184523a902c6eff09fbd`. The only push destination is `codex/rf-browser-fallback`.

## Where the rebased code omitted the built-in browser

Line numbers refer to `d0f70fc3`.

| Base location | What it did before this change |
| --- | --- |
| `packages/contracts/src/browser-control.ts:1–12` | The resolver had no Playwright outcome or availability input. It returned `none` after the connected Chrome and engine-specific checks. |
| `apps/desktop/src/main/desktop-browser-policy.ts:4–28,34–52` | Neither the availability adapter nor `browserRunGuidance()` knew about the built-in browser. The user was told there was no browser after the earlier providers failed. |
| `features/chat/src/core/engine-policy.ts:23–43` | Scoped chat disabled user MCP and settings for Claude and Codex. Claude only allowed the application bridge and, in evals, the separate fixture MCP. No Playwright MCP was attached through engine policy. These boundaries are unchanged. |
| `apps/desktop/src/main/task-runner-host.ts:1–8`, `features/tasks/src/tools/run-host.ts:8–34,66–83`, and `apps/desktop/src/main/desktop-agent-turn-policy.ts:302–318` | Task, text and other out-of-scope turns used their restricted tool sets without an interactive browser. Interactive planning delegated to the three-provider resolver and skipped it in evals. These run boundaries are unchanged. |
| `apps/desktop/src/main/desktop-chat-main.ts:95–102,109–132,143–146,163–165` and `apps/desktop/src/main/ainsep/service.ts:82–89,122–126` | The desktop filtered `tab.*` to eligible Codex runs and knew only the three earlier availability probes. The other browser catalog was AINSEP’s, scoped to its selected turn or injected separately for an eval. |
| `apps/desktop/src/main/commands/mcp.ts:93–96`, `apps/desktop/src/main/browser-tab/wiring.ts:97–128,137–169`, and `features/extensions/src/adapters/browser-tab/selection.ts:29–39` | Command discovery, authorization and dispatch allowed `tab.*` only for the selected, eligible shared Chrome tab. There was no built-in provider or browser cleanup at the end of a turn. |
| `features/extensions/src/adapters/action-modes/store.ts:5,25–38,55–58`, `features/extensions/src/adapters/action-modes/router.ts:76–80,96–108`, and `features/extensions/src/tools/action-modes.ts:35–38` | Browser-tab settings applied to shared Chrome, the store retired the old isolated-browser preferences and grants, and the router could only propose the shared tab. The new fallback is run-scoped and does not restore the old runtime or its stored grants. |
| `development/scripts/check-turn-one-tools.mts:16,29–54,56–74` and `plugins/agent/browser-tab/plugin.json:23` | The gate expected no browser after the engine-specific step, and plugin guidance described `tab.*` as shared-Chrome-only. |

## Result

The single resolver now checks connected AINSEP, engine-eligible Claude in Chrome, engine-eligible Codex shared Chrome, then Playwright. If no path is available it returns `none`. Playwright is probed only after higher-priority paths miss and launches only when the selected provider is used. The same scoped Jini tab tools dispatch to one provider, with no new startup MCP schemas or switching within a turn. The fallback runs headless Chromium in a temporary Playwright profile. It never uses the owner's Chrome profile or DIFM userData. It reuses the companion's DOM policy, keeps form submission behind inline review, and stops at protected steps. The dedicated eval browser and fixture-origin limits are unchanged.

The read-only `browser.control_status` command and its Settings parity entry report the selected path and reason, or explicit unavailability. The guidance lists the full order and tells the user that connecting AINSEP gives the AI access to their real Chrome in a subsequent turn. No new UI control or persisted grant was added.

## Verification

- `node --test development/scripts/browser-control.test.mts` before the fix reported 6 passed and 2 failed. Claude and Codex both returned `none` instead of `playwright`. After the fix all 8 passed.
- `DIFM_TEST_CHROMIUM=/usr/bin/chromium node --test development/scripts/browser-control.test.mts development/scripts/playwright-browser.test.mjs` reported 9 passed and 0 failed. The local-only headless browser fixture exercised screenshots, stable refs, same-site navigation, decline and approve, distinct turn storage and stopping at sign-in.
- `pnpm run guards:fixtures` passed. It checked negative fixtures and demo metadata only, with no demo case launch.
- `DIFM_GUARD_BASE=d0f70fc3d1d8c2072db44776d2a26e3c6bc1d754 pnpm run gates` passed. Parity classified 695 routes and IPC actions with zero errors. Turn-one schemas stayed at Claude 21/24, Codex 22/24, and Antigravity 22/24. Desktop and web builds, feature conformance, guards, and the playbook fixture check passed. Both built resource bundles export the shared and built-in providers. No guard ceilings, allowances, or baselines changed.

## Remaining scope

The built-in provider needs Playwright Chromium installed for DIFM, or a Chromium executable supplied by the host with the existing `DIFM_CHROMIUM_PATH` override. The Cloud download returned HTTP 403 for the Playwright CDN. The headless fixture used the container's Chromium 156 instead. No headed runs, Mac checks, demo cases, evals, journeys, or live extension and engine-account tests were run. The base's Claude CLI capability and preference probe still cannot independently check whether the extension is connected inside Claude Code.

No Jini changes were needed. The local resolver can be replaced when Jini publishes the same five outcomes, including Playwright and explicit unavailability, without changing DIFM’s availability probes or per-turn scope.
