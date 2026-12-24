# Small fixes 1224c
All four parts were still true. Base `06f30f3d`, final code commit `7a04eef5`. Node 24; no AI chat tests; nothing was checked by hand in a running app.
## 1. Document patches use Jini's `patchDocument` (fixed)
- Jini 0.7.50 against our copy: `doc.insert`, `doc.replace_section`, `doc.replace_text`, bold, italic, underline, font and align give the same result, except:
  - Jini's HTML reader splits text at `&`, `<`, `>`, so format wrapped each piece (broken Markdown in a note). We join the runs after the call. A lone space between two such signs stays unformatted.
  - Attribute order on a newly styled paragraph differs. `doc.replace_text` keeps empty library-image and comment spans, which ours deleted.
  - `doc.rewrite_selection`: Jini's messages are vaguer (ours stay); it also refuses a collapsed selection.
  - Section 0 in `doc.format`: ours would format everything, Jini refuses. The input schema already refuses 0.
- Kept ours: `doc.edit`, import (`inlineRegions`), image insert, `doc.read` (checklists), the 4 MB limit, export (`unwrapContainers`). Jini errors become input errors naming the value.
- `doc.format` now takes `size`, `color`, `highlight`, `spacing`. Highlight takes hex or `rgb()`, not color names (Jini's rule).
- Tests: `apps/desktop/test/editor/document-format.test.ts`; existing document tests unchanged.
## 2. Cards use words (fixed)
- All seven cards, one test each. The desktop prompt ignored a card's labelled lines; it now shows them.
- No screen names permission codes: `simulate-delivery` (the only one) is "Simulate delivery", others show the code. A fact key shows as Reference data shows it. Phone argument names are the tool's own.
- New English words have no translation, like other untranslated text. Three tool-coverage assertions now expect the new words.
## 3. Retry after a failed load (fixed)
- Added: chat history search, saved chart search, saved views, a view that did not open, template catalog and review, embedded editor and sources, plugin page open, task dependency picker. A reload keeps typed text and unsaved edits.
- Skipped, already possible: Trash (Refresh), backup list (Retry), saved chart list (Retry), live view data (Refresh data).
- Left alone: a failed plugin page *list* still reads "Plugin page unavailable"; the full page cannot tell it from no access.
- Tests: `renderer/retry.test.ts`, `testing/chart-search-retry.test.ts`.
## 4. Local CLI / BYOK in the address (fixed)
- `#/settings?tab=execution-byok` is BYOK and a page section; `tab=execution`, no tab and unknown values show Local CLI.
- Tests: `renderer/agent-mode.test.tsx`, `chat/src/tools/settings-section.test.ts`.
## Commands on `7a04eef5`
| command | exit | counts |
| --- | --- | --- |
| `pnpm run gates` | 0 | |
| `pnpm run guards` | 0 | 34 current findings, none new |
| `pnpm run guards:fixtures` | 0 | |
| `pnpm run features:check` | 0 | |
| `pnpm test` | 0 | 151 + 781 + 860 = 1792 pass, 0 fail, 0 skipped |
| `pnpm run tool-coverage` | 0 | catalog 648, 528 executable all covered, 120 unavailable, 0 failures |

`pnpm test` and tool-coverage used `PLAYWRIGHT_BROWSERS_PATH` mapping expected Chromium 1255 to the installed 1243; nothing installed.
