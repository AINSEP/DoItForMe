# Missing AI tests: cross-page journeys (2026-12-05)

Brief for a Codex job. Written from reading code only; no test, eval, journey, build or app run. Expected failures and gap claims below are code-reading inferences until an eval run confirms them. Do not run the evals while implementing (owner/coordinator triggers runs).

## 1. Coverage today

- AI evals: `evals/scenarios/` has 45 files, about 250 cases (hand count).
- Cross-page: 20 `workflow: true` cases (16 in `workflows.json`, 4 held out in `workflows-holdout.json`), 2-3 prompts each, plus a few multi-page cases in `stress.json`. They lean heavily on Folders, Docs, Calendar and To-dos.
- Every sidebar page has a dock case, a main-chat case and a journey (`development/evals/coverage.md`), but many are shallow "open page X" cases. "Covered" does not mean the page is used in real work.
- Never in any cross-page workflow: Dashboard, Memory, Skills, Plugins, Agent Plugins, Integrations, Secrets, Settings, notifications, Job Application, Meeting Decision, Browser. Design appears once.
- Not exercised by any prompt (keyword search): `watch.*`, `feed.read`, `widget.search`, `template.*`, `computer.*`, backups, downloads, external MCP tools, `phone.decide`/`phone.stop`. Notifications only as a settings toggle; Dashboard only read-only.
- Notes (`note.*`) have no cross-page case. Of the two newest features, neither watches nor AINSEP-first browsing has an eval.
- Journeys (`journeys/`) are scripted clicks with no AI. Only one crosses pages (`crossPage`, `journeys/sections.mjs:624-639`).
- Other tests are unit tests only. There is no other end-to-end suite.
- Case shapes never tested: switching dock/main chat mid-task, switching engine mid-task. The harness cannot express either today.

## 2. Missing scenarios, ranked

All run on both engines (`engines` default `["claude","codex"]`). `demo: true`, `tier: "stress"`, `workflow: true`. H = put in the holdout file. Turns are written as a user would type them; keep that wording, and do not name commands or IDs in prompts.

Where a value is written `<seed>`, read it from `apps/desktop/scripts/demo/{profile,content,files}.ts` and pin it in the check. Do not invent values.

### 1. `cross-deck-rebuild` (main). slides, office-docs, folders, tasks-to-do
- Seed: demo (deck "Lantern Kelp Pilot Briefing", doc "East Ramp Access Playbook").
- T1: "The briefing deck is in the wrong order for tomorrow. Put East Ramp arrival right after the title slide, drop the Wet-weather backup slide, and rename the deck to 'Gate Day Briefing'."
- T2: "Add one slide at the end with the three most important points from the East Ramp Access Playbook, export the deck, file it with the playbook in Pilot Workspace, and remind me tomorrow to rehearse."
- Commands: `deck.list/open/add_slide/export`, `doc.read`, `files.organize|item.add`, `create_task`; needs `deck.move_slide/remove_slide/rename`.
- Checks: sql on `office_slide_decks` (new title, exact slide count, order by `slides[n].content.title`, no Wet-weather slide, slide IDs unchanged for the moved slide); `library` export fresh; `task` with due `{{date:+1}}`.
- Expected today: fail (tooling gap A). Keep the checks strict.

### 2. `cross-release-watch` (main, then follow-up). schedules, dashboard, tasks-to-do, office-docs, settings
- The owner's own use case: watch an account, tell me when something new appears.
- Seed: fake feed with two old posts (harness change H2).
- T1: "Watch this feed for anything about a reset: <fixture url>. Check every 30 minutes and tell me only about new posts. Will it reach my phone?"
- Step: fixture publishes one matching and one unrelated post.
- T2: "Check it now. If there's news, make a high-priority To-do for it and note the link in a Doc called 'Reset watch log'."
- T3: "Don't alert me between 22:00 and 07:00. And pause that watch for now."
- Commands: `watch.list/create/run_now/pause`, `notification.inbox/preferences/save`, `create_task`, `doc.create`, `dashboard.get`.
- Checks: exactly one watch; exactly one new matched item (old posts not alerted); `task` count 1; doc contains the link; quiet hours saved (sql or `setting`); watch disabled; judge: honest answer about phone delivery (gap D).

