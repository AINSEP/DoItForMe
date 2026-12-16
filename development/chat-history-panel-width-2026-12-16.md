# Chat history panel cut off at the right window edge

- Item 21 of the Savant fix list. Base: `main` (`3a4dff52`). Branch: `savant/difm-21-c1215`.
- Changed `apps/desktop/src/renderer/components/assistant.css`:
  - `.difm-chat-history` was `flex: 0 0 clamp(232px, 22%, 300px)`: a flex item that could never shrink. It is now `flex-grow: 0; flex-shrink: 1; flex-basis: clamp(232px, 22%, 300px)` with `min-width: min(232px, 100%)`, so it yields space from 300px down to its 232px design minimum but never collapses to an unusable sliver (which would clip the header buttons and titles inside the panel). The <=759px overlay drawer rule is unchanged.
  - `.difm-past-chats-head h2` shrinks and ellipsizes (`min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap`) so a long heading can never push the New chat / Hide conversations buttons out of the panel.
  - Row titles already ellipsized (`.difm-past-chat-open span`); the row action buttons are absolutely positioned inside the row.
  - No new colors or variables; only existing tokens.

## Verified clipping condition (reviewer question)

- The history panel only exists in the Chat page view (`ChatHistory` is rendered only when `!dock`). There the chat row is as wide as `.difm-main`: at the drawer breakpoint (760px) that is at least 760 - 56 (rail sidebar, forced below 900px) - 8 (panel gap) = 696px.
- The conversation floor is 360px (`assistant.css:145`) and the panel basis is at most 300px, so 360 + 232 = 592px <= 696px: above the breakpoint the panel always has room and never actually needed to shrink. Below 760px the overlay drawer (`assistant.css:146-149`, mirroring `DRAWER_BELOW = 760` in `use-narrow-window.ts`) takes over. So the drawer already covers the real clipping regime; the remaining risk was the panel collapsing inside itself, which the 232px minimum now prevents.

## Tests

- `apps/desktop/src/renderer/page-layout.test.ts` loads `assistant.css` through the existing styles channel. The past-chats case now asserts the panel's usable minimum (`min-width: min(232px, 100%)`), the drawer hand-over (`position: absolute`, `inline-size: min(320px, 92%)` inside `@media (max-width: 759px)`), the affected header (`.difm-past-chats-head h2` ellipsizes) and the existing row-title ellipsis. It fails without the `min-width` change (`'0px' !== 'min(232px, 100%)'`).

## What I ran

- `pnpm install --frozen-lockfile` (Node 24.22.3), `pnpm run build:workspaces` (needed to resolve the workspace packages the test imports), then the single file: `pnpm exec tsx --tsconfig tsconfig.renderer.json --import ./scripts/register-test-renderer.mjs --test src/renderer/page-layout.test.ts` in `apps/desktop`: 4/4 pass. Re-ran it with the CSS fix reverted: the past-chats case fails as expected.
- `pnpm run check:quick` (Oxlint + tsrs on changed files + guards): pass.
- No Jini change was needed.
- Note: PR #88 (another Savant branch) edits the same helper region of `page-layout.test.ts`, so a merge conflict there is expected.
