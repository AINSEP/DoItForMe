# Auto agent-plugins, pass 2: merge, Jini design plugins, Using strip (2026-12-02)

Branch `claude/auto-plugins` (worktree `DoItForMe-autoplug`). Not pushed. No automated test suites were run.

## What I ran
- `git merge origin/main` (28 commits). There were 4 conflicts: `chat-ipc.ts`, `commands/mcp.ts`, `desktop-agent-turn-policy.ts` and `route-tool-parity.json`. I kept both sides: main's `openPage`, `suggest` and `plugin.list`, plus this branch's `agentPlugins` and command guidance. Committed as 7a924d5. The lockfile only added `playwright-core`, so I ran `npm install` (the lockfile did not change).
- `npm run build --workspace @difm/sortable-nav`, then `npm run gates`. The first run after the code changes failed on 4 lint size/complexity errors, which I fixed. The final run passed (exit 0): parity reports 342 routes with 0 errors, plus i18n, lint, typecheck and build.
- Browser mode on port 5217 with a fresh data dir (`scratchpad/autoplug2-data`), using Playwright's bundled Chromium (Chrome for Testing 1228), headed and driven over CDP 9418. The dev server and Chromium were stopped by their exact PIDs.

## Results
| Task | Result |
|---|---|
| 1. Jini plugins | **Pass.** On a fresh profile, UI/UX Design, Slide Design, kUInetic and shadcn/ui are bundled and **on** (from `catalog.json` `enabledByDefault`). Image Prompting is still on. The local ui-design and presentation-design plugins are removed. Their DIFM wording now lives in `design/guidance.ts` and `slides/tools.ts` `deckGuidance`. Decks use `guidanceCapabilities: ['slide-design']`. `page.create` and `page.update` use `['ui-design']`. The redesign prompt auto-loaded only ui-ux-design. |
| 2. Plugin rows | **Pass.** The rows have an on/off switch (`role=switch`, `aria-checked`, translated aria-label and tooltip "Enable <plugin>"). I toggled Slide Design off and back on, and each change went through the existing "Approve command" card. The "Runtime disk use" line lines up with the plugin text (both at x=327; main's ui-pass already had the indent rule). The Plugins page uses the same component. I did not use Jini's CompactToggle: it has no `role=switch` or `aria-label` and ships no CSS (Jini request 11). |
| 3. Using strip | **Pass (live).** The run stream carries `agent_plugins`, and ChatPane in the dock showed "Using: UI/UX Design ×". Clicking × hid the chip and saved `excluded:["ui-ux-design"]` in `chat_agent_plugin_state` (app.db), sent through `chat.excludeAgentPlugins`. The usage event is saved with the reply. Mode Off hid the strip (run 2). The custom `agent_plugin.auto` row is removed; Activity still logs each load. **Not verified:** that the strip comes back after a page reload, and a next turn after an exclusion (see Remaining). |
| 4. Redesign | 2 of the 4 runs are done (Claude Code Automatic and Off). The Codex runs are not done. See below. |

## Redesign comparison (Claude Code, Opus 5.5)
Prompt (sent from the Studio › Design docked assistant): "Redesign the Do It For Me sidebar and Tasks page with a warmer palette and more breathing room; show me 3 screens".

Screenshots are in `scratchpad/autoplug2/shots/`:
- Before: `before-tasks-page.png` (the real Tasks page and sidebar) and `before-design-board.png`.
- Automatic (UI/UX Design loaded): `r1-claude-auto-board.png`, `r1-claude-auto-screen1.png` to `screen3.png`. The turn took about 15 minutes and used 18 tools.
- Off: `r2-claude-off-board.png`, `r2-claude-off-screen1.png` to `screen3.png`. The turn took 154 s and used 14 tools.

Verdict so far: both runs produced the same structure (Today list, task detail, board with a collapsed sidebar) and the same terracotta, cream and honey palette. **The plugin guidance did not visibly improve the output.** The Automatic run did take more care: an extra capture-and-fix pass, and it reported its own count mismatches. Neither run knew DIFM's real sidebar sections and both guessed them. A better win than plugin guidance would be giving design turns a capture of the current page.

## Remaining
- The two Codex runs (Automatic and Off), then compare them.
- Re-check "hi" after the merge (loads nothing).
- Exclusion end to end: in a fresh chat, call `window.difm.chat.excludeAgentPlugins({ conversationId, excluded: ['image-prompting'] })`, send an image prompt, and confirm nothing loads. In a chat where a plugin was already delivered, excluding it changes nothing you can see, because Jini never re-sends a delivered plugin.
- Reload the page and confirm the strip comes back from the saved reply.
- Known issue (Jini request 10): a "Design a … screen" prompt also loads slide-design, because `design` scores against `slide-design`.
- Existing profiles: the Jini plugins switch on only on first install. Profiles that already have them installed and off stay off.
