# Assistant command backlog

## Task list, tracker import, and reviews

- Already on main. `features/tasks/src/tools/records.ts:21` exposes the title and notes query, pagination, and the pre-pagination total. The existing coverage in `development/tool-coverage/behavior-b.test.mjs:220` exercises text search and checks totals throughout the task scenarios.
- Already on main. `features/tasks/src/core/runner.ts:107` directs stale reviews to `taskRun.refresh`. The command also directs callers with an obsolete approval ID to `task.get` in `features/tasks/src/tools/runner.ts:190`.
- Already on main. `features/tasks/src/react/board/TrackerImport.tsx:52` accepts CSV files in the picker, and `features/tasks/src/tools/references.ts:77` accepts inline CSV. The Library tracker adapter required a text MIME type before it could recognize the extension. It now accepts a CSV filename with common alternate MIME types and normalizes MIME parameters before classification. It still requires Library access, bounded UTF-8 input, and an import preview.
- Design decision for Action Items. `features/tasks/src/adapters/action-items/source.ts:39` consults explicit grants and the current source scope for a Doc reference. Decide whether creating a Doc should grant the creating chat access on subsequent turns or whether to require selection or sharing. A chat-scoped grant should be tied to the stored Doc ID and owning chat and should not carry across chats.

## Command inputs and Library scope

- Task, Doc, memory, schedule, view and plugin guidance now describes the accepted argument shape and where to obtain IDs. The existing date shorthand, default memory kind, Doc target modes, current-view lookup and schedule create/update commands already cover those cases.
- Plugin calls without tool arguments now accept omitted `arguments` while retaining tool-level validation and approval. The existing missing-account scenario now reaches the account check with that input.
- Library reads already authorize private items that the user opened, attached or granted to the chat. The spreadsheet edit and Library link paths now pass the turn's grant to their visibility checks. New spreadsheet copies inherit the same-chat output access rules. A private file with no current grant still requires an explicit share or a current-chat attachment before cross-tool access.

## Renderer dialogs

The new `chat.saveReferences` command uses an in-chat approval showing the complete selection and any removals. The new `page.previewImport` and `page.import` commands reuse renderer bundle validation and bind the token to the chat that reviewed it.

The [dialog parity inventory](../parity/dialog-actions.json) maps each rendered dialog declaration to its commands or owner interaction. The source check covers these declarations:

