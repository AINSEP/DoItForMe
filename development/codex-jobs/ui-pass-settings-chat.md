# UI pass: Settings (AI agent) and the chat panel header

The owner said this page "looks awful" (screenshot, 2026-12-06), and that the chat header needs tightening.

## Read first
- Jini's UI/UX skill: `node_modules/@jini-ai/agent-plugins/ui-ux-design/skills/ui-ux-design/SKILL.md` and `references/full-workflow.md`, plus `interface-design` and `frontend-accessibility` beside it.
- Start from Jini's CSS and tokens (`--jini-*`). App CSS only adds components on top. Reference look: Open-Marketing/apps/studio/src (PageTabs, `.package-*` rows).

## Settings: what's wrong now
- **Section tabs.** They're 4 rows of tiny all-caps group labels (ASSISTANT, TALK AND NOTIFY, APP, ABOUT), each followed by inline text tabs. The rows wrap unevenly and read like a wall of links.
  - Fix: one clean tab bar or a left sub-nav list, with the groups as quiet headers. One consistent active state.
- **AI agent panel.**
  - A dark gold border is drawn flush around the content with no padding. The text touches the border.
  - Remove it, or make it a proper card with padding. Check whether it's a page-highlight or focus style leaking onto the panel.
- **"Local CLI / BYOK".** It's a cramped segmented control in the corner. Make it a proper tab or segmented control at full size, aligned with the content.
- **CLI cards** (Claude Code, Codex CLI, Antigravity).
  - Now: letter placeholders ("C", "C", "A") and empty space.
  - Fix: use the real agent icons. Jini has `AgentIcon` in @jini-ai/ui. Show a status badge (ready, sign in, not found), the version or path, and one primary action. Consistent card heights in a tidy grid.
- **"Gemini app tools / Gemini tools were not connected".**
  - Now: plain text, with a lone link icon at the far right.
  - Fix: fold it into the Antigravity card as a status badge plus a "Set up" action, using the one-time setup card.
- **"Rescan PATH".** Make it an icon button with a tooltip, or a secondary button aligned with the header.
- **Spacing.** Use consistent vertical rhythm, a clear max width and no orphaned blocks. Check the other Settings tabs too: How the AI can act, Instructions, Memory, Notifications, Voice, Messaging, Language, User Interface, Workspace, Privacy, Info. Give each the same layout treatment.

## Chat panel header
- **Now:** the title is cut to "my claude limits are ru…", and 4 boxed icon buttons (new chat, history, expand, close) take the space.
- **Fix:**
  - Give the title the room. Use borderless icon buttons at a smaller size, with tooltips. Put the full title in a tooltip.
  - Reduce the header height and padding.
  - Keep keyboard focus rings.
- **FAB.** When the dock is open, the floating sparkle FAB still shows at the bottom of the page. Hide it while the dock is open; it stays when the dock is closed.

## Rules
- Iron rule: no control may lose its registry command. If you add or rename controls, update the commands and parity entries.
- Use translated tooltips and aria-labels.
- Narrow and mobile layouts must stay OK.
- No evals, tests, journeys or browser runs.
- No gates, typecheck, lint or build on this Mac; Codex Cloud checks later.
- Don't edit `@jini-ai/*`.
- Report in `development/ui-pass-settings-chat-2026-12-06.md`: what changed, and the before and after per area.
