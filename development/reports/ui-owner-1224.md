# UI pass, 24 Dec (looked at on screen)
Sample data only. Pictures: branch `shots/ui-owner-1224`, taken at 1440, 1000 and 700, light and dark; I opened a sample of each set, not every file. Final commands ran on `55c6e0e5`.

## Parts: what was wrong → what changed (grade). Test. Not looked at.
1. Thumbs-up sat in the composer → beside Copy on the last succeeded reply, same size (A: one row, matches Copy). Test `chat-skill-feedback.test.tsx`. Not seen: reviewing, proposal and failed states; the docked chat.
2. No way to add a folder → folder button beside +, removable chip, run gets the path (B+: clear, but not a disk folder). Tests `chat-add-folder`, `chat-transport`, `chat-run-projection`. Not seen: a real engine run; queued messages.
   - **Missing:** it picks a folder from the app's Folders page. The app has no disk-folder picker and runs have no native file tools. The chip on a sent message is not saved, so it is gone after reload. Assistant: `files.list` with the path.
3. One narrow column, stray flag → top bar (back; flag, edit, trash), title and status, work beside a side column; one column when narrow (A-). Test `TaskDetails.test.tsx`. Not seen: goal row and form, review card, attached files, the edit form.
4. Sticky yellow differed from the + button → primary yellow with dark ink, quieter colour menu, long notes grow, actions aligned (A-). Styling only. Not seen: pinned window, dragging.
5. A second Playground under the app's own → removed (A). Removed: "Developer playground" block, its Jini admin module with empty targets, `DeveloperCanvas` port, canvas `children`, its CSS and two strings. No command, search entry or link went with it. Test `playground.test.tsx`.
6. Set up always failed → cause: the adapter always used the server name `jini`; another program held it and Jini rightly refused to overwrite it (reproduced). Now uses `difm`, leaves others alone, grants the same name per run; card says what to do; cards tidied (B+). Tests `gemini-tools-setup`, `gemini-card`. Not seen: the failed card on screen; a real Antigravity.
   - **On a machine with other servers on, setup now saves but the card reads "Not connected" until they are turned off** (the existing isolation rule).
   - JINI GAP: `@jini-ai/daemon` grants a fixed `jini` server before env-passthrough runs; the host should be able to name it (we override the port).
7. Approval windows printed the AI's usage guide → approval summary or one plain sentence, then labelled lines (B+). Test `approval-wording.test.ts`. The four pictured cards are sample cards shown in the real window. Not seen: chat and phone cards. A card with no preview still shows raw ids.
   - No summary (49): task.confirmStatus, task.approveDraft, task.run, taskRun.review, task.confirmTracker, task.delete, skill.{terminal,fileRead,fileWrite,import,group.delete,rollback,archive,restore,create}, learning.decide, page.pluginAccess, logins.delete, phone.decide, plugin.{install,remove,control}, work.setBrowserAccess, schedule.background, library.{transcribe,delete,mediaReview}, recording.discard, files.{download,import}, workspace.backup.restoreLocal, actionItems.decide, eventLink.{create,change}, integration.{check,grant}, note.remove, stickies.delete, pdf.{apply_saved_signature,fill_and_sign,finish_signing}, file.saveExtraction, watch.delete, trash.{purge,empty}, image.generate, video.generate, messaging.{send,draft.send}.
