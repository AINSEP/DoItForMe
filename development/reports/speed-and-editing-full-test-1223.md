# Speed and editing: full test (Dec 23)

Branch `feat/speed-and-editing-1223`, draft PR #312. `origin/main` was merged twice (at `1ba3c790`, and at `4fdf8092` after #314 and #315 landed during the run). Both merges had one conflict, in `development/quality/why-rewordings.json`; both sides' entries were kept.

## Part 1: final run on the merged head

| Part | Exit | Result |
| --- | ---: | --- |
| `pnpm run gates` | 0 | passed |
| `pnpm run guards` | 0 | passed, 158 known findings, none new |
| `pnpm run guards:fixtures` | 0 | passed |
| `pnpm run features:check` | 0 | 11 workspaces conform |
| `pnpm test` | 0 | 147 + 668 + 629 = 1444 passed, 0 failed, 0 skipped |
| Tool coverage (all files) | 0 | 173 passed, 0 failed; 526/526 executable commands covered |

Two earlier tool-coverage runs are not counted: one ran at the same time as another and stalled, and one had a host start fail because the workspace was being rebuilt under it.

## What failed first, and the fixes

- Typecheck: `skill-status-storage.test.ts` passed a non-promise to `assert.rejects`. Test fixed.
- Guards: an uncataloged `YYYY-MM-DD` placeholder, and a test over the complexity limit.
- `pnpm test`: both `task-due-date.test.tsx` cases failed because the mock task type had no `statuses`. The test was wrong.
- Tool coverage: the new page-binding check had reworded "tasks.list arguments for …". The product was wrong; the message is restored.

Every new test from the review fixes was run with its fix removed and failed. Three first failed only on a missing export or module (deck rename, folder rename, waveform), so they were checked again by removing just the behavior.

## Part 2: screens

Web build, synthetic data, Chromium at 960 and 760 px, light and dark. Screenshots were reviewed and are not committed.

| Screen | Before | After | Change |
| --- | --- | --- | --- |
| Library card rename | C | B | Form was outside its card and cut the name |
| Folders rename | C | B | Error printed under the next row; focus lost on Escape after scrolling |
| Deck style panel | C | B | No heading; assistant button covered Cancel; uncolored error |
| Deck title rename | C | B | A save error scattered the buttons |
| Quick note details | C | B | No heading; two presses wrote twice; raw validator text for a long tag |
| Signing field settings | C | B | No title; focus went to the page field, and to the page after saving |
| Library viewer (images, video) | A | A | — |
| Audio waveform and seeking | B | A | Played part barely visible in light theme |
| To-do due date | B | B | Typing, picker, kept time and refusal of a bad date work |
| Signing date | A | A | Typed and picked days are stored as that day |
| Signature drawing | C | B | Chosen method (Type, Draw, Upload) was invisible in dark theme |
| Waveform in Electron (xvfb) | A | A | Draws from `file://`; plays and seeks; no console errors |

Form checks: Escape, keyboard use, focus return and empty input were tried on the forms. Library rename, deck title, deck style, quick note and signing settings also had a double save and a forced save error; Folders rename shares the Library rename component and did not get those two separately. A half-typed folder rename survives scrolling out and back.

## Remaining findings (not fixed)

1. Switching to another item drops unsaved text without warning: folder and Library rename (`features/library-media/src/react/files/CardActions.tsx:107`), quick note details (`features/notes-office/src/react/OfficePage.tsx:93`). Signing field settings keep it.
2. A forced network failure shows the raw "Failed to fetch" in rename, deck and signing forms (`CardActions.tsx:114`). Only seen with an injected abort.
3. The To-do due date shows a raw ISO timestamp (`features/tasks/src/react/board/TaskEditor.tsx:47`).
4. The Folders rename error covers the next row's name while shown (`features/library-media/src/react/files/card-actions.css:14`). This avoids rows moving.
5. In the compact PDF sheet, Save field sits below the fold and the "Actions" tab is cut off at 960 px. Not compared with `main`.
6. Audio files use the text-document icon in the Library grid (`features/library-media/src/react/LibraryPage.tsx:68`).
7. The deck toolbar wraps to a second line when the title form opens at 960 px.

## Not run

AI evals, scripted journeys, real engine sign-ins, macOS and Windows packaging and signing, and the Chrome native host. The new controls were not exercised by asking a real assistant through chat. The private lessons tracker was not available, so no bugs were filed there.
