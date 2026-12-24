# Fixes to the move to Jini's editor, notes screen and writers (2026-12-23)

Branch `feat/jini-docs-1223`, from `039ae99e`. Checks ran on `7c05cce8`; only this report follows it.

## Parts
| # | What was wrong | Fix | Test |
| --- | --- | --- | --- |
| 1 | The page called `window.close()` after saving, also for a reload. | The page only reports saved or not (`difm:window:unload-settled`); main closes if it asked to close, else reloads. | `held-unload.test.ts`, `notes-screen.test.ts` |
| 2 | A refused save waited 12 s; `held` was never cleared. After the limit, the page could still cancel the quit. | `holdQuit` ends on a refusal, counts only silence, and destroys the window before the final quit. | `close-before-quit.test.ts` |
| 3 | A listed lost draft did not hold close or quit; a clipboard refusal was dropped. | One hold per new lost draft; on a failed copy, a message and the text in a read-only box (Spanish added). | `notes-screen.test.ts` |
| 4 | Closing the panel unsaved kept the tag baseline, so a later deleted tag came back. Typing during a save lost it. | Cleared on close; after a save it moves to the saved tags if typing went on. | `quick-note-details.test.tsx` |
| 5 | Nothing lost. Both fonts and sizes, underline, Title (`h1`), Subtitle (`h2`) survive import and the editor. | No code change. | `word-fonts.test.ts` |

The tests for parts 1, 3 and 4 failed with the fix removed. Part 2's tests use the new `holdQuit`, so could not run before.
The three existing `closeBeforeQuit` assertions now name the outcome instead of true or false.

Part 4, two claims not true, so not changed:
- Carry-over between notes: the panel is recreated per note (`OfficePage.tsx`, `key={active.item.id}`).
- Other text fields: the tag input is the only `type="text"` one (Jini's link search is `type="search"`).

## Real desktop app (built Electron, xvfb, temporary profile and home)
Passed: reload from the menu and from the page saves and reloads; close and quit save and exit; a failed save keeps
the window on close and quit, asking again exits, a changed draft holds again; a lost draft holds one quit; `.docx`
import keeps fonts; document saves and survives restart; Word and PDF export (Georgia and default fonts).

- A save that never answers: the page gives up after about 24 s and says "The operation could not finish", and the
  next quit exits. Two quits, the second right after the 12 s limit, also exit. A second quit between 12 and 24 s can
  get that failure instead and stay open; a third exits.
- The note editor was reached through a legacy document row seeded into the throwaway profile.
- The export "Save as" dialog was bypassed by setting the save path from the test.

## Found, not fixed
- **PDF export fails for text in Courier New or Times New Roman** ("could not be encoded"). Same on `main`.
  Jini gap: `file-processor/src/write/pdf-html.ts:28` registers names with spaces, which reach the engine without them.
- **Word export writes a quoted font name such as `"Courier New"` as `&quot`.** Same on `main`.
  Jini gap: `file-processor/src/write/docx.ts:110` passes the style to `html-to-docx` with the entity.
- "Save note" in the Library's note editor jumps to "This item is unavailable"; the note is saved and opens from Docs.
  The link code is unchanged on this branch; not run on `main`.
- Exporting an imported file names it `name.docx.docx` or `name.docx.pdf`; not checked on `main`.

## Commands (Node 24, `DIFM_GUARD_BASE` = merge base `06a0db9c`)
| Command | Exit | Count |
| --- | --- | --- |
| `pnpm run gates` | 0 | |
| `pnpm run guards` | 0 | no new or raised findings |
| `pnpm run guards:fixtures` | 0 | |
| `pnpm run features:check` | 0 | |
| `pnpm test` | 0 | 1,551 tests (151 + 684 + 716), 0 failed |
| `pnpm run tool-coverage` | 0 | 177 tests, 0 failed; catalog 647, covered 527, unavailable 120, failures 0 |

- The guards first failed on my own two new findings (fixed in `7c05cce8`) and on two allowance rows for files this
  branch deletes, which came in with its earlier `main` merge (removed).
- `pnpm test` and `tool-coverage` need Chromium 1255; this machine has 1243, so they ran with a scratch browser folder
  pointing at 1243. Without it 14 tests and the coverage run failed.

## Not checked
macOS and Windows (menu shortcuts, closing without quitting, keep-running tray), a finished recording during close,
a successful clipboard copy in the real app, and any AI run. `main` has moved on and merges cleanly; not merged.
