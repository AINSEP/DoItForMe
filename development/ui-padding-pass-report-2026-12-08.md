# UI padding pass · December 8, 2026

- Branch: `codex/ui-padding-pass`. Start: `0fa63d75`. Guard base: `70849242`. Implementation: `3b7eacde`.
- Fixed the Office editor surfaces that bypass the normal page padding. Docs and Sheets use the shared compact gutter inside the viewer without insetting its tab strip, header chrome or inspector. Slides uses the same gutter in its full-height layout, with the existing full-bleed behavior preserved in fullscreen.
- Added a lightweight, noninteractive startup shell with an accessible loading status to the renderer HTML. React replaces it with the workspace shell and the existing file/editor loading states. No new interactive controls or parity exceptions.
- Folders/Files page and styles, the frozen Design canvas files, and Jini packages were not edited. No Jini change was needed for the observed padding defects.

## Before and after

Numbers are left/right CSS pixels relative to the page column beside the sidebar or assistant dock. Each listed value was the same at 1440 and 1160, with the dock open and closed. The first inset is the outer box, not the text inside it. A border accounts for the additional pixel inside the Docs and Sheets editor frames.

| Page | Top-level content block | Before | After | Screenshot paths, 1160 with dock open |
| --- | --- | ---: | ---: | --- |
| Docs editor | Editor frame | 0 / 0 | 16 / 16 | [Before](ui-padding-pass-2026-12-08/before--office-docs--editor--1160--open.png) · [After](ui-padding-pass-2026-12-08/after--office-docs--editor--1160--open.png) |
| Docs editor | Drop hint and document region | 1 / 1 | 17 / 17 | Same Docs captures |
| Sheets editor | Editor frame | 0 / 0 | 16 / 16 | [Before](ui-padding-pass-2026-12-08/before--office-sheets--editor--1160--open.png) · [After](ui-padding-pass-2026-12-08/after--office-sheets--editor--1160--open.png) |
| Sheets editor | Drop hint | 1 / 1 | 17 / 17 | Same Sheets captures |
| Slides editor | Editor, drop hint and filmstrip/stage/properties workspace | 0 / 0 | 16 / 16 | [Before](ui-padding-pass-2026-12-08/before--slides--editor--1160--open.png) · [After](ui-padding-pass-2026-12-08/after--slides--editor--1160--open.png) |

[Evidence directory](ui-padding-pass-2026-12-08/) includes the other three viewport/dock combinations. The settled Sheets workbook grid measured 17 / 17 in all four after checks. Some baseline Sheets captures show the loading state inside the same measured frame.

For the broader sweep, Playwright recorded visible headings and block bounds with `getBoundingClientRect()`. The page column, not the entire window, was the reference rectangle. The [raw block matrix](ui-padding-pass-2026-12-08/measurements.tsv.gz) contains the per-block before/after measurements. The [supplemental UI log](ui-padding-pass-2026-12-08/supplemental.jsonl) adds the Inbox phone queue, PDF viewer tabs, and additional dialogs.

| Surface | States visited |
| --- | --- |
| Dashboard and Chat | Dashboard cards, empty Chat, conversation history; Chat is itself the assistant page, so there is no separate dock on that route |
| Work | Inbox and phone queue, Action Items and available evidence/details tabs, Calendar Events/Sources, Schedules and New schedule, Memory Saved/Candidates |
| Office | PDFs list and seeded viewer, Docs and Sheets lists with All files/Recent/Trash and create forms, seeded Docs and Sheets editors, Slides list and seeded editor |
| Tasks and Files | All Tasks and Stickies tab, To-dos list/board and create form, seeded task-type routes, Media and Library filters; Folders/Files excluded |
| Studio | Design list, Views and New view, seeded saved view, Playground New/Saved |
| Add-ons and Administration | Plugins and Agent Plugins Installed/Downloaded, Skills, Integrations, Secrets, Activity and Trash, Manage pages, Settings sections |

Standard pages already inherited the shared inset. In the default layouts it measured 40 / 40 at 1440 and approximately 34.8 / 34.8 at 1160 for the page-width content. Full-width shell chrome and Chat's structural panes were not counted as content cards. Activity's wide table scrolls inside its already inset card, so its oversized table rectangle is not a visible shell-edge bleed.

## Cold Docs deep link

Opened a seeded record directly at `#/office-docs?id=<id>` in a fresh browser context. Delaying the renderer entry request by 2.2 seconds reproduced the white window before JS executed. Once React mounted, the shell and “Opening file…” appeared together, before the record editor. There was no separate document-fetch interval holding the shell back. After the change, “Opening workspace…” was present before the renderer loaded, then it handed off to the original file status and editor.

[Before startup](ui-padding-pass-2026-12-08/before--docs-cold.png) · [After startup](ui-padding-pass-2026-12-08/after--docs-cold.png) · [Editor opens](ui-padding-pass-2026-12-08/after--docs-ready.png)

## Commands and limits

- Installed with pnpm 10.33.2 and the frozen lockfile. Read Jini UI/UX Design guidance before implementation.
- Ran `pnpm run seed:demo --user-data <throwaway>`. Ran `pnpm run dev` on localhost:5295 and a second browser host with a fresh profile on localhost:5296. Captured both at 1440 × 900 and 1160 × 900 with the dock open and closed where applicable.
- Cloud returned HTTP 403 (“Domain forbidden”) from the Playwright Chromium CDN. Browser observations used Playwright 1.65.2 with npm-packaged headless Chromium 158.0.1. This is a substitute, not verification against Playwright's exact browser build. No headed runs, demo-script cases, AI evals, or journeys were run.
- The matrix covers sidebar routes and reachable, visible tabs in these two profiles, plus representative dialog types. It is not exhaustive for every record-specific modal, provider/account-dependent state, or nested conditional tab. Some empty-profile setup and navigation transitions overrode the requested dock state. The matrix records both requested and observed state.

## Verification

| Check | Result |
| --- | --- |
| `DIFM_GUARD_BASE=70849242 pnpm run gates` | Pass. Desktop and web builds passed, 695 routes and IPC actions had zero parity classification errors, and the 538-name playbook fixture check passed. The existing Fontconfig cache warning was nonblocking. |
| `pnpm run guards:fixtures` | Pass. Negative fixtures still detect the expected violations, including the existing frozen-canvas effects. |
| `pnpm test` | Pass at baseline and after the change. 59 tests passed in each run, with no failures. |
| Slides fullscreen browser check | Pass at 1160. Left inset measured 16 entering fullscreen, 0 while fullscreen, and 16 on exit. |
| Tool coverage runner after the web build | Pass. 573 cataloged, 424 executable and covered, 149 unavailable, 0 grandfathered, 0 failures. |
