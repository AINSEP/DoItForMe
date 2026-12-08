# Browser control order — 2026-12-08

Base `e480c10e`. Destination `codex/rf-browser-control` only.

| Interactive engine | AINSEP in Chrome connected (before → after) | No AINSEP in Chrome connection (before → after) |
| --- | --- | --- |
| Claude Code | AINSEP catalog, Claude blocked → AINSEP catalog, Claude still blocked | AINSEP-only guidance, no working browser → Claude in Chrome if enabled and supported by the installed CLI, otherwise none |
| Codex | AINSEP catalog → AINSEP catalog | AINSEP-only guidance, no working browser → existing DIFM Chrome companion when the owner has shared an eligible tab, otherwise none |
| Antigravity (agy) | AINSEP catalog → AINSEP catalog | AINSEP-only guidance, no working browser → none |
| Fast API and other non-browser scopes | No live browser → no live browser | No live browser → no live browser |

An installed AINSEP companion is not a connection. The host looks for Chrome, Chromium, or Chrome for Testing in the live AINSEP inventory. Guided assistance stays on the selected provider for the turn, including on loss of availability. The user can reconnect and start another turn. Claude's CLI capability and DIFM preference can be queried before launch. The Anthropic extension connects through Claude Code itself. If it is disconnected, the selected turn asks the user to connect it with `/chrome`. Codex uses the existing DIFM tab companion on its supported platforms, through the scoped Jini bridge. It does not require a new third-party MCP configuration.

Settings → How the AI can act now shows the saved Claude in Chrome preference. It defaults on outside evals, preserves prior saved choices, and applies to future turns. Chat uses the same registry command, `action.settings`, with `{"action":"chromeIntegration","enabled":false}` to turn it off or `{"action":"state"}` to read it. The browser-tab setting can also manage the Codex companion, but the owner still has to share and approve the tab in Chrome. Consequential actions retain inline reviews and sensitive steps retain browser handoff. The isolated eval still uses its own browser and fixture origin. `evals/run.mjs`, WebFetch/WebSearch, Read/Glob/Grep and Computer restrictions are unchanged.

## Files changed

- `packages/contracts/src/browser-control.ts` and `index.ts` define and export the one resolver and the shared Claude tool switches. `action-modes.ts` and `browser-provider.ts` expose the preference and tab-availability contracts.
- `features/chat/src/core/engine-policy.ts`, `features/tasks/src/tools/run-host.ts`, and desktop `desktop-agent-turn-policy.ts` keep launch options consistent with the selected browser or the absence of an interactive browser. Desktop `desktop-browser-policy.ts`, `desktop-chat-main.ts`, and `ainsep/service.ts` supply live availability, scoped catalog exposure and guidance.
- Desktop `browser-tab/wiring.ts` and `commands/mcp.ts`, `features/secrets-vault/src/tools/login-commands.ts`, and the `plugins/agent/browser-tab` bridge, provider and manifest keep shared tab access, reviews and saved-login fills on the selected route.
- `features/extensions` action-mode store, runtime, registry, scope and settings UI share the stored preference. `development/parity/route-tool-parity.json` maps the IPC action to the existing registry command. Browser guidance in the `computer-and-browser` plugin and watch playbook matches the per-turn selection.
- `development/scripts/check-turn-one-tools.mts` checks the order, single attachment and eval isolation in memory without changing the 24-schema ceiling.

## Verification

- `DIFM_GUARD_BASE=e480c10e pnpm run guards:fixtures` passed.
- `DIFM_GUARD_BASE=e480c10e pnpm run gates` passed. Parity classified 695 routes and IPC actions with zero errors. Turn-one schemas were 21/24 on Claude and 22/24 on Codex and Antigravity. Desktop and web builds, guards and the playbook fixture gate passed.
- No automated tests, evals, journeys, Playwright runs or live extension checks were run. No guard ceilings were raised.

## Jini handoff

Pinned `@jini-ai/agent-runtime@0.7.8` does not export `resolveBrowserControl`. When it ships, replace the local function in `packages/contracts/src/browser-control.ts` with the published resolver at the import in `desktop-browser-policy.ts`. The four inputs and four outcomes already match. Keep the DIFM availability probes, per-turn scope, eval bypass and settings wiring.
