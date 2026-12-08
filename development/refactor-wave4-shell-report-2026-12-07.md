# Wave 4d shell — 2026-12-07

Started W4d from `origin/codex/refactor` at `bdd55e08`. No new controls, commands, parity entries or feature packages. No changes to Jini, dependency pins, the lockfile, shared route catalogs, or any of the 13 frozen files.

## Host migration

- Design's frozen `@jini-ai/ui/sketch-editor` imports use the existing renderer alias. Its shim now takes both runtime bindings and portable sketch types from the public `@jini-ai/canvas/adapters/excalidraw` entry, which re-exports the types from `@jini-ai/canvas/sketch-editor`. Kept the Vite and TypeScript mappings in place so `BoardCanvas.tsx`, `engine.tsx`, `board-sync.ts` and `canvas-guards.ts` remain byte-identical.
- Verified the Design `MarkupDialog.tsx` and Slides `HtmlDeckTools.tsx` imports already use `@jini-ai/canvas/annotation-canvas`. The remaining `@jini-ai/ui/renderers` use is the still-supported I18n provider, not annotation. No GrapesJS host import needed migration. Browser screenshot-port work belongs to W4b, and frozen `capture.ts` was not changed.
- Moved the DIFM preview and its screen document and marks to `renderer/pages/design/DevicePreviewFrame.tsx`. Markup now imports from that file. `ScreenFrame.tsx` is only a compatibility re-export for the frozen engine. The new name does not change the frame CSS, sandboxed document, viewport scaling, removed-screen copy, or mark drawing.

## Shell split

`renderer/App.tsx` shrank from 462 to 244 lines. It still owns route and sidebar state, the command listeners, setup and meeting state, and dock focus and persistence. The extracted files under `renderer/shell/` are:

- `WorkspaceChrome.tsx` for the skip link, page bar, actions, preferences, and the two assistant launchers.
- `WorkspaceChat.tsx` for the persistent Chat/Assistant panel and its existing boundary, backdrop, and drawer approval host.
- `WorkspaceContent.tsx` for the page section and recovery boundary, including the same publication fields and Secrets reset key.
- `WorkspacePage.tsx` for ordinary work, library, tasks, and admin page dispatch.
- `workspace-viewers.tsx` for route overrides, lazy Office/Slides/Design pages, saved/custom/plugin views, and folder viewer slots.

Page precedence, lazy boundaries, command paths, dock and modal focus handlers, rendered landmarks and CSS selectors stayed in place. W4c's navigation implementation was not changed.

## Verification

- `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed, including after `git pull --rebase origin codex/refactor`. Node 24.22.3, pnpm 10.33.2, frozen lockfile install.
- Parity held at 683 routes/IPC actions, 0 classification errors, 404 visible command/bridge IDs and 132 UI-only IDs. Turn-one MCP schema counts held at 21/24 for Claude Code and 22/24 for Codex and Antigravity.
- Ran `DIFM_GUARD_BASE=bc7baabc pnpm run guards:prepare`. Primary findings dropped 614 → 611, all from three removed non-injected hook findings at the old screen frame (`ScreenDocument/useAssets`, `ScreenFrame/useScreen`, `ScreenFrame/useT`). The real hooks remain the defaults. Error findings held at 343 (256 catch-use, 14 specific copy, 73 reporter copy). Storage held at 57 store sites, 118 unledgered schema findings and no raw transaction sites or statements. No raised allowances, exemptions or guard changes.
- The emitted loopback browser host ran against a disposable profile on a free port other than 5176. It served the renderer document and 11 transformed shell/Canvas modules, including Design and Slides annotation. Authenticated RPC confirmed Design board create/add/read and checked the assistant toggle and move state. Unauthenticated RPC was denied. Cloud returned HTTP 403 for the Playwright-bundled Chromium download, so no interactive renderer or signed-in engine was exercised. No test suites, evals or journeys ran, and no existing user profile was used.

## Owner Mac checks

Use a disposable profile in staged Mac Electron. At normal and narrow widths, open and close the assistant from the bar and floating button. Verify Escape, backdrop close, focus return, `⌘K`, expand to Chat, and approval placement before and after resize. Verify the skip link, notification bell, API Keys, and settings menu. Navigate through a folder file, its editor, and back. Check that opening a file still opens the assistant and that a chat draft survives navigating between workspace pages. Open Setup and check its sample opens Chat.

In Design, open a sample board, check desktop and phone previews, draw and persist a rectangle with **Edit by hand**, and draw/save a mark in a screen's markup dialog. Repeat the annotation check with **Mark up slide** on an HTML Slides deck.

Exact prompts for **main Chat**:

- “Open Studio Design. Create a disposable board named Wave 4 Shell Check, add a rectangle at x 80 and y 80 that is 200 by 120, and tell me what is on the board.”
- “Open Settings and turn on tab wrapping. Read the setting back, then turn it off again.”
- “Open Files, tell me which folder is currently shown, then navigate back one page.”

Exact prompts for the **assistant side panel**:

- “Tell me the current page and the selected screen or file. Do not switch pages.”
- On Design with a marked screen selected: “Read the saved markup for this screen and describe what it highlights. Do not change the screen.”
- On an HTML Slides deck after marking the active slide: “Read the saved markup for the selected slide and tell me what it highlights. Do not edit the deck.”
- “Move this assistant to the top-left, then close the assistant without navigating away.” Reopen it and ask: “Open this conversation in full Chat.”

## For tovu-04

- Canvas 0.7.8 exports `ScreenFrame` from `./board`, but there is no like-for-like `DevicePreviewFrame` in the published package. The generic frame owns the iframe and mark markup itself. It does not take DIFM's frame-class/mark presentation or resolved screen document. A composable frame that accepts host-rendered document and marks would let DIFM remove the local implementation without changing the UI.
- The published sketch and annotation bindings are available. The two DIFM compatibility edges are retained for the frozen-file constraint, not because a Jini export is missing. Remove the old UI specifier mapping and `ScreenFrame` alias when the frozen imports can be edited.
