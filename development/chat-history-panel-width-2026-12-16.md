# Chat history panel cut off at the right window edge

- Item 21 of the Savant fix list. Base: `main` (`3a4dff52`). Branch: `savant/difm-21-c1215`.
- Changed `apps/desktop/src/renderer/components/assistant.css`:
  - `.difm-chat-history` was `flex: 0 0 clamp(232px, 22%, 300px)`: a flex item that could never shrink. When the chat row is narrower than the conversation's 360px floor plus the panel, the panel was pushed past the right edge and clipped by `.difm-main { overflow: hidden }`. It is now `flex-grow: 0; flex-shrink: 1; flex-basis: clamp(232px, 22%, 300px)`, so it yields space instead of overflowing. The existing `min-width: 0` lets it shrink, and the <=759px overlay drawer rule is unchanged.
  - `.difm-past-chats-head h2` now shrinks and ellipsizes (`min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap`) so a long heading can never push the New chat / Hide conversations buttons out of the panel.
  - Row titles already ellipsized (`.difm-past-chat-open span`); the row action buttons are absolutely positioned inside the row, so keeping the panel inside the window keeps them visible.
  - No new colors or variables; only existing tokens.
- Test added: `apps/desktop/src/renderer/page-layout.test.ts` loads `assistant.css` through the existing styles channel and asserts the history panel declares `flex-grow: 0` and `flex-shrink: 1`, and that past-chat titles stay `overflow: hidden; text-overflow: ellipsis; white-space: nowrap`. It fails on the old `flex: 0 0 …` rule.

## What I ran

Nothing. Per the owner rule for tonight, no test suites, builds, type checks or linters were run, and this checkout has no `node_modules`. The touched test is `apps/desktop/src/renderer/page-layout.test.ts` (`pnpm --filter difm-desktop test`); cloud CI runs it. No Jini change was needed.
