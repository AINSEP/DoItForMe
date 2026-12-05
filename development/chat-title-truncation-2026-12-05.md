# Chat header title cap (2026-12-05)

- Header title (dock and main chat) is capped at about 20 characters (`20ch`) with an ellipsis, in CSS only.
- The full title stays in the button's `title`, which the app tooltip shows on hover and keyboard focus.
- No new control, so no new registry command.
- Not run (owner rule): typecheck, lint, build, tests, browser. Not visually verified.

## Jini change wanted (`@jini-ai/chat` 0.7.4)
`ConversationTitle` has no length option. Its `aria-label="Rename chat"` also replaces the visible title
in the accessible name, so a screen reader may not hear which chat is open. Include the title in the label.
