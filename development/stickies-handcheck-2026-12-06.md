# Stickies browser hand-check — 2026-12-06

Branch `codex/tasks-page-stickies`. This was a manual UI and live-chat check with synthetic notes. No application fixtures, mock model, or test runner supplied the outcomes.

| Mac step | Grade | What I saw |
| --- | --- | --- |
| 1. Board | A | Created three cards with immediate text focus. Saved by checkmark and ⌘+Enter, discarded drafts by button and Escape, and chose all five colors. Dragged left and right, reordered with Space and arrows in both directions, and canceled one reorder with Escape. At 540 px the board stacked in one column without horizontal overflow. Verified English and Spanish labels, hover tooltips, focus rings, and announcements. Reload preserved the changed order, colors, and text. All five tints were distinct in both themes after the fix. |
| 2. Library | B | A query for `sunchokes`, present only in the body of Market list, found the note under All and Documents in English and Spanish. Every result opened the board and focused that note’s textarea. The file empty state still says “No files found” and suggests clearing the filters under a successful sticky result, which reads like conflicting feedback. |
| 3. Floating windows | Skipped | Browser-only run. See owner follow-up. |
| 4. Convert, Trash, restore | A | Converted multiline stickies in both languages, including a draft saved as part of conversion and a note with leading blank lines. The first nonblank line became the To-do title and Notes retained the full text. The To-do opened and the original disappeared from the board. Confirmed deletion could be canceled or closed without removing the card, then moved Packing list to Trash and restored its pink color and text. Multiline Notes display was fixed and rechecked after reload. |
| 5. Live chat | B | The main-chat requests matched the board, To-do, and Trash UI. The Spanish side-panel request found both notes but initially could not discard the draft. After the fix, the retry discarded it without saving, found the converted original, and reported the sticky’s Library reference. The Library tool summary remained misleading. |

## Live chat transcript and UI checks

| Surface | Exact prompt | Assistant result and UI check |
| --- | --- | --- |
| Main | Open the Stickies board in All Tasks for me. | Opened the Stickies tab directly. The browser switched to the board. |
| Main | List my current sticky notes in board order. | Returned Market list (yellow), Renew bike permit (blue), and Packing list (pink), with their text and in the order shown on the board. |
| Main | Add a sticky that says “Window herbs” on the first line and “Water the basil on Friday.” on the second line. | Created the two-line sticky without approval, opened the board, and focused the new yellow card. |
| Main | Edit the Window herbs sticky so its second line says “Water the basil and mint on Saturday.” and change its color to green. | Opened the updated card. The text and green tint matched. |
| Main | Move Window herbs to the first position on the Stickies board. Leave all the other sticky notes in their current relative order. | Opened the board with Window herbs first. Renew bike permit, Market list, and Packing list stayed in the same relative order. |
| Main | Convert my Window herbs sticky to a To-do and open the new To-do. Keep the original note searchable. | Opened the new To-do with the correct title and both lines in Notes. Window herbs was gone from the board. The To-do linked back to the original note. |
| Main | Move the Packing list sticky to Trash. | Presented a card naming Packing list. I clicked Decline and confirmed the pink card was still on the board. |
| Main | Please move the Packing list sticky to Trash now. Ask me to approve again. | Presented a new approval card. I approved it. The assistant opened Trash. Its expanded tool trace showed no board match and one Trash match. |
| Main | Restore Packing list from Trash and open the Stickies board. Tell me whether the restored sticky is pinned. | Restored and reopened the board. Packing list was back with the original text and pink tint. The assistant reported that it was not pinned. |
| Side panel | Descarta sin guardar el borrador de “Market list” en el tablero. Después, busca “visitor pass” en mis notas locales y “sunchokes” en la Biblioteca. Dime qué nota coincide con cada búsqueda y no cambies ningún texto guardado. | Reported Renew bike permit and Market list but could not find the discard control. The unsaved draft was still visible. |
| Side panel, post-fix retry | Descarta sin guardar el borrador de “Market list” en el tablero. Después, busca “visitor pass” en mis notas locales y “sunchokes” en la Biblioteca. Dime qué nota coincide con cada búsqueda y no cambies ningún texto guardado. Incluye la referencia NOTE que devuelva la búsqueda de la Biblioteca. | Used `page.find_elements` and `page.click` on the draft’s specific Discard control. The button disappeared and the previously saved text returned. `note.search` found the converted Renew bike permit note, and the reply gave the Market list `NOTE:` reference, which matched the Library result’s target ID. |
| Main, fresh conversation | Use only Library search to look up “sunchokes”. Report the exact NOTE reference it returns, or say none if there isn’t one. Do not use any other search command. | The trace confirmed `library.search` was the only search. The returned `NOTE:` reference matched Market list’s UI link exactly, even though the trace summary said “Found no results.” |