8. Usage was a wall of repeated sentences → table with right-aligned columns, note once, dash for missing cost, short figures (A). Test `screen-states.test.tsx`. Not seen: the no-usage state.
9. One name per full-width row, nothing to open → grid, search by name or description, eye button opens our own reader (A-). Tests `skills-page`, `skill-document`. Assistant: `skill.search`, `plugin.readFile`. Not seen: Import tab, filled groups, learned skills.
10. White on yellow, commit `e26d0f41` alone, revert it to undo (legibility C: the owner's choice, not mine). Contrast on `#ffc629`: white **1.57:1**, old ink 12.26:1; hover white 2.19:1. Fails WCAG 4.5:1 (text) and 3:1 (icons); the small "1" badge suffers most. No automated contrast check exists, so it is in the PR.

## Notes
- New sentences are English only; Spanish shows the English. The usage table replaced three translated sentences, so Spanish lost those there.
- Playwright expected Chromium 1255; `PLAYWRIGHT_BROWSERS_PATH` mapped it to the installed 1243. Nothing installed. Node 24.
- The part 6 "before" pictures show a throwaway sandbox folder path.

| command | exit | counts |
| --- | --- | --- |
| `pnpm run gates` | 0 | |
| `pnpm run guards` | 0 | 34 current findings, none new |
| `pnpm run guards:fixtures` | 0 | |
| `pnpm run features:check` | 0 | |
| `pnpm test` | 0 | 151 + 783 + 872 = 1806 pass, 0 fail, 0 skipped |
| `pnpm run tool-coverage` | 0 | catalog 648, 528 executable all covered, 120 unavailable, 0 failures |

## Second round
Looked at in the built web host with made-up data, 1440/1000/700, light and dark (a sample of each set opened). Pictures: `shots/r2-*` on `shots/ui-owner-1224`. `main` (with #336) is merged.

## Per part: change (grade, why). Test. Not looked at.
1. Card rows are a `<dl>`, so a fake "To:" line stays in its value; the card no longer clips in an inner scroll box (A-: clear; nested values still show as JSON). `CommandPrompts.test.ts`.
2. Every listed command, and three more (`library.unlink`, `plugin.removeImprovement`, `plugin.callRead`), has title, summary and verb. Chat, window and phone use one rule: a preview title wins unless it only repeats its button ("Run now"). ID-only cards name the record. Antigravity words are plain (B+: clear; some summaries are general). `approval-wording.test.ts`, `approval-words.test.mjs` (whole registry). Not seen: chat cards, phone messages; the pictured cards are samples.
   - Most of the 49 already had a preview title; only 13 had neither.
3. Only the exact script or an earlier install of this app is taken over; one line of advice, blockers listed by name; cards keep their own height (B+). `gemini-tools-setup`, `gemini-card`. The blocking rule is unchanged. Not seen: a real Antigravity.
4. An empty to-do has both columns and "Add notes"; facts above notes when narrower; matching headings (A-). `TaskDetails.test.tsx`. Not seen: goal row, review card, attached files.
5. Color is a dot button (still the native select); cards keep their own height (A-). Styling only. Not seen: open list, pinned window, dragging.
6. Picker shows the near end of a path with the whole path on hover; loads in an effect; folders are saved with the message (no table change) and sent again on Retry (A-). `chat-ipc`, `chat-queue`, `chat-add-folder`, `engine-failure`. A queued message keeps folders; after a reload Jini by design drops them and names the folder to add again. Not seen on screen: queue; a real engine run.
7. Cost to the cent; no lone engine row; "Today" (A-). `screen-states.test.tsx`. Not seen: no-usage state.
8. Search and Add a skill on one row; no empty groups heading (a folder button adds one); headings below the dialog title (A-). `skills-page.test.tsx`. Not seen: filled groups, Import tab, learned skills.
9. Heavier plus, its own commit (B+: much clearer, white on yellow is still faint). `e26d0f41` still reverts cleanly. Not seen: buttons other than New sticky and New task.

## Assistant
Same commands as before: approvals are its own cards; `agent.geminiToolsStatus` now returns `others`; notes `task.update`; stickies `stickies.update`; folders `files.list`; usage `chat.usage`; skills `skill.search`, `skill.group.save`.

## Notes
- New approval and card words are English only, so Spanish shows English there, including where a command's title now replaces a translated button-like preview title. Two stale Antigravity Spanish entries were removed; "Today" reuses "Hoy".
- The merge commit of `main` lacks the co-author line (already pushed; not rewritten).
- Playwright expected Chromium 1255; a scratch `PLAYWRIGHT_BROWSERS_PATH` mapped it to 1243. Nothing installed.

## Final commands on `924f2e39`
| command | exit | counts |
| --- | --- | --- |
| `pnpm run gates` | 0 | |
| `pnpm run guards` | 0 | 34 current findings, none new |
| `pnpm run guards:fixtures` | 0 | |
| `pnpm run features:check` | 0 | |
| `pnpm test` | 0 | 151 + 784 + 903 = 1838 pass, 0 fail, 0 skipped |
| `pnpm run tool-coverage` | 0 | catalog 648, 528 executable all covered, 120 unavailable, 0 failures |
