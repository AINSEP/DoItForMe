# Small fixes 1223f

All four parts were still true on `main`. Parts 1–3 are fixed here; part 4 is a Jini change.

## 1. `files.list` search by name
- Wrong: `everywhere` defaulted to false, so a query alone found nothing. Fix: default true when a query is set and no folder is named.
- Test: `apps/desktop/src/main/files-list-folder.test.ts` (query alone, explicit false, named folder, no query).

## 2. Learning tabs
- Wrong: tab held in component state; `tidy-up` missing from `pageSections`. Fix: tab comes from the address; parity entry and guide (en, es) updated.
- Test: `apps/desktop/src/renderer/learning-tabs.test.tsx` (click, address change, reload, Back, paging and open entry reset).

## 3. Other tabbed pages
- Fixed: Docs, Sheets, Memory and Activity follow the address and are listed; Folders is now listed (its page already followed the address).
- Test: `page-tabs.test.tsx` checks tabs against `pageSections` both ways for Plugins, Agent Plugins, Skills, Connectors, Integrations, Playground, Memory, Activity, Docs and Sheets.
- Not fixed, not in `pageSections`:
  - Tasks / Needs you / Stickies (`features/tasks/src/react/board/TasksPage.tsx:147`): address uses `view=` and `panel=`, not `tab=`.
  - List / Board (`features/tasks/src/react/board/TaskBoard.tsx:35`): address uses `layout`.
  - Saved pages / Template catalog (`features/views-design/src/react/views/CustomPage.tsx:201`): address uses `catalog=1`.
  - Local CLI / BYOK (`features/extensions/src/react/AgentSettings.tsx:239`): a tab inside a Settings tab, which the flat list cannot name; state only.
- Not covered by the equality test: Settings, Views, Library, PDFs, Schedules, Secrets, Folders (read, not changed).

## 4. Docs colour menu (nothing changed here)
- Reproduced in the built app at 960 px, assistant open: menu spans x=562–779, the editor is clipped at x=660. Closed, its right edge is under the scrollbar.
- Same cause: "More tools" loses its left edge at 960 open (x=8–286, clip starts at 57); "Page elements" reaches under the scrollbar at 1280 closed. Light and dark match. The other menus fit.
- Jini: `packages/office/src/docs/editor/tool-primitives.tsx:29` (same in 0.7.50). `useOnScreen` fits the panel to `documentElement.clientWidth` and ignores ancestors that clip it. App CSS does not position it.
- Suggested: intersect the window with the `clientWidth` box of each ancestor whose `overflow-x` is not `visible`; give `menuShift` that min and max; also re-place on a `ResizeObserver` of that box.

## Checks (commit 2493ca65)
| Command | Exit | Counts |
|---|---|---|
| `pnpm run gates` | 0 | |
| `pnpm run guards` | 0 | |
| `pnpm run guards:fixtures` | 0 | |
| `pnpm run features:check` | 0 | 11 workspaces |
| `pnpm test` | 0 | 1650 pass, 0 fail |
| `pnpm run tool-coverage` | 0 | 177 pass, 0 fail |

Playwright expected Chromium build 1255 and the machine has 1243: a scratch `PLAYWRIGHT_BROWSERS_PATH` maps one to the other. Node 24 was used. The Electron binary was fetched with the package's own install script. No AI chat tests were run.
