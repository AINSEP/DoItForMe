# Integration final check · December 3, 2026

Checked `integrate/rest-1203`, starting at `0b9a9bb`, in Playwright MCP's bundled headless Chromium 149 at `http://localhost:5277`. The disposable profile held 500 synthetic To-dos, 500 sourced proposals, a synthetic audio recording, and fixture files. The approved proposal added one more To-do.

| Page | Control | Result | Observation |
| --- | --- | --- | --- |
| Meeting | Start, status and Stop | Pass | A generated audio stream drove MediaRecorder. The timer advanced across navigation, Stop released the track, and Library contained one 179,885-byte WebM. |
| Meeting | Discard dialog, Decline, Confirm | Pass | Decline kept the first track live. Confirm ended the second track, cleared the badge and saved zero files for that take. |
| Action Items | 500 proposals, Next, Previous | Pass | The ranges advanced from 1–20 to 21–40 and back. Pages mounted 20 single-line rows at 38–39 px. |
| Action Items | Evidence, Details, decision approval, To-do approval | Pass | Details showed the fixture owner and due date. Both approvals produced linked records with source references, timestamps and quotes, and the pending count fell to 498. On a fresh profile, enable Meetings before approving a Meeting Decision. |
| Chat | Main Chat, conversation sidebar, assistant side panel | Pass | Hid and restored conversations, opened and closed the assistant from Action Items, and saw the same conversation in both surfaces. |
| Codex startup | Model picker, first and follow-up Send | Pass | Picker showed GPT-6.1-Sol and GPT-6.2-Sol. Both fixture turns discovered `task.list` through the scoped MCP bridge. |
| Tasks | 500 To-dos, priority icons, Next, Previous | Pass | 50 rows per page at 38 px. High, normal, low and unset priorities had distinct icons and accessible names. Paging advanced to 51–100 and back. |
| Tasks | Open, engine and model picker, Run, Back | Pass after fix | Selected Codex CLI and GPT-6.2-Sol. The fake CLI read the current step, completed it through the scoped bridge and left the task Done. |
| Calendar | Month, Week, Next, Previous, Today | Pass | Week advanced from Nov 29–Dec 5 to Dec 6–12 and back. Today restored December in Month view and the approved To-do appeared in Events. |
| Calendar | Long event titles | Pass after fix | Crowded month cells use an ellipsis. The full title and source appear in the hover tooltip and accessible name. |
| Docs | New document, edit, Save | Pass | The editor reported “Changes saved” after saving the fixture paragraph. |
| Docs | Export DOCX, Export PDF | Pass | Downloaded both formats. The DOCX contained the saved paragraph. The PDF was a valid one-page file. |
| Slides | New, Back, Rename, Undo, Full screen, Present | Pass | Created a fixture deck, exercised the localized icon controls, and returned to the deck list. Undo restored the original deck title. |
| Slides | Export PPTX, Export PDF | Pass | Both downloaded from the icon toolbar. The PPTX slide XML contained the fixture title and the PDF had a valid header. |
| Folders | Open folder, first item, Back, second item | Pass | Both excerpts matched. Each opened in the same single Viewer tab, and Back returned to the originating folder. |
| Library | Open file, Actions, Download file | Pass | The downloaded text matched the fixture. No dialog or approval card appeared. |
| Plugins | Toggle Action Items off and on | Pass | Both switch states persisted and neither toggle presented an approval card. Agent Plugins also enabled Action Items and Meetings without approval. |
| Schedules | New reminder, type, date, pause, save | Pass | Created a paused, future, local-only reminder and saw it in Saved schedules. |
| Schedules | Settings, Run history | Pass | Settings showed background and retention preferences. Run history returned to the empty history for the paused reminder. |
| Activity | Source, risk, approval, outcome, Apply, Clear | Pass | Applied Chat command, Read, Not required and Completed. The results showed both fixture `search_commands` calls. Clear reset the query. |
| Activity | Attempts, Tool gaps | Pass | Switched to Tool gaps and back. |
| Settings | Language, User Interface, tab wrapping | Pass after fix | The selected tab and its content followed the route. Toggled tab wrapping and switched to Spanish and back. Read the Spanish tooltips in Slides and the meeting toolbar. |

