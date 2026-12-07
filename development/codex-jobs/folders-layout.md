# Codex job: Folders page layout

The owner's screenshot (2026-12-06): Folders shows three columns side by side (main nav, folder tree, list), so the tree cuts every name short ("Budge…", "Curr…") while the list holds one row. "It just looks bad."

## Do
- On Folders, Media, Library and the Viewer tab, the main nav collapses to an icon rail automatically.
  - A pin keeps it open, and the app remembers the choice.
  - Leaving these pages restores the user's normal nav state.
- The folder tree gets a wider default and a drag handle to resize it, which is remembered.
  - Full names show on hover, as a tooltip, and in the list.
  - Don't truncate a name to fewer than about 12 characters; wrap or widen instead.
- Clicking a folder in the tree opens it in the list, with a breadcrumb above the list. The tree and the list never show the same level twice.
- Keep thin one-line rows that scale to 500+ items, and one Viewer tab (see the files-list rule).
- **IRON RULE:** registry commands for collapsing or pinning the nav and setting the tree width, with parity entries. The AI can read the current nav and tree state through page context.
- Use Jini CSS variables and widgets, and icon buttons with en/es tooltips.

## Rules
- Read AGENTS.md. Never touch port 5176 or the owner's userData.
- Do NOT run evals, journeys or test suites. Run `npm run gates`.
- Commit with explicit `git add`. Report in `development/folders-layout-2026-12-06.md`.