| Declaration | Commands or owner interaction |
| --- | --- |
| `EventLinksEditor.tsx#EventLinksEditor` | `eventLink.create` |
| `EventLinksPanel.tsx#DeleteDialog` | `eventLink.change` |
| `EventLinksPanel.tsx#ReplacementDialog` | `eventLink.change` |
| `EventLinksPanel.tsx#SecretDialog` | The desktop dialog shows the signing secret once to the owner. Related commands are `eventLink.overview`, `eventLink.create`, `eventLink.change` |
| `SkillGroups.tsx#GroupEditor` | `skill.group.list`, `skill.group.save` |
| `SkillGroups.tsx#GroupDelete` | `skill.group.delete` |
| `AddFolderButton.tsx#AddFolderDialog` | `files.list`, `files.folder.create` |
| `CommandPrompts.tsx#DefaultApproval` | The owner answers an approval request here. |
| `view-controls.tsx#PageDialog` | Shared dialog frame; the components that use it are listed with their own actions. |
| `WorkspaceDialog.tsx#IconCloseDialog` | Shared dialog frame; the components that use it are listed with their own actions. |
| `WorkspaceDialog.tsx#WorkspaceConfirmation` | Shared dialog frame; the components that use it are listed with their own actions. |
| `CanvasEditor.tsx#BlockSettings` | `page.update` |
| `BrowserConfirmations.tsx#BrowserConfirmations` | The owner confirms an action the browser is about to take. |
| `BackupDialogs.tsx#CreateBackupDialog` | `workspace.backup.createLocal` |
| `BackupDialogs.tsx#RestoreBackupDialog` | `workspace.backup.restoreLocal` |
| `SetupWizard.tsx#SetupWizard` | First-run choices are the owner's; the setup routes record the completion gap. |
| `Trash.tsx#AuditDialog` | `trash.audit` |
| `WorkspaceDialog.tsx#WorkspaceDialog` | Shared dialog frame; the components that use it are listed with their own actions. |
| `ChatReferencePicker.tsx#ChatReferencePicker` | `chat.references`, `chat.saveReferences` |
| `DockPastChats.tsx#DockPastChats` | `chat.list`, `chat.history` |
| `PastChats.tsx#PastChats` | `chat.delete` |
| `PdfSigningWorkspace.tsx#FinishSigning` | `pdf.finish_signing` |
| `PdfSigningWorkspace.tsx#ForgetAppearance` | The saved signature belongs to the owner, who removes it. Related commands are `pdf.start_signing` |
| `PdfSigningWorkspace.tsx#WorkspaceDialogs` | Shared dialog frame; the components that use it are listed with their own actions. |
| `SignatureDialog.tsx#SignatureDialog` | The owner draws, types or uploads their signature. Related commands are `pdf.create_signature` |
| `SigningFieldDialogs.tsx#ApplySigningField` | `pdf.apply_saved_signature`, `pdf.fill_fields` |
| `signing-dialog.tsx#SigningDialog` | Shared dialog frame; the components that use it are listed with their own actions. |
| `PdfsPage.tsx#EntryDialog` | `pdf.rename`, `library.delete` |
| `AssetPicker.tsx#AssetPicker` | `deck.update_slide` |
| `DeckTitleDialog.tsx#DeckTitleDialog` | `deck.create` |
| `HtmlDeckTools.tsx#SlideMarkupDialog` | `deck.save_markup`, `deck.capture` |
| `Presenter.tsx#Presenter` | `deck.present` |
| `SlideModal.tsx#SlideModal` | Shared dialog frame; the components that use it are listed with their own actions. |
| `Connectors.tsx#AddConnector` | `integration.remove` |
| `Connectors.tsx#connectorDialog` | Shared dialog frame; the components that use it are listed with their own actions. |
| `McpTools.tsx#ToolDetails` | `list_external_mcp_tools` |
| `ExternalMcpPanel.tsx#RemoveMcpSource` | `integration.remove` |
| `PluginLayerViews.tsx#ConfirmDataAction` | `plugin.remove`, `plugin.trashData` |
| `SkillImport.tsx#SkillGrant` | The owner grants a skill file or terminal access. |
| `ComputerUseSettings.tsx#SettingsDialog` | The owner grants desktop control to apps. Related commands are `computer.stop` |
| `SkillDialogs.tsx#SkillReviewDialog` | `skill.review`, `skill.create` |
| `SkillDialogs.tsx#SkillHistoryDialog` | `skill.history`, `skill.rollback`, `skill.export` |
| `CardActions.tsx#TrashDialog` | `library.delete`, `files.delete` |
| `ScanDialog.tsx#ScanDialog` | `file.ocr`, `file.extract_fields`, `file.extract_table`, `file.saveExtraction` |
| `MessagingSettings.tsx#CredentialDialog` | The owner types the channel credential. Related commands are `messaging.connections` |
| `OfficePage.tsx#OfficeDialog` | `doc.rename`, `sheet.rename`, `doc.trash`, `sheet.trash`, `doc.duplicate` |
| `Secrets.tsx#SecretForm` | The owner types the credential value. Related commands are `secrets.requestCredential` |
| `Secrets.tsx#SecretRow` | `secrets.delete` |
| `ApiKeysLauncher.tsx#ApiKeysDialog` | The owner types API keys here. Related commands are `secrets.requestCredential` |
| `KeyRow.tsx#RemoveKeyConfirmation` | `secrets.delete` |
| `LoginApprovalPrompt.tsx#Approval` | The owner allows or refuses a saved login on a site. |
| `LoginCsv.tsx#LoginCsvImport` | The file holds plain-text passwords that the owner chooses. |
| `LoginCsv.tsx#LoginCsvExport` | The export writes plain-text passwords. |
| `LoginForm.tsx#LoginForm` | The owner types the password. Related commands are `logins.save` |
| `Passwords.tsx#Permissions` | The owner reviews and revokes which sites may use a login. |
| `Passwords.tsx#PasswordModal` | `logins.delete` |
| `TaskDetails.tsx#TaskRemoval` | `task.delete` |
| `TaskEditor.tsx#TaskEditor` | `task.create`, `task.update` |
| `TaskEditor.tsx#TaskEditorForm` | `task.create`, `task.update` |
| `RecipePicker.tsx#RecipePicker` | `schedule.previewRecipe`, `schedule.createFromRecipe` |
| `SchedulesPage.tsx#ScheduleActions` | `schedule.delete` |
| `WatchesWorkspace.tsx#WatchDialog` | `watch.create`, `watch.update` |
| `WatchesWorkspace.tsx#WatchRow` | `watch.delete` |
| `editor.tsx#ScheduleEditor` | `schedule.create`, `schedule.update` |
| `panels.tsx#Proposals` | The owner confirms or dismisses the pending proposal. Chat has `schedule.overview`, `schedule.create`, and `schedule.update`. |
| `ChartNotesDialog.tsx#ChartNotesDialog` | `visualization.saveCard`, `visualization.change` |
| `CollectionView.tsx#EditRecord` | `collection.write` |
| `CustomPage.tsx#NewPage` | `page.create` |
| `EffectApproval.tsx#EffectApproval` | The owner approves what a view asks to do. |
| `PageDialog.tsx#PageDialog` | Shared dialog frame; the components that use it are listed with their own actions. |
| `PageTransfer.tsx#ImportPage` | `page.previewImport`, `page.import` |
| `PluginPageAccess.tsx#AccessReview` | `page.pluginAccess` |
| `ViewEditor.tsx#ViewEditor` | `view.place`, `view.update` |
| `editor.tsx#MoveTaskDialog` | `calendar.moveTask` |
| `MeetingApproval.tsx#MeetingApproval` | The owner approves a meeting action. |
| `RecordingDialog.tsx#RecordingDialog` | Shared dialog frame; the components that use it are listed with their own actions. |
| `recording-controls.tsx#TranscriptionChoice` | `library.transcribe`, `library.transcriptionProviders` |
| `recording-controls.tsx#RecordingTranscription` | `library.transcribe` |
| `recording-controls.tsx#DiscardRecordingDialog` | `recording.discard` |

