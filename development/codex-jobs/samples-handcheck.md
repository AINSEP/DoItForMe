# Job: merge main into the samples branch, then hand-check sample designs (codex/design-samples)

## 1. Merge
Merge `main` into this branch. Resolve any conflicts so both sides keep working, and commit.

## 2. Hand-check
This is a visual and chat check.

Setup:
- Run `npm run dev` in browser mode on port 5194. Never use 5176.
- Use a throwaway data dir under `$TMPDIR`. Never use the owner's userData.
- Base URL `http://localhost:5194`.
- Use Playwright's bundled Chromium only (already installed: no downloads; never Chrome.app and never `channel: 'chrome'`). Drive it with a script you write in `$TMPDIR`. This is not a test suite.
- Save at most 15 small screenshots to `development/handchecks/design-samples-2026-12-06/`.

Check:
- Studio Design with no boards: the empty state shows "Add sample designs". Click it.
- Every sample board and screen (editorial-mono, quiet-luxury, technical-mono, phone) renders like Jenzi's originals in `/Users/la/Programming/Jenzi/apps/shell/server/design/samples/`. Look for:
  - fonts and images that are missing or broken;
  - clipped or blank screens;
  - the wrong phone frame.
- Header button when boards exist: does clicking it twice duplicate the boards or handle it sensibly?
- Rename and delete a sample board.
- Check light and dark, and English and Spanish (the new labels must be translated).
- Narrow width.

## 3. Chat (required, real prompts)
- In a fresh data dir, ask the main chat to "add some sample designs so I can see how Design works". The assistant must use `design.board.addSamples`, and the UI must match.
- Ask it to open one sample board and describe it.
- Send one prompt from the side panel.
- Record each prompt and the result.

## Report and fixes
- Fix real bugs, with one commit each. Don't edit the 13 frozen design/canvas files (BoardCanvas.tsx, scene.ts, reconcile.ts, grow.ts, board-sync.ts, canvas-guards.ts, screen-store.ts, engine.tsx, capture.ts, ViewCanvas.tsx, CanvasEditor.tsx, canvas-draft.ts, rebase-canvas.ts). If a fix needs them, report it instead.
- Write `development/design-samples-handcheck-2026-12-06.md`. Grade each step A, B, C or F as a demanding user, and list the bugs fixed and what's left for the owner.
- Commit with explicit `git add`. Don't push. Stop the dev server and close the browser at the end.
