# UI: Stickies in the sidebar plus Folders padding, branch codex/ui-stickies-nav-padding

Start from `codex/ui-stickies-nav-padding`, cut from `codex/refactor` at `70849242`. Read the Jini ui-ux-design SKILL.md first and use Jini CSS variables. Don't hand-roll tokens.

The owner reported both of these from screenshots today:

1. **Stickies is missing from the sidebar.** Stickies exists only as a tab inside All Tasks (`features/tasks/src/react/board/TasksPage.tsx:127`, `taskTabs`). The sidebar TASKS group shows only "All Tasks" and "To-dos". Add a **Stickies** nav item to the TASKS group, after To-dos, with a sticky-note icon in the same stroke style. Nav entries are defined in `packages/contracts/src/nav/panels.ts` (All Tasks is at about line 69). It must open the Tasks page with the Stickies tab active, using the existing `panel: 'stickies'` location. Highlight the sidebar item when that tab is active, and don't highlight All Tasks then.
   - Iron rule: the AI must be able to do it too. `task.open`/`navigate` must reach it, and the nav and context tools must list it.
   - Update the parity entries and `nav-model.test.ts`.
   - Add the i18n string to every dictionary.
   - Sidebar preferences (hide/reorder) must handle the new item.
2. **The Folders page needs padding.** The "Drop files to import them to Library" bar and the "No folders yet" empty-state box run flush against the sidebar edge. The "Folders" title, the search field and the "0 items" footer are inset by about 16px. Give the drop bar and the list/empty area the same horizontal inset as the title. The code is in `features/library-media/src/react/files/FilesPage.tsx` and its CSS. Check the other Files tabs (Viewer, Media, Library) for the same flush-edge problem and fix it there too.

Check both by hand in browser mode, light and dark, at 1440 and 1160 wide. Ask the in-app AI in chat to "open my stickies" and confirm it lands on the new item. Put screenshots in the report.

Gates, guards:fixtures and `pnpm test` must pass, and tool coverage must stay at 0 grandfathered. Write the report to `development/ui-stickies-nav-padding-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=70849242 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/ui-stickies-nav-padding. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