Other dialog wrappers evaluated were Chat Settings (`settings.get`, `settings.set`, `chat.list`), App Memory and CPU (`diagnostics.memory.get`), package inspection and review (`plugin.describe`, `plugin.prepareInstall`, `plugin.previewFile`, `plugin.install`, `plugin.readFile`, and plugin management commands), and Calendar event editing (`calendar.read`, `calendar.create`, `calendar.update`, `calendar.delete`).

Remaining direct-command gaps include applying or dismissing a pending schedule proposal, committing a reviewed plugin template, and configuring imported skill terminal and file grants, which still use the existing owner workflows. Browser effect decisions stay with the owner. A real renderer session is needed to verify the full action set. The table records source parity and does not imply that every control was exercised.

## Task running, page context, and main screens

- The task picker and review already use `task.run`, `taskRun.refresh`, and `taskRun.review` in `features/tasks/src/react/board/TaskRunControls.tsx:113`. `features/chat/src/tools/agent-picker.ts:33` exposes the engine list with task-run support. The command usage points to that inventory. Submitted status remains an owner attestation.
- `task.open` now navigates the initiating chat when it has a page channel, as Files and Calendar already do. `task.context` uses the actual caller for the selected task type check. Use the live `get_page_context` command after navigation to confirm the renderer state.
- `apps/desktop/src/main/commands/page-controls.ts:57` already exposes live route, selection, visible records, history, and layout. `apps/desktop/src/main/commands/navigation.ts:324` already covers tab and item navigation without clicking.
- Dashboard's read/open/mark-read operations, Files and Library actions, Calendar entry actions, and schedule operations already have commands in the route parity map. Chat Settings already routes the conversations toggle, launcher visibility, and tab wrapping through `settings.set`. Its description now names the exact keys.

## Scheduled and phone runs

- Already on main. `apps/desktop/src/main/commands/mcp.ts:33` uses the same active-run registry for desktop, phone, and scheduled runs. `apps/desktop/src/main/desktop-agent-turn-policy.ts:125` supplies the background plugin guidance and enables the MCP tools for tool-capable scheduled engines. Phone runs carry an active scope in `features/chat/src/adapters/phone-chat.ts:62`.
- Already on main. `features/extensions/src/tools/plugins/invoke.ts:120` registers the generic plugin reads and home controls. `features/extensions/src/tools/external-mcp.ts:187` carries the background and phone approval context into connection calls. The provider account, tool grant, and required action approval still apply.
- Already on main. `features/tasks/src/tools/schedules.ts:100` and `:110` expose schedule creation and editing. The fixture in `development/tool-coverage/behavior-b.test.mjs:488` calls both from chat.
- `development/tool-coverage/behavior-runs.test.mjs:12` checks that Calendar, Mail, Web, Weather/Home, and schedule commands reach the same dispatch path in both background surfaces. That scenario checks reachability. Successful authenticated calls and delivery require real connected accounts. The scheduler needed no code change for the requested access.