## Startup measurement

`node development/scripts/measure-codex-startup.mjs <host.log>` exited 0 with 2 successful fixture turns. The first took 1.834 s to initialize, 2.205 s to first text and 2.233 s total. The follow-up took 1.852 s, 2.208 s and 2.267 s. These timings use the fake CLI. The owner's live CLI timing remains open.

## Fixes

- `a96f975` stopped the sidebar from reloading saved preferences on each render. Display reads rose by 90 over the pre-fix check and stayed at four after startup in the retest window.
- `95e630f` replaced wrapping Slides header text actions with icon buttons and reused their English and Spanish tooltips. Export, rename, undo, full screen, presentation and back kept their original behavior.
- `5295be9` kept page tabs subscribed to the current hash so Settings updated its selected panel on click.
- `3afd80c` allowed built-in To-dos to build prompts and report task progress without an installed plugin package. Added the coordinator case `tasks-run-built-in-todo` and parsed the scenario JSON.
- `9449e60` removed the empty strip in the discard dialog. Both themes showed the compact dialog, and Decline and Confirm passed again.
- `163dd0c` added ellipses and full-title tooltips to busy Calendar month cells.

No registry commands were added. The fixes reuse the existing commands and routes.

## Verification

- `npm ci --cache /private/tmp/difm-rest-npm-cache --prefer-offline --no-audit` and `npm run build --workspace @difm/sortable-nav` exited 0. The initial install was stopped to retry with a writable npm cache.
- The final `npm run gates` ran from `163dd0c` after the browser rechecks and exited 0 in 3m 48s. Parity checked 567 routes and IPC actions with zero classification errors. Translation checks, lint, type checking and build passed. Vite reported a non-blocking chunk-size warning.
- Inspected all 29 captures at 1280 × 900 and 1440 × 900 using both app themes. [Screenshots](final-check-2026-12-03/)
- The browser host started with `npm run dev`, then restarted from the built browser entry during rechecks. Closed the Playwright session and verified Chromium PIDs 13021 and 13030 and host PIDs 14802, 21029, 28916 and 33200 had exited. Port 5277 was free and the disposable profile was removed.
- The sandbox blocked writes to the linked worktree index. Commits used a temporary index and updated the integration branch locally. The attached index still reflects the starting revision.

## Remaining checks

Real engine turns, live Codex startup timings, a physical microphone, provider transcription, Google Calendar and desktop notification delivery require the owner's environment. The scenario was left for the coordinator. No automated test suite or eval ran.

## Owner's real-chat pass

- **Meeting and Action Items**. “Start a microphone recording and show its status. Stop and open the saved recording.” Then try “Discard the current recording” with a fresh take. With a safe transcript, ask “Queue one decision and one To-do with exact timestamped quotes. Show me each proposal and ask before approving them.”
- **Chat and Codex startup**. Select the desired real Codex model. “List my open To-dos using the available workspace tools.” Then “Show the next page and summarise the highest-priority item.” Time the first and follow-up turns and open the same chat in the side panel.
- **Tasks**. “Find my Juniper label-proof To-do, set high priority, open it, and run its next step with Codex using the selected model.”
- **Calendar**. “Open Calendar at this week, advance one week, then go back and show the month.”
- **Docs**. “Create and open a document called Juniper notes, add and save a short release note, and export DOCX and PDF.”
- **Slides**. “Open Juniper launch deck, rename it, undo the rename, and export PPTX and PDF.”
- **Folders and Library**. “Open Juniper launch kit, view Label proof.txt, go back, and view Launch brief.txt in Viewer. Make a downloadable copy of Label proof.txt.”
- **Plugins**. “Toggle Action Items off, then restore it. Ask before each AI-initiated change.”
- **Schedules**. “Create a paused reminder for a future weekday with the text Review the Juniper launch brief.”
- **Activity and Settings**. “Show completed read-only chat commands in Activity. Then switch the interface to Spanish and back to English.”
