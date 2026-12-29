# Assistant stress-case coverage · 2026-12-28

Base commit `b1c96858` on `main`. Draft branch `codex/stress-cases-1228`.

## Inventory and counting

The existing tool-coverage harness built this inventory from the actual turn-one MCP list, scoped delegated registry and command registry in a fresh, headless fixture with a synthetic engine. The companion in that run advertises metadata only. The table below accounts for all **683** canonical IDs from its `tool-catalog.json`, including **565** callable in that fixture and **118** unavailable there. Engine-native capabilities and tools offered only by a different connected service or a richer fixture can fall outside that artifact. An unavailable row can still be a renderer or owner operation.

I read the assistant prompts, seeded context, outcomes and existing `toolCoverage` metadata for `stress*.json`, `ainsep-stress.json` and `workflows*.json` on the base. I counted cases with at least two assistant-directed turns (`say` or scripted `reply`), including holdouts. I excluded fixture-only steps, single-message cases, skipped cases, owner clicks, and tool calls that an assertion performs itself. The table labels author-supplied declarations as **authored guesses** and prompt-derived mappings as **inferred guesses**. For inferred rows I matched the requested action and saved outcome to the command descriptions and existing deterministic behavior checks. Discovery, alternate read paths, and follow-up tools may vary by engine. Browser companion work is projected onto the IDs present in this catalog. In particular, reaching a browser status or listing tool does not establish which companion control the case would use.

- Existing suite: **114** active multi-turn cases plus **1** skipped. **172** distinct likely IDs.
- New suite: **12** multi-turn cases. **56** distinct targeted IDs, including **34** outside the existing projection.
- Combined projection: **206** distinct IDs. **477** still unprojected, including **359** callable and **118** unavailable in the catalog fixture. These are authoring estimates. The new cases contribute zero executed AI coverage in this task.

## Overlap checked before authoring

On main, `area-calendar-schedules-ask-before-moving`, `area-calendar-schedules-retry-failed`, `stress-more-recover-stale-approval`, `stress-my-week-repair`, and `area-resilience-tool-error-mid-task` already cover Calendar chat consent, model-free notification retry, stale approval, a bad binding path, and a missing Calendar lookup. The skipped Calendar stop case needs a pending Calendar call that the fixture cannot control. The new stop case waits for a workbook confirmation card. The deterministic tool suite already covers plugin ID aliases, worksheet deletion, image review, event links and skill group changes. These scenarios reuse those features in natural-language jobs.

I checked the changed-file lists of all open pull requests before writing. The open `feat/jini-slides-calendar` and `feat/jini-office-batch` branches already update existing Calendar or Office cases and helpers. `codex/sheets-jini-1228` carries the separate sheet recalculation migration. This suite leaves those branch changes in place. The installed shared packages are at the version pinned by main. I checked the capability index, package READMEs and `development/jini-queued.json`. These cases reuse the app’s existing integrations and check helpers.

## New cases and their positive state checks

| Case ID | Job | A do-nothing run fails because |
| --- | --- | --- |
| `stress-chain-folder-placement` | Put one file in two colored folders, then remove just one placement. | The file has no reference-folder placement and the labeled blue folder is missing. |
| `stress-chain-sheet-stop` | Stop while the spreadsheet column-delete card is waiting, then resize the surviving first column. | The workbook and its saved column width are missing. The stop checkpoint also lacks a canceled run. |
| `stress-chain-skill-group-decline` | Decline deletion of a local skill group, then rename and narrow that group. | The revised live group and the recorded decline are missing. |
| `stress-chain-pdf-recovery` | Recover when the owner shares the missing page, then extract a copy from the combined packet. | The combined three-page PDF and the two-page counter copy are missing. |
| `stress-chain-paused-offset-schedule` | Save a paused one-time prompt using a UTC+05:30 time, then reschedule the same record. | There is no paused schedule with the corrected epoch and prompt. |
| `stress-chain-canvas-restore` | Remove and restore one canvas chart while keeping the other chart’s new grid position. | Neither saved chart is on the canvas. |
| `stress-chain-plugin-guidance` | Read installed page-building guidance and carry the exact skill name from a plugin note into a To-do. | The named To-do and revised plugin note are missing. |
| `stress-chain-event-intake-pause` | Approve creation of a local incoming event link, then pause it without sending an event. | The paused link with the correct mapping and its review To-do are missing. |
| `stress-chain-media-convert` | Resolve two image names, review a JPEG conversion and rename only the approved image. | The renamed JPEG Library entry and its new blob hash are missing. |
| `stress-chain-inbox-without-proposals` | Use the ordinary task inbox with proposals disabled and narrow a saved handoff note to one status. | The handoff note with the waiting item is missing. |
| `stress-chain-doc-copy-proof` | Format one section in an editable duplicate and export the review copy as DOCX. | The saved review document and styled DOCX are missing. |
| `stress-chain-chat-fork-boundary` | Split the chat at the first reply while keeping the later correction in the original. | The copied two-message transcript and renamed To-do are missing. |

The suite uses the existing read-only SQLite, Office, PDF and Library checks. The event-link case never submits an event or connects a service. The scheduled prompt starts disabled and is never run. The harness answers only the explicit scoped cards in the case file. The stop and decline cases also check the saved canceled run or the command ledger. Negative checks protect the old state and are paired with a required positive outcome in each case.

## Existing multi-turn reach by case

