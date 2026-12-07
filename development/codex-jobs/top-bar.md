# Codex job: move the top bar into the page column

Owner, 2026-12-06. This is DIFM styling only, not a Jini change.

Today `Toolbar` (`apps/desktop/src/renderer/components/ShellChrome.tsx`, used in `App.tsx` ~line 155, styled by `.difm-toolbar` in `styles.css`) is a full-width strip above everything: brand, mic, sparkle, key, gear, bell. It pushes the left nav and the docked chat down and wastes space at the top.

## Do
1. **No full-width strip.** The left nav and the docked chat panel both start at the very top of the window.
   - The brand (logo, name, version) moves to the top of the left nav.
2. **A slim bar inside the page column only**, the middle area between the nav and the chat:
   - **Left:** back and forward buttons over the app's page history. They are disabled when there is nowhere to go. Shortcuts: Cmd+[ and Cmd+] (Ctrl on Windows and Linux).
   - **Right:** sparkle (open or close the assistant), key, gear and bell, as today.
   - Fold the page header's top padding into this bar so the page title sits higher. Net vertical space must go DOWN, not up.
3. **Remove the mic from the bar.** It is the meeting recorder.
   - Move "Record meeting" into the chat composer's "+" menu, with its live recording indicator shown there while recording.
   - Keep its registry command working.
4. **Keep the floating AI button (FAB).** The sparkle and the FAB toggle the same assistant and always show the same state.
5. **Move the chat approval notice slot** (`chatApprovalNoticeId`, now inside the toolbar) somewhere visible, either in the page bar or the chat header. Nothing may lose it.
6. Keep the narrow-window and mobile layouts working. When the nav is collapsed, it is still a full-height rail.
7. Icon buttons with en/es tooltips, Jini CSS variables, and a light bottom border on the page bar only.

## IRON RULE
- Registry commands for back, forward and assistant open/close/toggle, each with a parity entry.
  - Reuse existing commands where they exist.
- Page context reports whether back and forward are possible.

## Rules
- Read AGENTS.md. Never touch port 5176 or the owner's userData.
- Do NOT run evals, journeys, test suites, or gates/typecheck/lint/build on the Mac (owner rule: no local checks). Codex Cloud checks after push.
- Commit with explicit `git add`. Report in `development/top-bar-2026-12-06.md`.
