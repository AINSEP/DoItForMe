# Auto agent-plugins: handoff 3 (2026-12-02)

Branch `claude/auto-plugins`, worktree `/Users/la/Programming/DoItForMe-autoplug`. Not pushed. Read `auto-plugins-pass2-2026-12-02.md` first.

## Done
- Merged origin/main (7a924d5). Gates are green.
- c522f72: Jini design plugins on by default, plugin switches, the `agent_plugins` stream event and the Using strip, and `chat.excludeAgentPlugins` (IPC `difm:chat:agent-plugin-exclusions`, parity entry added).
- Hand-checks: tasks 1–3 and redesign runs 1–2 (Claude Code).

## Remaining
Do these in order and keep the runs few:
1. Codex Automatic and Codex Off redesign runs.
2. "hi".
3. Exclusion end to end on a plugin that was never delivered.
4. Strip after a reload.

Then update the pass-2 report and commit.

## How
- Fresh data dir: `scratchpad/autoplug2-data`. It has 2 chats, and the mode is currently **Off**. Set it back with `mode.mjs Automatic`.
- Start the server: `DIFM_DEV_PORT=5217 DIFM_DEV_OPEN=0 DIFM_USER_DATA_DIR=<scratch>/autoplug2-data npm run dev`. It took about 9 minutes to build.
- Drivers are in `scratchpad/autoplug2/pw`:
  - `node launch.mjs` starts Chromium with CDP on 9418.
  - `node open.mjs` names the tab `autoplug2`.
  - `node run.mjs design-run.mjs "Codex CLI" r3-codex-auto`, then `node run.mjs capture.mjs r3-codex-auto`.
  - `mode.mjs <Automatic|Off>`.
  - `do.mjs '<js>'`.
- Gotchas:
  - The strip's × is labelled "Stop using …". Detect a busy turn with `/^Stop run/` (already fixed in `design-run.mjs`).
  - Plugin toggles open an "Approve command" card. Click "Approve".
  - Board screens are tiny at 10% zoom, so `capture.mjs` re-renders each screen's iframe HTML at full width.
- Check state: `sqlite3 -readonly "file:<data>/app.db?mode=ro" "select * from chat_agent_plugin_state"`.