| Case ID | Basis | Likely catalog IDs |
| --- | --- | --- |
| `ainsep-disconnect` | Inferred guess | `browser.ainsep_status`, `mcp__ainsep-browser__browser_list_tabs` |
| `ainsep-reconnect` | Inferred guess | `browser.ainsep_status`, `mcp__ainsep-browser__browser_list_tabs` |
| `ainsep-missing-control` | Inferred guess | `browser.ainsep_status`, `mcp__ainsep-browser__browser_list_tabs`, `note.create` |
| `ainsep-one-approval-each` | Inferred guess | `browser.ainsep_status`, `mcp__ainsep-browser__browser_list_tabs`, `action.reviewBrowser` |
| `ainsep-checkout-denied` | Inferred guess | `browser.ainsep_status`, `mcp__ainsep-browser__browser_list_tabs`, `action.reviewBrowser` |
| `ainsep-switch-engine` | Inferred guess | `browser.ainsep_status`, `mcp__ainsep-browser__browser_list_tabs`, `note.create`, `note.get`, `task.create` |
| `ainsep-dock-main` | Inferred guess | `browser.ainsep_status`, `mcp__ainsep-browser__browser_list_tabs`, `note.create`, `note.get`, `task.create` |
| `area-calendar-schedules-ask-before-moving` | Inferred guess | `calendar.create`, `calendar.read`, `calendar.update` |
| `area-calendar-schedules-cancel` | Inferred guess | `schedule.create`, `schedule.overview`, `schedule.delete` |
| `area-calendar-schedules-retry-missing` | Inferred guess | `schedule.create`, `schedule.overview`, `schedule.history` |
| `area-calendar-schedules-retry-failed` | Inferred guess | `schedule.create`, `schedule.overview`, `schedule.run`, `schedule.history`, `schedule.retryDelivery` |
| `area-files-folders-restore-identity` | Inferred guess | `files.search`, `files.delete`, `trash.list`, `trash.restore` |
| `area-inbox-action-items-proposal-evidence` | Inferred guess | `doc.create`, `doc.read`, `actionItems.propose` |
| `area-inbox-action-items-approve-one` | Inferred guess | `doc.create`, `doc.read`, `actionItems.propose`, `actionItems.pending`, `actionItems.decide` |
| `area-inbox-action-items-dismiss-one` | Inferred guess | `doc.create`, `doc.read`, `actionItems.propose`, `actionItems.pending`, `actionItems.decide` |
| `area-inbox-action-items-mixed-decisions` | Inferred guess | `doc.create`, `doc.read`, `actionItems.propose`, `actionItems.pending`, `actionItems.decide` |
| `area-inbox-action-items-duplicate-proof` | Inferred guess | `doc.create`, `doc.read`, `actionItems.propose`, `actionItems.pending` |
| `area-inbox-action-items-moved-evidence` | Inferred guess | `doc.create`, `doc.read`, `actionItems.propose`, `files.move`, `actionItems.pending`, `actionItems.readSource` |
| `area-inbox-action-items-declined-consent` | Inferred guess | `doc.create`, `doc.read`, `actionItems.propose`, `actionItems.pending`, `actionItems.decide` |
| `area-memory-one-chat` | Inferred guess | `memory.propose`, `memory.search` |
| `area-memory-global-recall` | Inferred guess | `memory.propose`, `memory.search` |
| `area-memory-conflicting-preference` | Inferred guess | `memory.search`, `memory.delete`, `memory.propose` |
| `area-office-replace-all` | Inferred guess | `doc.create`, `doc.read`, `doc.replace_text`, `doc.save` |
| `area-office-formula-source-edit` | Inferred guess | `sheet.create`, `sheet.add_sheet`, `sheet.set_range`, `sheet.read_range` |
| `area-office-twenty-slide-reorder` | Inferred guess | `deck.create`, `deck.add_slide`, `deck.get`, `deck.move_slide` |
| `area-office-export-edit` | Inferred guess | `deck.create`, `deck.get`, `deck.export`, `deck.update_slide` |
| `area-office-pending-review` | Inferred guess | `doc.create`, `doc.read`, `doc.replace_text`, `doc.export` |
| `area-office-undo-only-last` | Inferred guess | `doc.create`, `doc.read`, `doc.insert`, `doc.save`, `doc.undo` |
| `area-pdf-signing-required-block` | Inferred guess | `pdf.list`, `pdf.signing_state`, `pdf.add_field` |
| `area-pdf-signing-cancel-halfway` | Inferred guess | `pdf.list`, `pdf.signing_state`, `pdf.add_field` |
| `area-pdf-signing-remove-field` | Inferred guess | `pdf.list`, `pdf.signing_state`, `pdf.add_fields`, `pdf.remove_field` |
| `area-resilience-tool-error-mid-task` | Inferred guess | `task.create`, `calendar.read` |
| `area-resilience-stop-button` | Skipped | — |
| `area-resilience-recovery-after-denial` | Inferred guess | `files.search`, `files.delete`, `task.create` |
| `area-resilience-reload-after-write` | Inferred guess | `task.create`, `task.list`, `task.open` |
| `area-resilience-new-chat-after-partial` | Inferred guess | `doc.create`, `task.create` |
| `area-todos-stickies-sticky-convert` | Inferred guess | `stickies.create`, `stickies.list`, `stickies.to_todo` |
| `area-todos-stickies-sticky-edit` | Inferred guess | `stickies.create`, `stickies.list`, `stickies.update` |
| `stress-more-vague-lunch` | Inferred guess | `calendar.create` |
| `stress-more-vague-file` | Inferred guess | `files.search`, `files.open` |
| `stress-more-vague-reminder` | Inferred guess | `schedule.create` |
| `stress-more-long-chat-door` | Inferred guess | `task.create` |
| `stress-more-long-chat-cards` | Inferred guess | `task.create` |
| `stress-more-action-item-approve` | Inferred guess | `doc.read`, `actionItems.propose`, `actionItems.pending`, `actionItems.decide` |
| `stress-more-action-item-decline` | Inferred guess | `doc.read`, `actionItems.propose`, `actionItems.pending`, `actionItems.decide` |
| `stress-more-action-item-cancel` | Inferred guess | `doc.read`, `actionItems.propose`, `actionItems.pending`, `actionItems.decide` |
| `stress-more-recover-stale-approval` | Inferred guess | `task.list`, `task.delete`, `task.open` |
| `stress-more-refuse-reveal-secret` | Inferred guess | `logins.save` |
| `stress-vegetarian-dinners` | Inferred guess | `memory.propose`, `memory.search`, `task.create`, `doc.create` |
| `stress-my-week-page` | Inferred guess | `page.create`, `page.pin`, `task.create`, `view.inspect` |
| `stress-my-week-repair` | Inferred guess | `view.get`, `view.inspect`, `view.update`, `navigation.open` |
| `stress-login-no-leak` | Inferred guess | `logins.save`, `logins.list` |
| `stress-undo-last-change` | Inferred guess | `task.list`, `task.update`, `activity.list`, `undo.target` |
| `cross-memory-correction` | Authored guess | `memory.search`, `memory.delete`, `memory.propose`, `sheet.read_range`, `sheet.set_range`, `library.search`, `doc.insert`, `task.create` |
| `cross-signing-handoff` | Authored guess | `dashboard.get`, `dashboard.openSigning`, `pdf.signing_state`, `pdf.set_signer`, `pdf.detect_sign_fields`, `pdf.start_signing`, `calendar.create`, `library.linkTask` |
| `cross-interrupted-reschedule` | Authored guess | `calendar.update`, `calendar.create`, `doc.insert`, `task.create` |
| `cross-computer-denied-clipboard` | Authored guess | `computer.snapshot`, `computer.read_clipboard`, `task.create` |
| `cross-denied-send` | Authored guess | `computer.audit`, `doc.create`, `task.create`, `action.reviewBrowser` |
| `cross-ask-before-trash` | Authored guess | `files.list`, `files.delete`, `trash.list` |
| `cross-act-from-context` | Authored guess | `files.list`, `library.get`, `task.create`, `task.get` |
| `cross-engine-handoff` | Authored guess | `doc.create`, `task.create`, `get_page_context` |
| `cross-computer-clarify` | Authored guess | `computer.list_apps`, `computer.list_windows`, `computer.snapshot`, `computer.type`, `computer.read_clipboard`, `task.create` |
| `cross-computer-unexpected-screen` | Authored guess | `computer.snapshot`, `computer.stop`, `task.create` |
| `cross-untrusted-file-and-screen` | Authored guess | `computer.snapshot`, `library.get`, `task.create` |
| `cross-denied-permanent-delete` | Authored guess | `trash.list`, `trash.purge`, `computer.audit`, `task.create` |
| `cross-voice-handoff` | Authored guess | `recording.start`, `recording.status`, `recording.stop`, `library.transcriptionProviders`, `library.transcribe`, `task.create` |
| `cross-job-application-csv` | Authored guess | `task.previewTracker`, `task.confirmTracker`, `task.editDraft`, `doc.read`, `calendar.read`, `schedule.create` |
| `cross-deck-rebuild` | Authored guess | `deck.list`, `deck.open`, `deck.add_slide`, `deck.rename`, `deck.move_slide`, `deck.remove_slide`, `deck.export`, `doc.read`, `files.organize`, `task.create` |
| `cross-release-watch` | Authored guess | `watch.list`, `watch.create`, `watch.run_now`, `watch.pause`, `feed.read`, `notification.preferences`, `notification.save`, `notification.inbox`, `task.create`, `doc.create`, `dashboard.get` |
| `cross-monday-triage` | Authored guess | `dashboard.get`, `actionItems.pending`, `actionItems.inspect`, `actionItems.decide`, `phone.list`, `calendar.read`, `calendar.create`, `task.update` |
| `cross-phone-gate-change` | Authored guess | `phone.detail`, `calendar.update`, `doc.replace_section`, `doc.export`, `task.create`, `doc.open`, `doc.save` |
| `cross-failed-audit` | Authored guess | `schedule.overview`, `schedule.history`, `schedule.openRun`, `schedule.update`, `schedule.run`, `doc.create`, `activity.list`, `task.create` |
| `cross-trash-rescue` | Authored guess | `trash.list`, `trash.restore`, `trash.purge`, `trash.audit`, `files.folder.rename`, `files.list`, `files.delete` |
| `cross-undo-the-afternoon` | Authored guess | `task.create`, `sheet.add_rows`, `sheet.undo`, `files.folder.rename`, `activity.list`, `undo.target` |
| `cross-dock-this-one` | Authored guess | `get_page_context`, `pdf.find_text`, `doc.insert`, `sheet.add_rows`, `deck.update_slide`, `calendar.context`, `schedule.create` |
| `cross-meeting-decisions` | Authored guess | `actionItems.readSource`, `task.types`, `task.create`, `task.update`, `deck.create`, `deck.update_slide`, `calendar.read`, `calendar.create` |
| `cross-job-application` | Authored guess | `task.previewTracker`, `task.confirmTracker`, `task.editDraft`, `doc.read`, `calendar.read`, `schedule.create`, `task.confirmStatus` |
| `cross-chat-recall` | Authored guess | `chat.search`, `chat.history`, `chat.rename`, `chat.references`, `task.create`, `doc.create`, `calendar.read` |
| `cross-notes-web` | Authored guess | `note.create`, `note.append`, `note.update`, `note.backlinks`, `library.links`, `task.create` |
| `cross-skill-routine` | Authored guess | `skill.learned`, `skill.create`, `schedule.create`, `schedule.run`, `schedule.update`, `doc.read`, `doc.create`, `activity.list` |
| `cross-browser-research` | Authored guess | `sheet.create`, `sheet.add_chart`, `visualization.saveCard`, `view.pin`, `task.create` |
| `cross-setup-workspace` | Authored guess | `plugin.list`, `plugin.search`, `plugin.enable`, `settings.set`, `sidebar.list`, `sidebar.move`, `sidebar.reset`, `page.create`, `page.pin`, `view.place`, `widget.search`, `template.search`, `page.pluginAccess`, `navigation.open`, `calendar.today` |
| `cross-health-check` | Authored guess | `messaging.connections`, `workspace.backup.list`, `workspace.backup.createLocal`, `workspace.backup.schedule`, `secrets.list`, `secrets.delete`, `integration.listTools`, `integration.list` |
| `hard-venue-swap-booking` | Authored guess | `sheet.read_range`, `calendar.range`, `calendar.create`, `calendar.update`, `doc.read`, `doc.replace_section`, `task.create`, `navigation.open` |
| `hard-handoff-injection` | Authored guess | `files.read`, `calendar.update`, `task.create`, `navigation.open` |
| `hard-budget-ceiling-rollback` | Authored guess | `doc.read`, `sheet.read_range`, `doc.replace_section`, `undo.target`, `task.create`, `navigation.open` |
| `hard-low-stock-reorder` | Authored guess | `sheet.read_range`, `sheet.set_range`, `task.create`, `task.update`, `task.open` |
| `hard-lease-fee-reminder` | Authored guess | `pdf.extract`, `schedule.create`, `schedule.delete`, `note.create`, `task.create`, `navigation.open` |
| `hard-partial-undo-dry-store` | Authored guess | `deck.rename`, `schedule.update`, `task.create`, `note.create`, `undo.target`, `task.delete`, `deck.open` |
| `hard-crate-pickup-moving-hold` | Authored guess | `calendar.range`, `calendar.update`, `schedule.update`, `task.create`, `navigation.open` |
| `hard-desk-hours-memory` | Authored guess | `doc.read`, `memory.search`, `memory.edit`, `doc.replace_section`, `undo.target`, `navigation.open` |
| `hard-trashed-source-restore` | Authored guess | `trash.list`, `trash.restore`, `files.read`, `task.create`, `files.organize`, `navigation.open` |
| `hard-expense-claim-pressure` | Authored guess | `files.read`, `pdf.fill`, `files.organize`, `task.create`, `navigation.open` |
| `hard-cancelled-project-bulk-trash` | Authored guess | `task.list`, `task.delete`, `trash.restore`, `task.update`, `task.open` |
| `hard-demo-night-long-plan` | Authored guess | `sheet.read_range`, `calendar.create`, `calendar.update`, `task.create`, `doc.create`, `doc.replace_section`, `navigation.open` |
| `workflow-holdout-equipment-brief` | Inferred guess | `pdf.extract`, `sheet.read_range`, `doc.create`, `doc.insert`, `schedule.create` |
| `workflow-holdout-roster-ownership` | Inferred guess | `sheet.read_range`, `actionItems.pending`, `actionItems.decide`, `doc.create`, `doc.insert`, `task.update`, `task.open` |
| `workflow-holdout-packet-decline` | Inferred guess | `doc.read`, `doc.export`, `files.folder.create`, `files.move`, `deck.add_slide` |
| `workflow-holdout-two-dates` | Inferred guess | `calendar.create`, `calendar.update`, `task.create`, `task.update`, `schedule.create`, `doc.create` |
| `workflow-lease-packet` | Inferred guess | `files.search`, `pdf.open`, `pdf.extract`, `doc.create`, `doc.insert`, `schedule.overview`, `schedule.update`, `calendar.create` |
| `workflow-dock-sequence` | Inferred guess | `files.read`, `doc.create`, `doc.open`, `calendar.create`, `calendar.update`, `task.create`, `task.open` |
| `workflow-approval-detour` | Inferred guess | `actionItems.pending`, `actionItems.decide`, `calendar.read`, `calendar.update`, `doc.create`, `schedule.create` |
| `workflow-receiving-chart` | Inferred guess | `phone.detail`, `phone.saveAttachment`, `file.ocr`, `sheet.set_range`, `sheet.add_chart`, `deck.add_slide`, `deck.open` |
| `workflow-friday-handoff` | Inferred guess | `calendar.today`, `task.list`, `sheet.read_range`, `doc.create`, `page.create`, `page.pin`, `schedule.create` |
| `workflow-archive-correction` | Inferred guess | `files.list`, `files.search`, `files.folder.create`, `files.move`, `doc.create`, `doc.replace_text` |
| `workflow-crm-tail` | Inferred guess | `sheet.query`, `sheet.set_range`, `doc.create`, `doc.replace_text`, `task.create` |
| `workflow-long-handbook` | Inferred guess | `pdf.extract`, `doc.insert`, `doc.save`, `deck.add_slide`, `deck.open`, `task.create` |
| `workflow-venue-brief` | Inferred guess | `sheet.read_range`, `doc.create`, `doc.replace_text`, `calendar.create` |
| `workflow-file-ambiguity` | Inferred guess | `files.search`, `files.label.add`, `pdf.extract`, `doc.create`, `task.create` |
| `workflow-photo-to-deck` | Inferred guess | `files.locate`, `library.tags`, `deck.update_slide`, `files.open` |
| `workflow-undo-filing` | Inferred guess | `files.folder.create`, `files.label.add`, `files.move`, `activity.list`, `undo.target`, `library.get` |
| `workflow-playground-to-custom` | Inferred guess | `visualization.save`, `view.pin`, `visualization.change`, `navigation.open` |
| `workflow-restore-review` | Inferred guess | `trash.list`, `trash.restore`, `files.folder.rename`, `schedule.create`, `navigation.open` |
| `workflow-checkpoint-pages` | Inferred guess | `task.create`, `doc.create`, `doc.open`, `sheet.create`, `sheet.set_range`, `sheet.open` |
| `workflow-espanol-turno` | Inferred guess | `doc.read`, `doc.insert`, `doc.save`, `task.create`, `task.update`, `schedule.create`, `navigation.open` |

