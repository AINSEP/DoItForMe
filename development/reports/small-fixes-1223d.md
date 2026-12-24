# Small fixes (1223d)

All seven parts were still open except part 5. Fix tests failed before their fix and pass after it.

| Part | What was wrong → fix | Test | Not checked |
| --- | --- | --- | --- |
| 1. Font drops size and colour | The font went on a new span inside the styled one, which the editor cannot nest. Jini's `setTypeface` is not exported, so its behaviour is followed: one span carries every style. | `embedded.test.ts` | Not tried in the live editor. |
| 2. PDF export fails | The PDF converter drops the spaces in `Courier New` and `Times New Roman`. For PDF only they become `Courier` and `Georgia`. | `export-fonts.test.ts` | PDFs not opened in a viewer. |
| 3. Word writes `&quot` | Any quoted name did this, also single words such as `Arial`. Word input now has bare names. | `export-fonts.test.ts`: every font, three stored forms | Not opened in Word. Lists with a fallback font. |
| 4. Second approval reads as declined | Cards returned a bare `false`. They now refuse with "another approval is still waiting… nobody declined". Approval wrappers report `abandoned`, not `declined`. No queue. | two `approval-waiting.test.ts` files; `native-approval-routing.test.ts` | No live engine run. The `ask_choice` question card is unchanged. |
| 5. Tags lost while a note opens | Already fixed: the old note's editor is removed until the next one loads. Test only. It fails if that guard is removed. | `quick-note-details.test.tsx` | Not tried in the desktop app. |
| 6. "Save note" → "This item is unavailable" | A note got its Office item only at start-up or when documents were listed. Opening by ID now adds it. No schema change. | `office-new-note.test.ts` | Not reproduced or re-checked in the built desktop app. |
| 7. `name.docx.docx` | The export name added an extension to a file-name title. Trailing document extensions are dropped; other dots stay. | `embedded.test.ts` | Presentation exports are a separate path and were not looked at. |

One existing assertion changed: `chat-owner-plan.test.ts` expected `false` for a request made behind an open card.
It now expects the "still waiting" rejection, which still shows nothing was authorised.

Jini gaps (worked around here): the HTML PDF writer should register space-free font names; the HTML Word writer should unquote `font-family`.

## Commands, on commit 01fc779b (this report is the only later change)

| Command | Exit | Counts |
| --- | --- | --- |
| `pnpm run gates` | 0 | 11 feature workspaces, 536 playbook fixtures |
| `pnpm run guards` | 0 | 34 existing findings in scope |
| `pnpm run guards:fixtures` | 0 | all fixtures confirmed |
| `pnpm run features:check` | 0 | 11 workspaces |
| `pnpm test` | 0 | 1573 tests, 1573 passed, 0 failed, 0 skipped |
| `pnpm run tool-coverage` | 0 | 647 tools: 527 covered, 120 unavailable, 0 failures |

Node 24 was used. The first `test` and `tool-coverage` runs exited 1 with "Executable doesn't exist": Playwright
expects Chromium build 1255 and the machine has 1243. Both passed with `PLAYWRIGHT_BROWSERS_PATH` set to a scratch
folder that maps one name to the other. Nothing was installed for this. No hand-check or AI eval was run.
