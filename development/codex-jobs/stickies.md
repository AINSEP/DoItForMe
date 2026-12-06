# Job: Stickies on the Tasks page

Owner decision 2026-12-06. Read AGENTS.md and the Jini UI/UX skill first. Run `npm run gates` only. Do NOT run evals, journeys or test suites, do NOT download browsers, and skip the browser hand-check (it will be done later on the owner's Mac).

## What
Mac-Stickies-style quick notes: small colored cards (yellow default) for short reminders.
- A "Stickies" board on the Tasks page (tab or section, match the page's existing layout). Add, edit inline, recolor (5 colors), reorder by drag, delete (to Trash, restorable), convert to a To-do.
- Optional "pin to desktop": opens the sticky in a small always-on-top frameless Electron window that keeps its position and size; closing unpins it. Edits sync both ways.
- Storage: each sticky is a note (packages/notes / existing notes store) with a `sticky` flag plus color, order and pin/window position. No second store. They appear in app search and in the AI's notes/library read tools.
- IRON RULE: registry commands for every control: `stickies.list`, `stickies.create`, `stickies.update` (text, color), `stickies.move`, `stickies.pin`/`stickies.unpin`, `stickies.delete`, `stickies.to_todo`, with read context (ids, order, color, pinned). Parity entries in development/parity/route-tool-parity.json. Delete needs the usual approval card. The assistant can add stickies directly without approval (like plain To-dos).
- Icon buttons with translated tooltips (en, es). Start from Jini CSS (variables, admin widgets, ui-kit); no hand-rolled tokens.
- Do not bring back the hidden Notes page.

## Output
Branch, PR, and report development/stickies-2026-12-06.md (what you built, gates result, what the owner should check by hand).