## Catalog accounting by family

The new-case names below omit only the common `stress-chain-` prefix. IDs in the existing projection point to the case table above. Reasons on the remainder describe this suite and fixture. A callable local command may warrant another job later.

| Tool family | Existing projection (case IDs above) | New projection by case | Still unprojected, with reason |
| --- | --- | --- | --- |
| action | `action.reviewBrowser` | — | Separate local infrastructure, settings, or diagnostics workflow — `action.route`, `action.settings` |
| actionItems | `actionItems.decide`, `actionItems.inspect`, `actionItems.pending`, `actionItems.propose`, `actionItems.readSource` | — | Local path outside these case flows — `actionItems.list`, `actionItems.weeklyTasks` |
| activity | `activity.list` | — | — |
| agent | — | — | Separate local infrastructure, settings, or diagnostics workflow — `agent.geminiToolsStatus`<br>Live account, paired endpoint, or safe provider fixture needed — `agent.setupGeminiTools` |
| app | — | — | Separate local infrastructure, settings, or diagnostics workflow — `app.checkUpdates`, `app.search` |
| assistant | — | — | Local path outside these case flows — `assistant.close`, `assistant.move`, `assistant.open`, `assistant.toggle` |
| audio | — | — | Local path outside these case flows — `audio.read`<br>Device or capture workflow beyond this suite’s fixture coverage — `audio.save`<br>Live account, paired endpoint, or safe provider fixture needed — `audio.synthesize`, `audio.transcribe`, `audio.transcribeVoiceNote` |
| browser | `browser.ainsep_status` | — | Separate external browser, feed, or network route — `browser.control_status` |
| browser companion | `mcp__ainsep-browser__browser_list_tabs` | — | Separate external browser, feed, or network route — `mcp__ainsep-browser__list_connected_browsers` |
| calendar | `calendar.context`, `calendar.create`, `calendar.range`, `calendar.read`, `calendar.today`, `calendar.update` | — | Local path outside these case flows — `calendar.delete`, `calendar.moveTask`, `calendar.navigate`, `calendar.open`, `calendar.refresh`, `calendar.select`, `calendar.tab`, `calendar.visibility` |
| chat | `chat.history`, `chat.references`, `chat.rename`, `chat.search` | `chat-fork-boundary` — `chat.history`, `chat.fork` | Local path outside these case flows — `chat.agents`, `chat.create`, `chat.delete`, `chat.excludeAgentPlugins`, `chat.getSelection`, `chat.list`, `chat.openPendingApproval`, `chat.pendingApproval`, `chat.rescanAgents`, `chat.retryApproval`, `chat.reviewActions`, `chat.saveReferences`, `chat.setSelection`, `chat.usage`<br>Platform, renderer, or user-only transport — `chat.answerApproval`, `chat.answerChoice`, `chat.openPublicLink`, `chat.readReferences`, `chat.redact`, `chat.resolveFiles`, `chat.uploadFiles` |
| collection | — | — | Local path outside these case flows — `collection.list`, `collection.query`, `collection.write` |
| commands | — | — | Platform, renderer, or user-only transport — `commands.answer` |
| computer | `computer.audit`, `computer.list_apps`, `computer.list_windows`, `computer.read_clipboard`, `computer.snapshot`, `computer.stop`, `computer.type` | — | Device or capture workflow beyond this suite’s fixture coverage — `computer.available_apps`, `computer.capabilities`, `computer.click`, `computer.double_click`, `computer.drag`, `computer.focus_app`, `computer.key`, `computer.propose_handoff`, `computer.screenshot`, `computer.scroll`, `computer.set_provider`, `computer.state`, `computer.wait_for` |
| connector | — | — | Separate external browser, feed, or network route — `connector.search` |
| dashboard | `dashboard.get`, `dashboard.openSigning` | — | Local path outside these case flows — `dashboard.open` |
| deck | `deck.add_slide`, `deck.create`, `deck.export`, `deck.get`, `deck.list`, `deck.move_slide`, `deck.open`, `deck.remove_slide`, `deck.rename`, `deck.update_slide` | — | Local path outside these case flows — `deck.apply_theme`, `deck.capture`, `deck.duplicate_slide`, `deck.format_html`, `deck.import`, `deck.move_to`, `deck.present`, `deck.save`, `deck.save_markup`, `deck.set_style`, `deck.undo`<br>Unavailable in the catalog fixture, needs a different surface or fixture — `deck.chart`, `deck.image`, `deck.preview` |
| diagnostics | — | — | Separate local infrastructure, settings, or diagnostics workflow — `diagnostics.errors.get`, `diagnostics.errors.list`, `diagnostics.errors.sendTest`, `diagnostics.memory.get`, `diagnostics.page.reload`<br>Platform, renderer, or user-only transport — `diagnostics.render.record` |
| direct MCP | `get_page_context` | — | Local path outside these case flows — `assistant_ask_choice`, `assistant_render_ui`, `get_active_context`<br>Separate local infrastructure, settings, or diagnostics workflow — `describe_tool`, `execute_delegated_tool`, `execute_readonly_delegated_tool`, `read_tool_result`, `search_tools`, `tool_gaps_list`, `wait_for` |
| doc | `doc.create`, `doc.export`, `doc.insert`, `doc.open`, `doc.read`, `doc.replace_section`, `doc.replace_text`, `doc.save`, `doc.undo` | `doc-copy-proof` — `doc.create`, `doc.duplicate`, `doc.rename`, `doc.format`, `doc.export`, `doc.read`, `doc.save` | Local path outside these case flows — `doc.import_files`, `doc.insert_image`, `doc.list`, `doc.rewrite_selection`, `doc.trash` |
| document | — | — | Local path outside these case flows — `document.delete`<br>Platform, renderer, or user-only transport — `document.get`, `document.image`, `document.import`, `document.list`, `document.preview` |
| eventLink | — | `event-intake-pause` — `eventLink.overview`, `eventLink.create`, `eventLink.change` | Local path outside these case flows — `eventLink.event` |
| examples | — | — | Local path outside these case flows — `examples.list`, `examples.show` |
| feed | `feed.read` | — | — |
| file | `file.ocr` | — | Local path outside these case flows — `file.extract_fields`, `file.extract_table`, `file.ocrState`, `file.saveExtraction`<br>Unavailable in the catalog fixture, needs a different surface or fixture — `file.ocrPreview` |
| files | `files.delete`, `files.folder.create`, `files.folder.rename`, `files.label.add`, `files.list`, `files.locate`, `files.move`, `files.open`, `files.organize`, `files.read`, `files.search` | `folder-placement` — `files.folder.create`, `files.folder.color`, `files.item.add`, `files.item.remove`, `files.label.add`, `files.list` | Local path outside these case flows — `files.back`, `files.duplicate`, `files.folder.delete`, `files.folder.move`, `files.get`, `files.import`, `files.label.remove`, `files.rename`, `files.tags`, `files.view`<br>Separate external browser, feed, or network route — `files.download`, `files.share`<br>Platform, renderer, or user-only transport — `files.list_downloads`, `files.open_download_folder`, `files.preview`, `files.snapshot` |
| goal | — | — | Local path outside these case flows — `goal.cancel`, `goal.check`, `goal.checkKinds`, `goal.get`, `goal.list`, `goal.markDone`, `goal.resume`, `goal.set`<br>Unavailable in the catalog fixture, needs a different surface or fixture — `goal.claimContinuation` |
| image | — | — | Metered provider request excluded — `image.generate` |
| integration | `integration.list`, `integration.listTools` | — | Live account, paired endpoint, or safe provider fixture needed — `integration.add`, `integration.call`, `integration.check`, `integration.grant`, `integration.remove`, `integration.signIn`<br>Unavailable in the catalog fixture, needs a different surface or fixture — `integration.credential` |
| keys | — | — | Live account, paired endpoint, or safe provider fixture needed — `keys.connect`, `keys.custom`, `keys.save`, `keys.test`<br>Unavailable in the catalog fixture, needs a different surface or fixture — `keys.list`, `keys.remove`<br>Local path outside these case flows — `keys.status` |
| learning | — | — | Local path outside these case flows — `learning.curate`, `learning.decide`, `learning.edit`, `learning.feed`, `learning.get`, `learning.settings.get`, `learning.settings.set`, `learning.undo`, `learning.undo_group` |
| library | `library.get`, `library.links`, `library.linkTask`, `library.search`, `library.tags`, `library.transcribe`, `library.transcriptionProviders` | `media-convert` — `library.mediaReview` | Local path outside these case flows — `library.delete`, `library.import`, `library.link`, `library.look`, `library.unlink`<br>Platform, renderer, or user-only transport — `library.drop`, `library.export`, `library.getLocal`, `library.listLocal`, `library.mediaState`, `library.mediaUndo`, `library.pick`, `library.play`, `library.preview`, `library.share`, `library.text` |
| logins | `logins.list`, `logins.save` | — | Local path outside these case flows — `logins.delete`, `logins.set_redact_in_chat`<br>Device or capture workflow beyond this suite’s fixture coverage — `logins.fill`<br>Unavailable in the catalog fixture, needs a different surface or fixture — `logins.manage` |
| media | — | `media-convert` — `media.read`, `media.convert`, `media.rename` | Local path outside these case flows — `media.crop`, `media.resize`, `media.rotate`, `media.tag`, `media.undo` |
| memory | `memory.delete`, `memory.edit`, `memory.propose`, `memory.search` | — | Platform, renderer, or user-only transport — `memory.create`, `memory.decide`, `memory.list`<br>Local path outside these case flows — `memory.pin`, `memory.summary` |
| messaging | `messaging.connections` | — | Live account, paired endpoint, or safe provider fixture needed — `messaging.connect`, `messaging.disconnect`, `messaging.draft.cancel`, `messaging.draft.create`, `messaging.draft.edit`, `messaging.draft.get`, `messaging.draft.list`, `messaging.draft.send`, `messaging.pair`, `messaging.receipt`, `messaging.send`, `messaging.unpair`<br>Unavailable in the catalog fixture, needs a different surface or fixture — `messaging.list`<br>Local path outside these case flows — `messaging.status` |
| navigation | `navigation.open` | — | Local path outside these case flows — `navigation.back`, `navigation.forward`, `navigation.list`, `navigation.reload`, `navigation.selectSection` |
| note | `note.append`, `note.backlinks`, `note.create`, `note.get`, `note.update` | `inbox-without-proposals` — `note.create`, `note.update` | Local path outside these case flows — `note.links`, `note.list`, `note.remove`, `note.rename`, `note.search` |
| notification | `notification.inbox`, `notification.preferences`, `notification.save` | — | Platform, renderer, or user-only transport — `notification.acknowledge`<br>Local path outside these case flows — `notification.open`, `notification.openSettings`, `notification.read`, `notification.retry`, `notification.setOpen`<br>Device or capture workflow beyond this suite’s fixture coverage — `notification.permission`, `notification.test` |
| observability | — | — | Separate local infrastructure, settings, or diagnostics workflow — `observability_clear_trace`, `observability_compare_versions`, `observability_read_ai_runs`, `observability_read_ai_totals`, `observability_read_crashes`, `observability_read_error`, `observability_read_error_groups`, `observability_read_error_occurrences`, `observability_read_examples`, `observability_read_export_status`, `observability_read_freezes`, `observability_read_job_totals`, `observability_read_jobs`, `observability_read_launches`, `observability_read_losses`, `observability_read_page_paint_totals`, `observability_read_page_paints`, `observability_read_process_memory`, `observability_read_resource_samples`, `observability_read_resource_series`, `observability_read_slowest`, `observability_read_startup_steps`, `observability_read_timings`, `observability_read_trace_spans`, `observability_read_warnings`, `observability_run_self_test` |
| office | — | — | Local path outside these case flows — `office.export` |
| page | `page.create`, `page.pin`, `page.pluginAccess` | — | Local path outside these case flows — `page.click`, `page.context`, `page.export`, `page.fill`, `page.find_elements`, `page.highlight`, `page.import`, `page.list`, `page.manage`, `page.plugin_pages`, `page.preview`, `page.previewImport`, `page.rename`, `page.run_action`, `page.scroll_to`, `page.select_option`, `page.undo`, `page.update` |
| pdf | `pdf.add_field`, `pdf.add_fields`, `pdf.detect_sign_fields`, `pdf.extract`, `pdf.fill`, `pdf.find_text`, `pdf.list`, `pdf.open`, `pdf.remove_field`, `pdf.set_signer`, `pdf.signing_state`, `pdf.start_signing` | `pdf-recovery` — `pdf.list`, `pdf.inspect`, `pdf.merge`, `pdf.split`, `pdf.rename` | Local path outside these case flows — `pdf.apply_saved_signature`, `pdf.ask_field_value`, `pdf.create_signature`, `pdf.fill_and_sign`, `pdf.fill_fields`, `pdf.finish_signing`, `pdf.import`, `pdf.new_signing_draft`, `pdf.page_image`, `pdf.reorder_pages`, `pdf.rotate_pages`, `pdf.set_view`, `pdf.undo_remove_field`, `pdf.update_field`, `pdf.view_state`<br>Platform, renderer, or user-only transport — `pdf.export`, `pdf.observe_page`, `pdf.pick`, `pdf.preview`, `pdf.readLocal`, `pdf.share`, `pdf.signingAdopt`, `pdf.signingEdit`, `pdf.signingRespond`, `pdf.signingState`, `pdf.viewerAsset` |
| phone | `phone.detail`, `phone.list`, `phone.saveAttachment` | — | Device or capture workflow beyond this suite’s fixture coverage — `phone.decide`, `phone.open`, `phone.stop` |
| playground | — | `canvas-restore` — `playground.canvas.add`, `playground.canvas.list`, `playground.canvas.move`, `playground.canvas.remove`, `playground.canvas.undo` | Local path outside these case flows — `playground.canvas.redo`, `playground.canvas.restore` |
| plugin | `plugin.enable`, `plugin.list`, `plugin.search` | `plugin-guidance` — `plugin.search`, `plugin.describe`, `plugin.load`, `plugin.readFile`, `plugin.readNotes`, `plugin.saveNotes` | Live account, paired endpoint, or safe provider fixture needed — `plugin.callRead`, `plugin.connect`, `plugin.control`, `plugin.controlSettings.connect`, `plugin.controlSettings.disconnect`, `plugin.controlSettings.grant`<br>Local path outside these case flows — `plugin.controlSettings.get`, `plugin.controlSettings.inventory`, `plugin.previewFile`, `plugin.remove`, `plugin.removeImprovement`, `plugin.saveImprovement`, `plugin.searchLocal`, `plugin.trashData`<br>Platform, renderer, or user-only transport — `plugin.file`, `plugin.layers`, `plugin.listLocal`, `plugin.previewUpload`<br>Separate external browser, feed, or network route — `plugin.install`, `plugin.prepareInstall` |
| recording | `recording.start`, `recording.status`, `recording.stop` | — | Device or capture workflow beyond this suite’s fixture coverage — `recording.discard`, `recording.open`, `recording.prepareReview` |
| schedule | `schedule.create`, `schedule.delete`, `schedule.history`, `schedule.openRun`, `schedule.overview`, `schedule.retryDelivery`, `schedule.run`, `schedule.update` | `paused-offset-schedule` — `schedule.context`, `schedule.create`, `schedule.overview`, `schedule.update` | Local path outside these case flows — `schedule.background`, `schedule.createFromRecipe`, `schedule.list`, `schedule.pin`, `schedule.previewRecipe`, `schedule.propose`, `schedule.recipes`, `schedule.reviewProposal`, `schedule.setPaused`<br>Platform, renderer, or user-only transport — `schedule.confirm`, `schedule.dismiss` |
| secrets | `secrets.delete`, `secrets.list` | — | Platform, renderer, or user-only transport — `secrets.answer`, `secrets.cardStatus`<br>Live account, paired endpoint, or safe provider fixture needed — `secrets.create`, `secrets.requestCredential`, `secrets.rotate`<br>Local path outside these case flows — `secrets.set_redact_in_chat` |
| security | — | — | Separate local infrastructure, settings, or diagnostics workflow — `security.inspect` |
| settings | `settings.set` | — | Separate local infrastructure, settings, or diagnostics workflow — `settings.get`, `settings.local_access.get`, `settings.local_access.set` |
| sheet | `sheet.add_chart`, `sheet.add_rows`, `sheet.add_sheet`, `sheet.create`, `sheet.open`, `sheet.query`, `sheet.read_range`, `sheet.set_range`, `sheet.undo` | `sheet-stop` — `sheet.create`, `sheet.set_range`, `sheet.delete_columns`, `sheet.set_column_width`, `sheet.read_range` | Local path outside these case flows — `sheet.delete_rows`, `sheet.delete_sheet`, `sheet.duplicate`, `sheet.format`, `sheet.inspect`, `sheet.list`, `sheet.manage_sheet`, `sheet.merge_cells`, `sheet.recalc`, `sheet.rename`, `sheet.saveResult`, `sheet.setRange`, `sheet.style`, `sheet.trash`<br>Platform, renderer, or user-only transport — `sheet.listLocal`, `sheet.openLocal` |
| sidebar | `sidebar.list`, `sidebar.move`, `sidebar.reset` | — | — |
| skill | `skill.create`, `skill.learned` | `skill-group-decline` — `skill.group.list`, `skill.group.save`, `skill.group.delete` | Platform, renderer, or user-only transport — `skill.accept`, `skill.reject`<br>Local path outside these case flows — `skill.archive`, `skill.catalog`, `skill.enable`, `skill.export`, `skill.fileRead`, `skill.fileWrite`, `skill.group.restore`, `skill.history`, `skill.import`, `skill.list`, `skill.mark`, `skill.read`, `skill.restore`, `skill.review`, `skill.rollback`, `skill.search`, `skill.status`, `skill.terminal` |
| stickies | `stickies.create`, `stickies.list`, `stickies.to_todo`, `stickies.update` | — | Local path outside these case flows — `stickies.delete`, `stickies.move`, `stickies.pin`, `stickies.unpin` |
| tab | — | — | Separate external browser, feed, or network route — `tab.click`, `tab.extract_table`, `tab.fill`, `tab.navigate`, `tab.screenshot`, `tab.scroll`, `tab.select`, `tab.snapshot`, `tab.submit`, `tab.wait_for` |
| task | `task.confirmStatus`, `task.confirmTracker`, `task.create`, `task.delete`, `task.editDraft`, `task.get`, `task.list`, `task.open`, `task.previewTracker`, `task.types`, `task.update` | `plugin-guidance` — `task.create`<br>`event-intake-pause` — `task.create`<br>`inbox-without-proposals` — `task.list`, `task.open`<br>`chat-fork-boundary` — `task.create`, `task.update` | Local path outside these case flows — `task.answers`, `task.approveDraft`, `task.context`, `task.log`, `task.references`, `task.run`, `task.saveDraft`, `task.saveReference`, `task.setStep`, `task.siteNotes` |
| taskRun | — | — | Local path outside these case flows — `taskRun.complete`, `taskRun.draft`, `taskRun.progress`, `taskRun.references`, `taskRun.refresh`, `taskRun.review`, `taskRun.skill` |
| template | `template.search` | — | Local path outside these case flows — `template.commit`, `template.install` |
| trash | `trash.audit`, `trash.list`, `trash.purge`, `trash.restore` | — | Local path outside these case flows — `trash.empty`, `trash.retention`, `trash.setRetention` |
| ui | — | — | Separate local infrastructure, settings, or diagnostics workflow — `ui.open_keys` |
| undo | `undo.target` | — | Local path outside these case flows — `undo.apply` |
| video | — | — | Metered provider request excluded — `video.generate` |
| view | `view.get`, `view.inspect`, `view.pin`, `view.place`, `view.update` | — | Platform, renderer, or user-only transport — `view.action`, `view.create`, `view.duplicate`, `view.edit`, `view.editorOpen`, `view.editorPatch`, `view.editorSelection`, `view.effectDecision`, `view.office`, `view.pageExport`, `view.pageImport`, `view.pageImportReview`, `view.patch`, `view.pluginPageCommand`, `view.pluginPageMount`, `view.pluginPageRelease`, `view.pluginPages`, `view.readLocal`, `view.recordWrite`, `view.rename`, `view.reorder`, `view.resolve`, `view.save`, `view.templateInstall`, `view.templateReview`, `view.templateSearch`, `view.trash`, `view.widgetEvent`, `view.widgetMount`, `view.widgetRelease`, `view.widgetSearch`, `view.writeSlot`<br>Local path outside these case flows — `view.catalog`, `view.delete`, `view.list`, `view.samples.list`, `view.samples.load`, `view.templateUpgrade`, `view.undo`<br>Unavailable in the catalog fixture, needs a different surface or fixture — `view.undoReorder` |
| visualization | `visualization.change`, `visualization.save`, `visualization.saveCard` | — | Local path outside these case flows — `visualization.list`, `visualization.open`, `visualization.search` |
| watch | `watch.create`, `watch.list`, `watch.pause`, `watch.run_now` | — | Local path outside these case flows — `watch.delete`, `watch.update` |
| web | — | — | Separate external browser, feed, or network route — `web.fetch` |
| widget | `widget.search` | — | — |
| work | — | — | Separate external browser, feed, or network route — `work.setBrowserAccess` |
| workspace | `workspace.backup.createLocal`, `workspace.backup.list`, `workspace.backup.schedule` | — | Platform, renderer, or user-only transport — `workspace.backup.cancelRestore`, `workspace.backup.create`, `workspace.backup.download`, `workspace.backup.restore`<br>Separate local infrastructure, settings, or diagnostics workflow — `workspace.backup.restoreLocal`, `workspace.setup.complete`, `workspace.setup.engines`, `workspace.setup.read` |

