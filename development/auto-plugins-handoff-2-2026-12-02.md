# Auto agent-plugins: handoff 2 (2026-12-02)

Branch `claude/auto-plugins` (worktree `/Users/la/Programming/DoItForMe-autoplug`), head d5c0040. The previous agent stopped at its context limit, so the coordinator's later requests below have not been started.

## Done
- Gates pass. Commits: 731a179 (lint and parity), bbedc57 (hand-check fixes), d5c0040 (reports).
- Hand-check report: `auto-plugins-2026-12-02.md`. Jini gaps: `jini-requests-auto-plugins.md`.
- origin/main has 28 new commits that are **not merged** yet. Merge first, then run gates.

## Remaining (from the coordinator, in order)
1. **Use Jini's design plugins instead of the local copies.**
   - Remove `plugins/agent/ui-design` and `plugins/agent/presentation-design`. Use `@jini-ai/agent-plugins/ui-ux-design` (provides `ui-design`, 4 skills, the eponymous skill is the entry) and `slide-design` (provides `slide-design`). Both are already in `plugins/agent/catalog.json`.
   - Also bundle `kuinetic` and `shadcn-ui`, enabled by default, for design and web-page requests.
   - Keep `image-prompting`; Jini has no vendor-neutral equivalent. Leave higgsfield-media out of auto-load.
   - `design.screen.add` keeps `guidanceCapabilities: ['ui-design']`. `deck.create` and `deck.add_slide` in `apps/desktop/src/main/slides/tools.ts` should change from `['slides']` to `['slide-design']`. Add `guidanceCapabilities` to DIFM's web-page tools too.
   - Host requirements from tovu-6c:
     - Read `extensions.jini` (id, provides, requires, companions). `auto-candidates.ts` `extension()` already falls back from `difm` to `jini`, but check that the catalog plugins come through that path.
     - The entry skill must be `skills/<pluginId>/SKILL.md`. `entrySkill()` already prefers the eponymous skill.
     - Only enabled plugins auto-load. Make the Jini ones enabled by default; `enabledByDefault` is read in `contracts/plugin-contributions.ts` and `bundled-catalog.ts`, so check how catalog.json-sourced plugins get it.
   - Stay on the current @jini-ai version; the 0.7.5 upgrade is separate.
2. **Agent Plugins page UI** (`apps/desktop/src/renderer/pages/PackageList.tsx` around line 108):
   - Indent the "Runtime disk use · 0 MB" line inside the row so it lines up with the plugin text.
   - Replace the Enabled/Disabled text button with a toggle. Use Jini's `CompactToggle` from `@jini-ai/ui` if it fits, with `role="switch"`, `aria-checked` and a translated aria-label and tooltip ("Enable <plugin>"). Do the same on the Plugins page.
   - Take before and after screenshots.
3. **Use Jini's `AgentPluginUsage` bar instead of the custom row.**
   - Jini's ChatPaneLayout renders it when `agentPluginsMode !== 'off'`.
   - Have `context.publish` in `plugins/auto-plugin-runs.ts` (`turnContext`) emit `{ type:'agent_plugins', conversationId, state:{decision, excluded}, plugins:[{id,name}] }` on the run stream (Tovu: `assistant-byok-turn.ts:191`). Make sure the AG-UI translation over IPC and SSE carries it as ext `agent_plugins`, and that durable-run replay keeps it after a reload.
   - Set `agentPluginsMode` on ChatPane (main chat and dock) from the setting.
   - The × on a chip persists an exclusion in localStorage (core/agent-plugin-chat-state). DIFM keeps its state server-side in the `chat_agent_plugin_state` table in `app.db`, so reconcile the two and check that an excluded plugin is not injected on the next turn.
   - Then remove the custom `agent_plugin.auto` row (`chat-agent-plugins.ts` `projectLoaded`).
4. **Hand-check for the owner's priority:** redesigning DIFM's own UI through chat, starting in Studio › Design.
   - Send this prompt with both Claude Code and Codex, plugins Automatic vs Off: "redesign the Do It For Me sidebar and Tasks page with a warmer color palette and more breathing room; show me 3 screens".
   - Confirm ui-ux-design auto-loads (plus kuinetic or shadcn-ui if they match), and that the guidance shapes the output.
   - Take before and after screenshots of the Design board for each run.
   - Also re-run "hi", image, deck and weather once.
5. Update the reports and the Jini requests, commit, and do not push.

## Hand-check lessons
- **The scratchpad is shared with other agents in this session.** Use your own subfolder (I used `scratchpad/autoplug/`). Another agent's `dev.log` and `dev.pid` overwrote mine.
- Start the dev server with `DIFM_DEV_PORT=5217 DIFM_DEV_OPEN=0 DIFM_USER_DATA_DIR=<scratch>/autoplug-data npm run dev`. The throwaway data (chats, Weather enabled) is still in `scratchpad/autoplug-data`.
- `build:web` and the first page load took 2–5 minutes at load average ~400. **Gates rebuild `apps/desktop/dist`**, so don't run them while the dev server is up. Main-process changes need a dev-server restart.
- The driver scripts are in `scratchpad/autoplug/pw/`:
  - `launch.mjs` starts Chrome for Testing 1228 with CDP on port 9417.
  - `run.mjs` connects with `playwright-core` from `~/.npm/_npx/d6c95a2c1e52845a`, and drives the tab whose `window.name === 'autoplug'`. Set that name on your tab, because someone else opened another tab in the window and typed in a doc.
  - The steps are `fresh.mjs`, `send.mjs`, `rows.mjs` and `do.mjs`.
  - Don't reload pages; reloads were very slow.
- **App selectors:**
  - Main composer: `main textarea.jini-composer-input:visible`. A hidden dock composer also exists.
  - Send: button "Send". Busy: button "Stop run".
  - New chat: `button.difm-icon-button[aria-label="New chat"]`.
  - Engine: button "Choose AI runtime", then click the text "Claude Code" or "Codex CLI".
  - Tool groups: `.jini-tool-group__toggle`, which has `aria-expanded`.
  - Ask card buttons: "Decline" and "Confirm this request". It is not `role=dialog`, and it expires after 120 s.
  - Dock: button "Open assistant", then `section.difm-chat[aria-label="Assistant"]`.
- Design prompts move the app to Studio › Design. Go back to Chat to read the transcript.
- **Turn times:** Codex took about 2 minutes per turn, Claude Code 15 s to 4 minutes.
- **How to check plugin state:** run `sqlite3 -readonly "file:<data>/app.db?mode=ro" "select * from chat_agent_plugin_state"`.