## React hook rules

All five requested rules are available in Oxlint 1.97.0 and are enabled as warnings. CI compares the same rule output on the trusted base and the candidate. It checks the warning identity and occurrence count, so line shifts and existing warnings do not fail CI. The check runs in the existing gates job and preserves draft skipping.

Fixed stale command ports for slide opening and markup, the replacement callback for task list pagination, and the PDF selection and scroll observation callbacks. The hook check reported 119 warnings on the base, 112 on the candidate, and zero new warnings. An injected conditional hook made it fail with one new finding, and the injected code was removed. Quick Oxlint, tsrs, and changed-file guards passed.

## Canvas Views

- The installed Canvas 0.7.51 provides `clampGridRect`, `moveGridRect`, and `freeGridRect` from `@jini-ai/canvas/views`. The Playground renderer now uses those primitives, and the app's duplicate grid implementation was removed in the same commit. The renderer adapter still supplies the app's dimensions, keyboard gestures, and board height. The existing grid regression moved intact and passed.
- The local editable-view renderer, editor, and rebase still use `ViewDraft` with stable arbitrary root IDs, binding sources, refresh policy, collection references, and page parameters. The shipped `/views/core` validates a different Canvas document with a fixed root. The shipped `/views` editor has host ports for rendering and action dispatch, but no built-in round trip for these saved bindings or their reconciliation with concurrent edits. Swapping those paths requires a validated compatibility mapping.
- JINI GAP: Provide an adapter contract for stable host root IDs and separately persisted bindings, with validation and revision rebase that preserve bindings and host action approvals.

## Saved charts

Retained the app store. In 0.7.51, `@jini-ai/agentic/core` exports a service over a host-supplied `ChartStore`. There is no direct reader for the app's SQLite table.

| Contract | App behavior to preserve | Installed Jini service |
| --- | --- | --- |
| Stored data | Existing UUIDs, legacy and current chart specs, name, description, notes, Trash timestamp, and pinned view IDs in `saved_visualizations`. | Scoped chart/table snapshots, explicit title, metadata on create, revision, folder, timestamps and boolean pin/Trash fields. Storage and legacy decoding belong to the host. |
| Saved chart changes | Updates name, description and notes in place, deduplicates identical standalone saves, and uses the current chart ID when saving a linked card. | Rename, duplicate, pin, trash and restore. An optional store port replaces snapshots. The change union does not edit metadata or specify reuse/deduplication. |
| Linked data | Updating a chart updates linked Playground cards and its pinned view atomically and participates in undo. | Pin is a boolean and open returns a display description. Canvas links, pinned view IDs, exact revisions and undo are host responsibilities. |

Evidence is in `features/admin/src/adapters/saved-charts.ts:22` and `:87`, `apps/desktop/src/main/app-storage-migrations.ts:44` and `:91`, and the installed service's `dist/core/saved-charts.d.ts:15` and `:73`.

JINI GAP: Add metadata edits and a lossless host-store mapping for existing chart IDs and legacy specs, pinned-view links, card links, and reversible snapshot changes before the app store can be retired.

## Old draft pull requests

Compared the original PR heads with main at `dde6f806`. GitHub reports two drafts still open from the requested list. The recommendations below are advisory.