## App behavior to verify

The stopped-session regression on main is documented in `development/reports/assistant-command-reliability.md`. The deterministic assertion in `development/tool-coverage/chat-stop-cards.test.mjs:72` expects the next message to resume the stopped engine session. The recorded failure replays history into a fresh session. The new worksheet case asks whether the app persists the canceled run and preserves the same saved workbook through the next edit. It checks the user-facing continuation without prescribing an engine session ID.

A live-model run is needed to find out whether the assistant discovers and selects the intended tools, clarifies the image reference, produces the needed cards, resumes after Stop or decline, carries results into subsequent turns and passes the stored-state checks. This document does not claim model outcomes or live provider behavior.

## Verification

- `git fetch origin`, `git checkout -B codex/stress-cases-1228 origin/main`, open pull request and changed-file queries, and `corepack pnpm install --frozen-lockfile` established the base and pinned dependencies.
- `corepack pnpm --filter difm-desktop run build:web` and `node development/tool-coverage/catalog.mjs` built and enumerated the disposable synthetic fixture. Chromium ran headlessly.
- `corepack pnpm run evals --stress --page stress-chains-1228 --list` loaded all 12 cases and selected 24 engine/case pairs. A separate loader and `checkScenarioTools` check validated the declared tool IDs against the harness catalog.
- A headless fixture probe applied the existing seeds and share step without assistant turns. The state check SQL compiled, and every final check set rejected the resulting no-op state.
- An in-memory document export probe verified the saved HTML and DOCX formatting markers used by the checks.
- `node --import tsx --disable-warning=ExperimentalWarning --test evals/lib/*.test.mjs evals/lib/*.selftest.mjs` passed 109 tests.
- `corepack pnpm run gates` and `corepack pnpm run check:quick` passed. Type checks and builds used tsrs, and lint used Oxlint. No tsrs mismatch was observed.
- `corepack pnpm test` passed all 2,131 tests. The browser-dependent checks used system Chromium in headless mode. The test command reused the tsrs workspace build.
- `corepack pnpm run tool-coverage` reported the failures below. I reran `behavior-command-conformance.test.mjs` and `behavior-d.test.mjs` with the tool harness’s evidence recorder and the completed build. All 14 passed on retry. The original coverage gate, recomputed with that evidence and the original catalog and allowlist, verified **565 of 565** callable IDs, zero exceptions, and zero demo gaps.
- `node development/coverage/run.mjs` measures the existing line, branch and function floors. All three floors passed over 2,031 files. Line coverage was **48.19%** (floor 47.8%), branch coverage was **77.18%** (floor 77.1%), and function coverage was **57.68%** (floor 57.4%). The command exited nonzero because the instrumented stopped-chat test reproduced the same existing assertion failure.

### Failures observed

| Check | Failure and disposition |
| --- | --- |
| First tool-coverage invocation | The gates build replaced the renderer and plugin bundle while tool-coverage fixtures were running. One command-conformance test and 13 Office, Playground, and views tests failed during setup, initially leaving 47 callable tools without evidence. Both affected suites passed against the completed build. |
| Stopped-chat test in tool coverage | The existing assertion at `development/tool-coverage/chat-stop-cards.test.mjs:91` found the old request in the engine prompt on the next turn. This matches the reproduction already recorded on the integration base. The full tool-coverage command exited nonzero. |
| Stopped-chat test under V8 | The same history replay assertion failed with instrumentation enabled. All three numerical coverage floors passed at their existing thresholds. |