## Bugs fixed

- `8b1f14fb` — Blue and Yellow had exactly the same background in light mode because the link and warning tokens were both amber. Blue now uses the theme’s blue palette color. Checked all five computed tints in light and dark and reviewed the captures.
- `dba5a82c` — To-do detail collapsed note line breaks even though it stored the original text. The metadata value now preserves those breaks and wraps long text. Confirmed after reload and on a second conversion from chat.
- `992b7755` — The draft field and Discard button were not exposed through the existing page commands. Published the visible board’s draft controls with per-sticky handles. Verified the assistant discarded the right draft without changing any saved text.

## What ran

- Installed dependencies locally with `npm ci` after removing this checkout’s dependency symlink to the other working copy. Passed the browser and Electron skip-download flags.
- Ran `npm run dev` at `http://localhost:5193` with a throwaway app profile. Its launcher normally builds before starting. A temporary source-only launcher shim skipped that build and loaded the real web host and workspace sources. No distributable builds were produced.
- Drove the existing Playwright Chromium 149 headless shell from a hand-check script in `$TMPDIR`. The app used the real Codex CLI with GPT-6.2-Sol. Ran `node --check` on the temporary JavaScript harness and the two edited `.ts` files. Verified the `.tsx` change in the browser. No browser downloads, gates, evals, journeys, test suites, lint, typecheck, or build.
- The final reload showed the two remaining stickies with their expected text and colors. No renderer page errors were observed. Closed the browser and stopped the dev server. Saved [14 PNG captures](handchecks/stickies-2026-12-06/).

## Owner follow-up

- Run the Electron-only pin/unpin and floating-window checks in step 3, including editing and stale drafts across windows, bounds after restore or re-pin, reopening app, and disconnected-display recovery. Verify the window closes when a pinned note is converted or trashed.
- Consider suppressing or softening the Library file-empty callout when there are matching stickies.
- The Library tool trace’s “Found no results” summary appears to count ordinary `items` but not the separate `stickies` results. Report this for the Jini chat summary without changing the package or the Library access policy.
- Outside Stickies, the chat history’s close button intercepted mouse clicks on New chat at 1160 px. Focusing New chat and pressing Enter worked. No chat-history changes were made.

## Native follow-up, 2026-12-12

Checked the desktop build from 0de64c4a with Electron 43 on Linux under
Xvfb and Openbox, using a disposable profile and synthetic note. The
renderer command bridge invoked the same stickies.pin command used by
the board. Invoking it twice left one visible sticky and one workspace.
BrowserWindow reported always-on-top and the workspace retained focus.

Focused the sticky, moved and resized it, edited the textarea and clicked
Save sticky text. Returning focus to the workspace left the sticky visible
and on top. After quitting and launching again with the same profile,
stickies.list reported pinned and revision 2. The textarea contained the
edit and the single floating window restored its 350 × 290 bounds at
(110, 140) without taking workspace focus.

Close and unpin sticky and, after re-pinning, stickies.unpin both removed
the window and preserved the unpinned note. Deleting the pinned fixture
with stickies.delete left an empty list and only the workspace window.

Root: The earlier browser check could not observe Electron window ownership.
No native defect reproduced. No code change or window-port regression was
needed. Other operating systems and live chat were not checked.
