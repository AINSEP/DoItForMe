# UI padding pass across every page, branch codex/ui-padding-pass

Start from `codex/ui-padding-pass`, cut from `codex/refactor` at `70849242`. Read the Jini ui-ux-design SKILL.md first. Use Jini CSS variables and spacing tokens, and never hand-rolled px values.

**Problem.** The owner says many screens have no padding: content containers sit flush against the sidebar or dock edge while the page title is inset. Example: on Folders, the "Drop files to import them to Library" bar and the "No folders yet" box touch the left edge while the "Folders" title, the search field and the footer are inset about 16px.
- Folders/Files is already handled in codex/ui-stickies-nav-padding. Skip FilesPage.tsx and its CSS so the two branches don't conflict.
- Fix every other page.

**Do:**
1. Run in browser mode (own port, throwaway data dir, bundled Chromium). Seed the demo data so pages aren't empty.
2. Open EVERY sidebar page and every tab inside it, including the empty states. Cover Dashboard, Chat, Inbox, Action Items, Calendar, Schedules, Memory, PDFs, Docs (list + editor), Sheets, Slides, All Tasks, To-dos, Stickies, Media, Library, Design, Views, Playground, Add-ons, Administration pages, Settings and the modals. Check each at 1440 and 1160 wide, with the assistant dock open and closed.
3. For each page, measure (in a script, using getBoundingClientRect) the left and right inset of every top-level content block against the page title. Anything flush to the shell edge (inset < 8px) while the title is inset is a bug.
4. Fix the cause once where you can: a shared page-content wrapper or variable in the shell/page layout. Prefer that over per-page patches. Use per-page CSS only where a page breaks out of the shared wrapper.
5. Don't touch the frozen design-canvas files, and don't edit Jini. If the fix belongs in Jini, write it up in `development/jini-requests-padding-2026-12-08.md`.
6. **Blank page check:** in the headed demo run, loading `#/office-docs?id=<doc id>` directly showed a fully white window for several seconds, with no shell and no spinner. Find out whether a deep link to a Docs record renders nothing until load finishes. If so, render the shell plus a loading state right away.

Put a before/after table in the report: page, block, inset before, inset after, and screenshot paths. Gates, guards:fixtures and `pnpm test` must pass, and tool coverage must stay at 0 grandfathered. Report: `development/ui-padding-pass-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=70849242 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/ui-padding-pass. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
