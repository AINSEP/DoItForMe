# Job: browser hand-check of Stickies (branch codex/tasks-page-stickies)

This is a visual and chat check only. Don't write new features. You may fix small bugs you find, with a commit per fix.

## Setup
- Run `npm run dev` in browser mode on port 5193. Never use 5176.
- Use a throwaway data dir under `$TMPDIR`. Never use the owner's userData.
- Base URL `http://localhost:5193`, not 127.0.0.1.
- Use Playwright's bundled Chromium only (already installed: no downloads; never Chrome.app and never `channel: 'chrome'`). Drive it with a script you write in `$TMPDIR`. This is a hand-check script, not a test suite.
- Save screenshots to `development/handchecks/stickies-2026-12-06/`. Keep them small PNGs, at most 15.

## Check
Follow "Mac hand-check" steps 1, 2, 4 and 5 in `development/stickies-2026-12-06.md`.
- Step 3 is pinned floating windows, which need Electron. Skip it, and list it for the owner.
- For each step:
  - click every Stickies button;
  - fill every field;
  - try all five colours;
  - reorder by drag and by keyboard;
  - reload to confirm it persisted;
  - check light and dark, and English and Spanish.

## Chat (required, real prompts)
In the main chat, send real prompts asking the assistant to:
- open Stickies;
- list them;
- add one;
- edit it and recolour it;
- reorder it;
- convert it to a To-do;
- delete another (decline once, then approve).

Then send one prompt from the side panel. Record each prompt, what the assistant did, and whether the UI matched.

## Report
Write `development/stickies-handcheck-2026-12-06.md`. Grade each step A, B, C or F as a demanding user, list the bugs found and fixed, and anything left for the owner. Commit the report, the screenshots and any fixes with explicit `git add`. Don't push. Stop the dev server and close the browser when done.
