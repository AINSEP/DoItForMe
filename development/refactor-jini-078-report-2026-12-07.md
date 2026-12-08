# Jini 0.7.8 upgrade — 2026-12-07

Started from `origin/codex/refactor` at `530d95e9`. No Jini source or package was edited. No files moved and all 13 frozen canvas files remain byte-identical.

## Dependencies and host changes

- Updated the original 22 direct Jini packages to exact `0.7.8` pins and regenerated `pnpm-lock.yaml` with the repo's pinned pnpm 10.33.2 on Node 24.22.3. Frozen lockfile verification passed. The upgrade adds the published `@jini-ai/canvas@0.7.8` for Desktop and Documents. All 94 Jini dependency entries, 23 unique direct packages and 24 unique resolved packages, including transitive `@jini-ai/http-kit`, are on 0.7.8.
- Reproduced npm ERESOLVE with Excalidraw 0.18.1 and React 19.3.1. The pnpm override changes only the `@excalidraw/excalidraw@0.18.1 → @radix-ui/react-tabs@1.0.2` edge to 1.1.0, the first stable Tabs minor that accepts React 19. The scoped override comment calls for removal when Jini 0.7.9 lands. Excalidraw itself stays on 0.18.1. pnpm resolves Jini UI's separate Radix Slot peer without a global Radix override.
- The new canvas package owns the moved exports. Design and Slides use `@jini-ai/canvas/annotation-canvas`. A renderer-only Vite and TypeScript shim maps the frozen SketchEditor imports to the published Excalidraw adapter and sketch-editor types. The shim re-exports public APIs and contains no vendored implementation.
- Jini's widened fenced outbox completion type includes `cancelled`. The DIFM SQLite adapter rejects it as a completion transition, matching Jini's leased/dispatching rules. The separately controlled cancellation path is not exposed by DIFM's worker and no storage schema changed. An in-memory SQLite check rejected cancellation at both fences and still completed delivery.
- The DIFM-built HTTP MCP listener sets `runManagement` and `agentList`. Stdio inherits the daemon defaults. The active-context helper now reads the authenticated run's existing page and record reference, so Jini 0.7.8's opt-in route does not drop that tool. Component discovery remains conditional on a mounted component catalog. The full-capability gate asserts the exact 0.7.6 bridge tool list, including component discovery, relay where supported, and result paging.
- Updated both diagnostic version stamps to 0.7.8. No application dependency was added for the unused Express, saved-request schema, or admin email-editor paths.

## Verification

- After `git pull --rebase origin codex/refactor`, ran both `pnpm run gates` and `pnpm run guards:fixtures` with `DIFM_GUARD_BASE=bc7baabc`. Both passed.
- Route and transport parity passed with 683 routes/IPC actions, zero classification errors, 404 visible command/bridge IDs, and 132 UI-only IDs. Turn-one schemas matched 0.7.6 at 21/24 for Claude Code and 22/24 for Codex and Antigravity. Authenticated loopback MCP discovery listed the run/agent tools and returned 13 bridge tools with component discovery enabled, or 11 without it. Real signed-in engines were not exercised.
- Ratchets did not move in this upgrade. Branch-head to final counts were 614 → 614 primary findings and 343 → 343 error findings (256 generic catches, 14 specific-copy findings, 73 reporter-copy findings). Storage stayed at 57 store sites, 118 unledgered schema findings, zero raw transaction sites and zero raw transaction statements. No allowances, exemptions, guard rules or frozen files changed.
- The emitted loopback browser host opened a disposable profile on port 53678. Design board create/read, synthetic rectangle persistence, missing-auth rejection, and Vite resolution of the sketch shim and annotation module passed. The Playwright-bundled Chromium download returned Cloud HTTP 403, so the interactive draw check is still pending.
- No suites, evals, or journeys ran. No existing app profile was used.

## Owner Mac checks

Use a disposable profile and a free browser port other than 5176. On staged Mac Electron, open Studio → Design, create a board, choose **Edit by hand**, draw a rectangle, and reload the board to verify it persists. Open a sample screen's markup overlay and an HTML Slides deck's **Mark up slide** overlay. Draw a mark, save it, and verify the markup is available to chat.

Repeat the prompts in full Chat and the docked assistant where applicable.

- “Open Studio Design, create a board named Jini Upgrade Check, add a box at x 80 and y 80 that is 200 by 120, and report what is on the board.”
- “Read the marked-up image for this screen and describe the change I marked. Do not change the screen.”
- “Read the saved markup for the selected slide and tell me what it highlights. Do not edit the deck.”
- “List the available agents and tell me which run-management tools you can see. Do not start or cancel a run.”

## For tovu-04

- **Excalidraw peer compatibility.** Excalidraw 0.18.1 permits React 19 but pins Radix Tabs 1.0.2, whose peer range stops at React 18. npm then also tries to share older Radix Slot with Jini UI's `^1.3.3` peer when it is not explicitly resolved. The host changed only the failing Tabs edge and kept pnpm's separate peer resolution. Recheck and remove the override at 0.7.9.
- **Published API move.** The 0.7.8 UI exports no longer include `./sketch-editor` or the annotation exports under `./renderers`. Both replacements were available in the published canvas package despite the Wave 4 brief's earlier availability note. Document the migration from the old entry points. DIFM's temporary renderer shim keeps frozen imports unchanged until the canvas host migration.
- **Known package defects not exercised by DIFM.** The 0.7.8 http-kit Express entry imports undeclared `express`. The saved-requests entry of integrations imports undeclared `@cfworker/json-schema`. The admin email screen CSS is not in its dist. No DIFM dependency or shim was added for these paths.
- **Nonblocking peer metadata.** The existing `parse5@7.3.0` peers in platform and diagnostics still warn against the app's 8.0.1. Canvas additionally advertises `html2canvas-pro@^1.6.1` and the app uses 2.6.6, but DIFM does not import Canvas's browser-capture adapter in this upgrade.