| PR | In main | Remaining work and disposition |
| --- | --- | --- |
| [60](https://github.com/AINSEP/DoItForMe/pull/60) | Partial. CI discovers repository tests in `development/scripts/lib/test-suites.mjs:11`. Single-card declines are distinct from remembered approvals. | The exact revision of an unselected or cancelled batch target can still record a negative decision in `features/chat/src/adapters/chat-approval-cards.ts:105` and `chat-approval-grants.ts:27`. Already closed. If batch denials should always ask again, pursue that decision separately. |
| [61](https://github.com/AINSEP/DoItForMe/pull/61) | Yes. Active approval summaries filter by conversation, and exchanges also bind to a run. `features/chat/src/adapters/chat-session.test.ts:78` covers simultaneous approvals and rejects a cross-chat decision. | No remaining work found for conversation isolation. Already closed. |
| [62](https://github.com/AINSEP/DoItForMe/pull/62) | Yes, with the later 120-second duration. The shared constant in `packages/contracts/src/chat-approval.ts:10` covers chat cards, command approvals, login prompts and external integration confirmation. | The proposed 90-second value was superseded. Already closed. |
| [63](https://github.com/AINSEP/DoItForMe/pull/63) | Yes. `features/library-media/src/tools/files.ts:86` resolves a full path first, accepts a unique folder name, and returns all matching paths on ambiguity. | The original standalone test file was omitted. No product gap found for the resolver. Already closed. |
| [65](https://github.com/AINSEP/DoItForMe/pull/65) | Partial. Main incorporated the Learning, messaging, OAuth, memory and notification test work in revised suites. The memory service, recall, SQLite and notification service tests match the draft's copies. | The draft's old app editor extension tests and standalone memory write-policy suite are absent. The editor implementation moved to Jini. Already closed. Review individual missing assertions before reusing them. |
| [66](https://github.com/AINSEP/DoItForMe/pull/66) | Yes. `FoldersWorkspace.tsx:27` passes the injected translator to the viewer, and `features/library-media/src/testing/ViewerPage.test.tsx:62` exercises the injected hook. | No remaining work found for the viewer translation port. Already closed. |
| [71](https://github.com/AINSEP/DoItForMe/pull/71) | Partial. Main has task search, total, supported-type CSV ingress and the review refresh hint. This batch adds alternate Library CSV media types. | The draft also adds a generic, built-in To-do tracker, ignored-column reporting and source-line validations. `features/tasks/src/adapters/tasks/tracker.ts:46` on main still requires an enabled bundled tracker contribution. Keep open while that standalone import is desired. The Library fix here applies to supported tracker types. |
| [72](https://github.com/AINSEP/DoItForMe/pull/72) | Partial. Main already updates the active Office ID after open, and resolving `doc.read` uses the run scope. | The draft's follow-up also rejects late activation after either the run or workspace changes. `apps/desktop/src/main/composition/bridges/views-embedded-tools.ts:55` still activates without those comparisons. Already closed. Track that race independently if needed. |
| [73](https://github.com/AINSEP/DoItForMe/pull/73) | No. `apps/desktop/src/renderer/styles.css:1` imports the shared styles without the proposed layer order, and `styles/base.css` still has unlayered element defaults. | Keep open if the host-base cascade change is still wanted. Refresh the CSS diff against main and verify built-in and plugin form controls together. |
| [92](https://github.com/AINSEP/DoItForMe/pull/92) | Partial. The renderer uses Jini interpolation in `apps/desktop/src/renderer/i18n/index.ts:1` and the shared drop target in `components/FileDrop.tsx:3`. | The global Workspace modal Tab loop is still local in `components/workspace-overlay-focus.ts:10`. The draft's distinct drag read-error notice is also absent from the current native-file drop adapter. The pilot is already closed. Any remaining swaps should land as focused changes. |

Read-only GitHub queries and local Git comparisons covered all ten PR heads. No old branch or PR was updated.

## Verification and handoff

- Branch `fix/backlog-1226-tools`, based on `origin/main` at `dde6f806`. Implementation head before the final report is `4fa3c687`. The report is the final commit on [draft PR #348](https://github.com/AINSEP/DoItForMe/pull/348).
- `git diff --check` and `pnpm run check:quick` passed on the published changes. Used the pinned pnpm 10.33.2. Generated local workspace declarations and web-host artifacts with tsrs so the guards could resolve their expected exports.
- The single Playground grid test passed via `node --import tsx --test features/views-design/src/testing/canvas-grid.test.ts`. The React hook check found zero new warnings and failed on the temporary conditional-hook probe.
- The repository-wide guard run passed against the trusted base with 34 existing findings in allowance. The route and dialog parity gate checked 850 entries with zero classification errors.
- Real runs are needed to measure first-attempt command success, exercise the new approval cards and imported views in the renderer, and verify authorized Calendar, Mail, Web, Weather, and Home calls and delivery from schedule and phone runs. Draft CI remains pending by design. The full suites and full TypeScript build were left to CI.