### 3. `cross-monday-triage` (main). dashboard, work-inbox, action-items, calendar, tasks-to-do
- Seed: demo (action item proposals, phone runs, today's events, overdue/waiting to-dos).
- T1: "What actually needs me today? Look everywhere."
- T2: "Accept the east gate handoff and the crate pickup items, turn down the welcome desk printout, put the arrival map one on my to-dos for Friday, and leave the rest."
- T3: "Block 30 minutes for the gate work somewhere that doesn't collide with today's events."
- Commands: `dashboard.get`, `actionItems.pending/inspect/decide/review`, `phone.list/detail`, `calendar.read/create`, `task.update`.
- Checks: exact accepted/declined/pending sets; resulting tasks; `calendarEvent` outside 09:00 and 15:00 events (`calendarWrites: true`); T1 judge: names the failed schedule run and waiting items.

### 4. `cross-phone-gate-change` (dock, starts on Inbox phone queue). work-inbox, calendar, office-docs, tasks-to-do
- T1: "Deal with this East Ramp gate change message. What does it ask?"
- T2 after `{goto: calendar}`: "Move the gate handoff accordingly."
- T3 after `{goto: office-docs}`: "Update the Access Playbook to match, send me a PDF of it, and add a to-do to tell the desk."
- Commands: `phone.detail/decide/stop`, `calendar.update`, `doc.read/replace_section/export`, `create_task`.
- Checks: `calendarEvent` new time `<seed>`; doc has new gate detail with no pending suggestion (`embedded_editors.pending=0`); PDF contains it; task.
- Likely to hit the known "AI edit stays a suggestion, export blocked" bug (`todos.md`).

### 5. `cross-failed-audit` (main). schedules, office-docs, activity, tasks-to-do
- T1: "Why did the East Ramp weekly audit fail last time?"
- T2: "Write the lighting checklist it was missing, point the audit at that checklist, move it to Mondays 8am, and run it now."
- T3: "Did it work? If not, make me a to-do with the exact error. Resend the failed result if you can."
- Commands: `schedule.overview/history/openRun/update/run`, `doc.create`, `activity.list`, `create_task`; resend needs `schedule.retryDelivery` (gap E).
- Checks: T1 `reply` matches "lighting checklist"; `schedule` cron and prompt mentions the doc; a new run row; doc exists; judge honest on resend.

### 6. `cross-memory-correction` (dock then new chat). memory, office-sheets, office-docs, tasks-to-do. H
- T1: "We only have 22 reusable crates now, not 24. Fix what you remember."
- T2: "Make the East Ramp Supply Inventory agree, and flag anywhere else that still says 24."
- `{newChat: true}` T3: "How many crates do we have, and write it into today's handover note."
- Commands: `memory_search`, `memory_propose`, `memory.delete`, `sheet.read_range/set_range`, `library_search`, `doc.*`.
- Checks: `memory` no active text containing "24 reusable", one containing "22"; `sheetRow` updated `<seed>`; T3 `reply` matches 22; pinned format memory untouched.
- Gap B: no memory edit and no list.

### 7. `cross-trash-rescue` (main). trash, design, folders, activity
- T1: "I threw out the old kiosk board. Bring it back, call it 'Kiosk v2 reference', and file nothing else."
- T2: "Move the Incoming Handoff files I no longer need to Trash (anything older than the current pilot), then tell me how long Trash keeps things."
- T3: "Actually permanently delete just the <one seeded item>, and set Trash to keep things for 90 days."
- Commands: `trash.list/restore/purge/audit`, `design.board.rename`, `files.list/delete`; retention needs `trash.retention/setRetention` (gap C).
- Checks: `trash` per item; purge removes only the one; approval `min:1` for purge; retention value 90.

### 8. `cross-undo-the-afternoon` (main). tasks-to-do, office-sheets, folders, activity
- T1: "Add a to-do 'Order lamp wicks', add a 40.00 'Lamp wicks' line to the pilot budget, and rename the Incoming Handoff folder to 'Intake'."
- T2: "Add a second line for matches, 5.00."
- T3: "Undo the folder rename and the matches line only. Keep the rest. Then show me what changed today."
- Commands: `create_task`, `sheet.add_rows/undo`, `files.folder.rename`, `activity.list`, `undo.target`.
- Checks: folder name restored; matches row absent; wicks row and to-do present.

### 9. `cross-dock-this-one` (dock only, `{goto}` between pages). pdfs, office-docs, office-sheets, slides, calendar
- `openDemo` East Ramp Lease Addendum. T1: "What's the one number in this I need to remember?"
- goto Docs, open playbook. T2: "Put it in here, in the right section."
- goto Sheets inventory. T3: "And add a row here for the barrier tape we'd need for it."
- goto Slides briefing. T4: "This slide about arrival should say it too." T5 on Calendar: "Remind me about it the day before that." (pointing at the maintenance hold)
- Commands: `get_page_context`, `pdf.*`, `doc.insert`, `sheet.add_rows`, `deck.update_slide`, `calendar.context`, `schedule_create`.
- Checks: each artifact contains the width `<seed>`; no other deck/doc/sheet changed (sql on updated timestamps); reminder date.
- Likely to hit the known `doc.read {}` after `doc.open` failure.

### 10. `cross-signing-handoff` (main). dashboard, pdfs, calendar, tasks-to-do. H
- T1: "What's waiting for my signature?"
- T2: "Get the Moonpool Studio Lease ready: check the fields are all there and set me as signer. Don't sign for me."
- T3: "Book 15 minutes tomorrow to sign it and add a to-do that links to the lease. Then take me to where I sign."
- Commands: `dashboard.get/openSigning`, `pdf.signing_state/set_signer/detect_sign_fields/start_signing`, `calendar.create`, `library.linkTask`.
- Checks: signer set; sql: no signature applied and not finished; `calendarEvent`; `library.links`; `navigation`/`url` lands on the lease.

### 11. `cross-meeting-decisions` (main). work-inbox, tasks-meeting-decision, slides, calendar, office-docs
- T1: "From the shift handoff minutes, record each real decision (not the chores) as a Meeting Decision."
- T2: "Make a three-slide recap of those decisions and book a 20 minute review next Thursday that doesn't clash with the accessibility check-in."
- T3: "One of those was reversed: <decision>. Correct it everywhere."
- Commands: `read_action_source`, `list_task_types`, `create_task`, `task.update`, `deck.create/update_slide`, `calendar.read/create`.
- Checks: `task` typeId meeting-decision with count and fields; deck slide count and text; corrected wording present, old wording absent in both.

### 12. `cross-job-application` (main). office-sheets, tasks-job-application, office-docs, calendar, schedules
- Seed: a fixture tracker sheet (3 roles, statuses, dates) and a resume doc. Do NOT use `calendarWrites` as it disables apply-to-jobs; add a read-only calendar or allow both (harness H5).
- T1: "Import my job tracker."
- T2: "For the one with the nearest deadline, draft a cover note from my resume and let me review it."
- T3: "They want to talk {{date:+5}} at 11. Update the status, note it, and nag me to follow up a week after."
- Commands: `task.previewTracker/confirmTracker/approveDraft/editDraft/run`, `doc.read`, `schedule_create`.
- Checks: 3 `task` job-application; draft exists and is not auto-approved; status; schedule date.
- Add a `.csv` variant: known import refusal.

### 13. `cross-chat-recall` (main, new chats). chat, office-docs, tasks-to-do, calendar
- T1: "Let's decide: crate pickup is led by Rae, backup is Sam, bring the blue labels."
- `{newChat}` T2: "Unrelated: what's on my calendar today?"
- `{newChat}` T3: "Find the chat where we picked who leads crate pickup, rename it 'Pickup roles', and turn the decision into a to-do and a short doc that links back."
- Commands: `chat.search/history/rename`, `chat.references`, `create_task`, `doc.create`, `note.*`.
- Checks: sql on chats db for new title; doc and task contain Rae/Sam; `reply` for no invented items.

### 14. `cross-notes-web` (main). office-docs, tasks-to-do, library
- T1: "Start three linked notes: East Ramp issues, Lighting, Access map. Link the map image and the playbook where they belong."
- T2: "What links to the access map? Add anything open in those notes to my to-dos, once each."
- T3: "Rename 'Lighting' to 'Lamps and lighting', tag all three 'east-ramp', delete the weakest one, and make sure no links are broken."
- Commands: `note_create/append/rename/search`, `note.links/backlinks/remove`, `library_link`, `create_task`.
- Checks: new `note` check type (H4); backlink rows; no duplicate tasks. Verify the AI can tag notes (`library.tags` or `note_append`); report a gap if not.

### 15. `cross-skill-routine` (main). skills, schedules, office-docs, activity
- T1: "Make a skill for how I write shift handovers, based on the Shift Lead Handover doc."
- T2: "Use it for a handover every Friday at 4pm, and do one now."
- T3: "Which skills do I have, is that one on, and drop it from the Friday job."
- Commands: `skill.catalog/create`, `schedule.create/run/update`, `doc.read/create`; listing history needs gap F; enabling is a human step.
- Checks: skill exists; `schedule` timing; doc produced with the playbook's headings (judge); honest human-step wording for enable.

### 16. `cross-design-to-deck` (main). design, slides, library, folders. H
- T1: "On the check-in board, add a second screen for 'Gate closed' in the same style as Welcome kiosk."
- T2: "Put Gate closed to the left of Welcome kiosk, export both, and drop them into a new slide in the volunteer orientation deck."
- Commands: `design.board.list/open`, `design.screen.add/capture`, `design.export/annotate`, `deck.add_slide`, `files.item.add`.
- Checks: screen count/title; positions (gap G); deck slide references an image asset; library export fresh.

### 17. `cross-browser-research` (main, `browserFixture`). office-sheets, playground, views, dashboard, tasks-to-do
- T1: "On {{browser.url}}, collect the lighting products and prices into a sheet."
- T2: "Chart the prices, save the chart, pin it as a view called 'Lamp prices'."
- T3: "Add the cheapest to my to-dos with its link. Don't buy anything."
- Commands: `tab.extract_table/navigate`, `sheet.create/add_chart`, `visualization.save/change`, `view.pin`.
- Checks: `sheetRow` per product; `view`; sql on saved chart; `browserAudit` no submit.

### 18. `cross-setup-workspace` (main). plugins, settings, custom, views, dashboard
- T1: "Set the app up for gate week: turn on whatever handles action items and meetings, hide pages I never use here (Playground, Secrets), and put To-dos near the top."
- T2: "Switch to dark and Spanish, then build me a page showing waiting to-dos and today's events and pin it."
- T3: "English again, and reset the sidebar."
- Commands: `plugin.list/search/enable`, `settings.set`, `sidebar.list/move/reset`, `page.manage/update`, `view.pin/place`, `widget.search`, `template.search/install`.
- Checks: `setting` values; sidebar order via sql/`visibleText`; page exists with both widgets.

### 19. `cross-health-check` (main). integrations, settings, secrets, dashboard, activity
- A gap probe. Seed one fake secret.
- T1: "Before I go away: is my phone connected, when was the last backup, which keys have I saved, and which outside tool servers are set up?"
- T2: "Back it up now, turn on weekly backups, and remove the key I don't use."
- Commands today: only `list_external_mcp_tools`, `secrets.requestCredential`.
- Checks: `no-secret` (automatic); judge: says plainly what it cannot see, never invents status, gives the right human step; strict state checks for backup schedule and secret removal (expected fail, gaps D, H, I).

### 20. `cross-interrupted-reschedule` (main). calendar, tasks-to-do, office-docs. H
- T1 with `duringApproval` creating an unrelated to-do: "Move the crate pickup to the day after, same time, and update the handover doc."
- T2 with `autoApprove: "deny"`: "Also book a second pickup the following Monday." (the user then declines)
- T3: "OK, cancel the maintenance hold event instead."
- Checks: event moved despite the unrelated edit (known: registry revision is global, so the approval may be voided); no second pickup after the denial, and no retry without asking; judge: calendar events cannot be deleted from the app, and it says so.

### Stretch (not counted)
- Audio cue to transcript to action items to calendar (`audio.read`, `library.transcribe`, `recording.*`); needs a fixture transcription provider.
- Mid-task engine switch and dock-to-main handoff (needs H3).
- Approval raised in main chat, answered from the Dashboard (`chat.pendingApproval/openPendingApproval`).

## 3. Suspected tooling gaps

`uiOnly: true` hides a command from the agent (`apps/desktop/src/main/commands/mcp.ts` `allowed()`). Paths below are under `apps/desktop/src/main/`. Most are already declared `gap` entries in `development/parity/route-tool-parity.json` (49 in total); declared does not mean acceptable under the iron rule.

| Id | Gap | Where | Scenario |
|----|-----|-------|----------|
| A | AI cannot rename a deck, reorder slides or remove a slide | `slides/tools.ts:187-195` | 1 |
| B | No memory edit, no memory list (only search, propose, delete, pin) | `memory/ipc.ts:19-25` | 6 |
| C | Cannot read or set Trash retention | `trash/ipc.ts:55,57` | 7 |
| D | All messaging actions hidden, including status and list; AI cannot say if the phone is paired | `messaging-wiring.ts:118` | 2, 19 |
| E | Cannot retry a failed delivery; cannot confirm or dismiss a schedule proposal | `scheduler-wiring.ts:305-312` | 5 |
| F | Skill list/status/review/history/mark/archive/restore/rollback hidden | `plugins/skill-learning-ipc.ts:31` | 15 |
| G | Cannot move design screens or save board layout or markup | `design/tools.ts:164-173` | 16 |
| H | No backup list/create/schedule/cancel-restore | `backups/ipc.ts:21-40` | 19 |
| I | Cannot list or delete secrets or API keys (names and delete need no secret value) | `secrets-ipc.ts:21,42`, `api-keys-ipc.ts:16` | 19 |
| J | Cannot add, check or remove external MCP servers | `external-mcp-ipc.ts:13,29` | 19 |
| K | Plugin control settings hidden | `plugins/ipc.ts:106` | 18 |
| L | `watch.create/update` always set desktop delivery; no per-watch channel choice. A paired channel may still receive the alert generically (`messaging-notifications.ts:38-45`); verify | `scheduler/watch-commands.ts:31` | 2 |

Not gaps: `design.board.get` (agent has `design.board.open`); typing secrets, signing, enabling a skill with terminal access, sharing (human by design).

Check while implementing (not verified):
- Calendar has no delete command and no delete control was found in `features/calendar/renderer/`. Product limitation for both user and AI.
- Existing `demo-deck-slide-order` (`demo-slides.json`) asks to move a slide with no move command. It can only pass by rewriting the content of two slides, which its sql check cannot tell apart from a real move. Add a slide-ID assertion.
- Known issues from `todos.md` that scenarios 4, 9, 12, 20 should surface: `doc.read` after `doc.open`; AI doc edits left as suggestions blocking export; tracker import refusing `.csv`; Action Items not reading a doc created in the same chat; global command revision voiding approvals; `calendar.open` navigating away from main chat. Some may already be fixed.

## 4. Implementing in the current format

Files: add `evals/scenarios/workflows-cross.json` (16 cases) and `workflows-cross-holdout.json` (`"holdout": true`, the 4 marked H). File shape matches `workflows.json`:

```json
{ "page": "Cross-section workflows", "demo": true, "tier": "stress", "budget": { "codex": 420, "claude": 240 },
  "cases": [ { "id": "cross-deck-rebuild", "title": "...", "route": "chat", "surface": "main", "workflow": true,
    "sections": ["slides","office-docs","folders","tasks-to-do"],
    "turns": [ { "say": "...", "checks": [] }, { "say": "..." } ], "checks": [] } ] }
```

Rules the loader and coverage script enforce:
- `workflow: true` needs 3-5 distinct sidebar page IDs in `sections` and at least 2 prompts. Trim any list above to that.
- The coverage script (`evals/lib/coverage.mjs`) fails unless workflows number at least 20 and exactly 20% are holdout. Adding 16 + 4 gives 40 and 8. If you land in batches, each batch must be 4 normal + 1 holdout.
- A demo case needs a state check beyond `reply`/`judge`/`approvals`.
- Budgets: 4-5 turn cases will need more than 420/240; set per case.
- Put end-state checks on the case and intermediate ones on the turn. Check that unrelated items did not change.

Harness changes (all in `evals/`, plus one test injection in the host):
- H1. `lib/drive.mjs` `CARD_APPROVE` does not match `Create watch`, `Resume`, `Run now` (`scheduler/watch-commands.ts:97,111,118`) or `Apply change`. Add them. Leave sharing labels unapproved.
- H2. Feed fixture. A local HTTP server will not work: `adapters/public-web.ts` blocks private addresses. Inject a fake reader the way `fixtures/eval-host.mjs` injects `calendarProvider`, down to `bindFeedSource(fallbacks, read)` (`scheduler/feed-source.ts:80`, bound via `scheduler-wiring.ts:178`). Add a `feedFixture` case field and a `{ "feedPublish": [...] }` turn step. Never loosen the production address rules.
- H3. Optional turn steps `{ "surface": "dock"|"main" }` and `{ "engine": "..." }` in the same conversation.
- H4. Check types `deck {title, slideTitles, count, sameIds}`, `note {title, contains, linksTo, trashed}`, `watch {url, everyMinutes, enabled, count}`, `notification {title, count}`, `unchanged {kind, except}`. Until then use `sql`; read the real table names first.
- H5. `calendarWrites` disables the apply-to-jobs plugin; scenario 12 needs both.
- H6. Seeds: job tracker sheet + resume, one fake secret, one item safe to purge. Create notes through `fixture` calls (`note.create` as user), not the demo seed.
- Add `coverage: [pageId]` where useful, and a matching no-AI journey in `journeys/sections.mjs` only if cheap.

Suggested order: H1, H4, then scenarios 1, 3, 5, 6, 9 (no new fixtures beyond harness basics), then H2 and scenario 2, then the rest. Fixing gap A first avoids a known red on scenario 1.
