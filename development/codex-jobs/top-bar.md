# Codex job: top bar

Owner, 2026-12-06: add a top bar across the content area. This is DIFM styling only, not a Jini change.

## Layout
- **Left:** back and forward buttons that walk the app's page history.
  - They are disabled when there is nowhere to go.
  - Shortcuts: Cmd+[ and Cmd+] (Ctrl+[ and Ctrl+] on Windows and Linux).
- **Right:**
  - a sparkle button that opens or closes the AI assistant;
  - a gear button that opens Settings;
  - room for a couple more icons later.
- **The sidebar stays full height on the left** and holds the macOS window buttons. The top bar sits to the right of it, and its empty space is the window drag area. The buttons themselves are not drag areas.
- **Keep the floating AI button (FAB).** The owner wants both. The sparkle and the FAB toggle the same assistant and always show the same open or closed state.
- Icon buttons with en/es tooltips, Jini CSS variables, the same height as the sidebar header, and a light bottom border.
- Must work in browser mode too; there the window controls simply don't apply.

## IRON RULE
- Registry commands for back, forward and assistant open/close/toggle, each with a parity entry.
  - Reuse existing navigation or settings commands where they exist.
- Page context reports whether back and forward are possible.

## Rules
- Read AGENTS.md. Never touch port 5176 or the owner's userData.
- Do NOT run evals, journeys or test suites. Run `npm run gates`.
- Commit with explicit `git add`. Report in `development/top-bar-2026-12-06.md`.
