# Audit: every modal action as an AI command (DIFM #26)

- Repo: DoItForMe, base `main` (`3a4dff52`; this checkout is `eef05dae` on `savant/difm-26-c1215`).
- Date: 2026-12-16.
- Kind: audit only. No source file was edited.
- Scope: every dialog/modal surface in `apps/desktop/src/renderer`, `features/*/src/react` and `plugins/**/src/react`, matched against the registry command IDs under `features/*/src/tools`, `apps/desktop/src/main/commands` and `plugins/**/src/tools`.
- Owner rule under audit: "anything a user can do, the in-app AI must be able to figure out and do."

## Method

1. Found modal render sites by searching the three scopes for `<dialog`, `showModal`, `role="dialog"`, `aria-modal`, the shared `WorkspaceDialog` / `PageDialog` / `WorkspaceConfirmation` / `DialogForm` ports, `SettingsDialogShell`, `PreviewModalShell`, `PackageFilesModal` and `createPortal`. That gives 89 `.tsx` files that mention a dialog shape; after dropping the shell primitives, ports, re-exports and pure wiring, about 60 distinct dialog surfaces remain.
2. Read every dialog surface and recorded each action it performs (one dialog can hold several actions).
3. Read the registry command inventory in the same checkout (`id: '…'` registrations, plus `development/ai-tool-coverage.md` as a cross-check) and matched each action to a command ID.
4. For each matched ID, checked whether an agent can call it. A command registered with `uiOnly: true` is refused to agents with `HUMAN_REQUIRED` (`packages/commands/src/index.ts:316`), and a command carrying a `humanStep` is refused with `human_action_required` (`apps/desktop/src/main/commands/mcp.ts:253-255`), so "registered but user-only" (`uiOnly` or `humanStep`) is a gap, not coverage.
5. Cross-checked the declared renderer-only gaps in `development/ai-tool-coverage.md:54-101` and `development/parity/gap-baseline.json`.

## Verdict

88 dialog actions audited:

| Verdict | Count |
| --- | --- |
| **Gap: no registry command at all** | 3 |
| **Gap: command registered but not agent-callable (`uiOnly`, or `humanStep`-gated)** | 17 |
| Human step by design (approval, secret entry, signature, OS permission, save location) | 20 |
| Covered: an agent-callable registry command performs the same action | 48 |

Recount after review: `deck.chart` (`uiOnly`), `pdf.signingAdopt` (human-signature `humanStep`) and `file.ocrPreview` (transport `humanStep`) left Covered. The last two are not `uiOnly`, but an agent is still refused with `human_action_required`, so they sit with the gaps. `skill.accept`/`reject` and password-CSV import moved to human steps: approval decisions and plaintext password contents stay outside agent control.

The two real structural problems are:

1. **Agent exposure is opt-in per command.** A renderer can register a full command (`uiOnly: true`, or a `humanStep`) and the AI silently loses the ability to do the same thing (`packages/commands/src/index.ts:316`; `apps/desktop/src/main/commands/mcp.ts:253`). Nothing forces a dialog's action to be either agent-callable or explicitly declared a human step.
2. **IPC-first surfaces end up `uiOnly` or unregistered.** Computer-use provider/app grants, skill review/history, and page import/export live on renderer IPC channels, so their registry entries are either `uiOnly` or absent.

The dialog actions with no command *and* no declared-gap entry are opening a past chat (`chat.open`) and starting a computer-control session (`computer.start`).

## Severity and risk legend

- Severity **High**: common action, no agent path, no alternative command.
- Severity **Medium**: real user action blocked for the AI, or a declared renderer-only gap.
- Severity **Low**: rare/read-only action, or a human-review step that could stay human.
- Risk uses the registry vocabulary: `read`, `local-reversible`, `bulk`, `external`, `destructive`, `secret`.

## Master table (gaps first)

### A. Gaps

| # | Dialog (file:line) | Action | Existing command | Gap | Proposed command + input | Risk | Severity |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | `features/chat/src/react/PastChats.tsx:78` (panel `DockPastChats.tsx:43`) | Re-open a past conversation | **missing** (`chat.list/create/rename/delete/search` exist, `features/chat/src/tools/chat-commands.ts:86-123`; `navigation.open` has no chat-item target, `apps/desktop/src/main/commands/navigation.ts:27-36`) | AI can list, search, create, rename and delete chats but cannot switch to one | `chat.open { id: string }` | local-reversible | High |
| A2 | `features/extensions/src/react/agent-plugins/ComputerUseSettings.tsx:96-99` | Choose the computer-control provider | **missing** (declared gap `DIFM-AI-COMPUTER-USE-REQUEST-PROVIDER`, `development/ai-tool-coverage.md:74`) | Provider is a renderer IPC request only | `computer.provider { provider: string }` | local-reversible | Medium |
| A3 | `features/extensions/src/react/agent-plugins/ComputerUseSettings.tsx:81,83` | Refresh app list and start a computer-control session with granted apps | **missing** (only `computer.stop` / `computer.audit` exist, `apps/desktop/src/main/computer-use/wiring.ts:231,236`) | The AI can stop a session but never start one; app grants stay a human permission | `computer.apps {}` (read) and `computer.start { apps: string[] }` (after the owner granted them) | external | Medium |
| A5 | `features/extensions/src/react/skills/SkillDialogs.tsx:120-121` | Roll a skill back to a version | `skill.rollback` **`uiOnly`** (`skill-learning-ipc.ts:22`) | Same declared gap | Expose `skill.rollback { key, versionId, expectedVersionId }` | local-reversible | Medium |
| A6 | `features/extensions/src/react/skills/SkillDialogs.tsx:122-124` | Archive or restore a skill | `skill.archive` / `skill.restore` **`uiOnly`** (`skill-learning-ipc.ts:22`) | Same declared gap | Expose `skill.archive` / `skill.restore { key, expectedVersionId }` | local-reversible | Medium |
| A7 | `features/extensions/src/react/skills/SkillDialogs.tsx:66,132` | Read a skill proposal diff and version history | `skill.review` / `skill.history` **`uiOnly` reads** (`skill-learning-ipc.ts:22`) | AI cannot read what it is asked to accept | Expose as `read` | read | Low |
| A8 | `features/secrets-vault/src/react/passwords/Passwords.tsx:70-71` | Move a website login to Trash | `logins.manage {action:'delete'}` **`uiOnly`** (`features/secrets-vault/src/tools/login-commands.ts:201`) | Bundled user-only command | `logins.delete { id, expectedRevision }` | destructive | Medium |
| A9 | `features/secrets-vault/src/react/passwords/Passwords.tsx:47-54` | Revoke a site's automatic-fill permission | `logins.manage {action:'revoke'}` **`uiOnly`** (`login-commands.ts:201`) | Bundled user-only command | `logins.revokePermission { site }` | local-reversible | Medium |
| A10 | `features/secrets-vault/src/react/passwords/LoginForm.tsx:53-69` | Edit a saved login's metadata (name, URL, origins, username, note) | `logins.manage {action:'write'}` **`uiOnly`**; `logins.save` only opens a card for a new login (`login-commands.ts:176-201`) | Edit path has no agent command; the password itself stays human | `logins.update { id, expectedRevision, name?, url?, username?, extraOrigins?, note? }` | local-reversible | Medium |
| A12 | `features/views-design/src/react/views/PageTransfer.tsx:69` | Import a page JSON bundle (review dependencies, then apply) | `view.pageImportReview` / `view.pageImport` registered **`uiOnly`** (`features/views-design/src/tools/views/ipc.ts:28,149-155`; inputs `packages/contracts/src/views.ts:62-63`) | The AI can create/update a page (`page.create`, `page.update`) but cannot import a bundle | `page.import { source }` then `page.importApply { token, choices }` | local-reversible | Medium |
| A13 | `features/admin/src/react/SetupWizard.tsx:164` | Read and complete first-run setup | `workspace.setup.read` / `workspace.setup.complete` **`uiOnly`** (`features/admin/src/tools/workspace-setup.ts:13-15,30-32`) | Declared gap (`development/ai-tool-coverage.md:87-88`) | Expose `workspace.setup.read` (`read`); `workspace.setup.complete` (`local-reversible`) | read / local-reversible | Low |
| A14 | `features/secrets-vault/src/react/api-keys/KeyRow.tsx:159-160` | Test an API key | `keys.test` **`uiOnly`** (`features/secrets-vault/src/tools/api-keys.ts:15`) | `keys.*` family is user-only; `secrets.list` covers inventory only | Expose `keys.test { target, id, expectedRevision }` | read | Low |
| A15 | `features/secrets-vault/src/react/api-keys/KeyRow.tsx:165-167` | Connect an API key to its provider | `keys.connect` **`uiOnly`** (`api-keys.ts:15`) | Same | Expose `keys.connect { target }` | external | Low |
| A16 | `features/extensions/src/react/agent-plugins/PluginControlSettings.tsx:70-79` | Read the scoped plugin-control inventory | `plugin.controlSettings.inventory` **`uiOnly`** (`features/extensions/src/tools/plugins/packages.ts:100`) | Declared gap (`development/ai-tool-coverage.md:84-85`); connect/grant stay human (token/permission) | Expose the inventory read only | read | Low |
| A17 | `features/tasks/src/react/schedule/panels.tsx:54` | Dismiss a schedule proposal | `schedule.dismiss` **`uiOnly`** (`features/tasks/src/tools/schedules.ts:145`) | Confirm is owner approval; dismiss is not | Expose `schedule.dismiss { id }` (keep `schedule.confirm` human) | local-reversible | Low |
| A18 | `features/admin/src/react/WorkspaceSettings.tsx:134` | Cancel a staged backup restore | `workspace.backup.cancelRestore` **`uiOnly`** (`features/admin/src/tools/backups.ts:29-30`) | User-only though it is a plain local mutation | Expose `workspace.backup.cancelRestore {}` | local-reversible | Low |
| A19 | `features/library-media/src/react/ocr/ScanDialog.tsx:70-74` | Save the reviewed extraction as a Sheet | `file.saveExtraction` **`uiOnly`** (`features/library-media/src/tools/scan.ts:91-92`) | Human review step; the AI prepared the rows but cannot save them | Either keep the review human or expose the typed `submission` | local-reversible | Low |
| A20 | `features/documents/src/react/slides/AssetPicker.tsx:50` | Read a Library spreadsheet range for a slide chart | `deck.chart` **`uiOnly`** (`slides/tools.ts:207`); `library.search` + `deck.update_slide` cover picking the file | Chart data is refused to agents (`HUMAN_REQUIRED`) | Expose `deck.chart { source }` as a read | read | Low |
| A21 | `features/documents/src/react/pdf/PdfSigningWorkspace.tsx:38,226` | Forget/adopt a saved signature | `pdf.signingAdopt` **`humanStep`** human-signature (`viewer-tools.ts:128-129`); `pdf.create_signature` only creates one | Agent is refused (`human_action_required`) | None: the saved signature is the owner's | local-reversible | Low |
| A22 | `features/library-media/src/react/ocr/ScanDialog.tsx:115` | Render a recognized OCR page | `file.ocrPreview` **`humanStep`** transport (`scan.ts:87-90`); `file.ocr` / `file.extract_fields` / `file.extract_table` / `file.ocrState` are agent-callable | Agent is refused (`human_action_required`) | None needed: OCR text is available through `file.ocr` | read | Low |

*A4 and A11 moved to B19-B20 after review: approval decisions and password-CSV contents stay human. A20-A22 were C10, C16 and C21: those commands are not agent-callable even though two are `humanStep` rather than `uiOnly`.*

### B. Human step by design (recorded so the rule's exceptions are explicit)

| # | Dialog (file:line) | Action | Command | Why human |
| --- | --- | --- | --- | --- |
| B1 | `features/secrets-vault/src/react/passwords/LoginCsv.tsx:67-69` | Export all passwords as CSV | `logins.manage {action:'export'}` (`uiOnly`) | Discloses every plaintext password. Recommend keeping it owner-only; owner decision needed if not. |
| B2 | `features/secrets-vault/src/react/Secrets.tsx:82` | Add or rotate a secret value | `secrets.create` / `secrets.rotate` (`uiOnly`); `secrets.requestCredential` opens the in-chat card (`credential-tool.ts:159`) | Types the secret. |
| B3 | `features/secrets-vault/src/react/api-keys/ApiKeysLauncher.tsx:136` and `KeyRow.tsx:152` | Save/customize/remove an API key | `keys.save/custom/remove` (`uiOnly`); `secrets.delete` covers removal | Types the key. |
| B4 | `features/messaging-notify/src/react/messaging/MessagingSettings.tsx:58` | Connect a messaging account | `messaging.connect` (`uiOnly`, `messaging-settings.ts:31-33`) | Types the credential. |
| B5 | `features/chat/src/react/ChatReferencePicker.tsx:83` | Grant a chat access to files and notes | `chat.saveReferences` (`uiOnly`, `humanStep: human-decision`, `chat-commands.ts:163-166`); read via `chat.references:167` | Owner decides what the chat may read. |
| B6 | `features/admin/src/react/BackupDialogs.tsx:33,66` | Create or restore a backup with a passphrase | `workspace.backup.create` / `restore` (`uiOnly`, `backups.ts:21-23,40-46`); `createLocal` is agent-callable | Types the passphrase. |
| B7 | `features/admin/src/react/WorkspaceSettings.tsx:88` | Download a backup | `workspace.backup.download` (`uiOnly`, `backups.ts:31-39`) | Chooses the save location. |
| B8 | `features/documents/src/react/pdf/SignatureDialog.tsx:130` and `SigningFieldDialogs.tsx` | Create/adopt a signature or apply a signing mark | `pdf.create_signature` (`signing-questions.ts:59`), `pdf.signingEdit` / `signingRespond` (native) | Signing itself. |
| B9 | `features/documents/src/react/pdfs/PdfsPage.tsx` (download button) | Save a PDF copy | `pdf.export` (human step, `viewer-tools.ts:97-99`) | Chooses the save location. |
| B10 | `apps/desktop/src/renderer/components/CommandPrompts.tsx:64` | Approve/decline a queued command | `commands.answer` (`uiOnly`, `apps/desktop/src/main/commands/service.ts:167`) | Approval. |
| B11 | `features/secrets-vault/src/react/passwords/LoginApprovalPrompt.tsx:18` | Allow a website sign-in | `logins.fill` approval flow (`login-commands.ts:90-128`) | Approval. |
| B12 | `plugins/agent/meetings/src/react/MeetingApproval.tsx:15` | Approve a meeting command | `commands.answer` | Approval. |
| B13 | `apps/desktop/src/renderer/web/BrowserConfirmations.tsx:11` | Confirm a browser action | browser confirmation port | Approval. |
| B14 | `features/views-design/src/react/views/EffectApproval.tsx:31` | Approve a page action | `view.effectDecision` (`uiOnly`, `ipc.ts:28`) | Approval. |
| B15 | `features/tasks/src/react/schedule/panels.tsx:57-78` | Confirm a schedule proposal | `schedule.confirm` (`uiOnly`, `schedules.ts:139`) | Owner confirms the AI's proposal. |
| B16 | `features/extensions/src/react/agent-plugins/PluginControlSettings.tsx:40,54` | Connect/disconnect and grant/revoke scoped plugin control | `plugin.controlSettings.connect/disconnect/grant` (`uiOnly`, `packages.ts:100`) | Token entry and permission grant. |
| B17 | `features/extensions/src/react/SkillImport.tsx:20` | Grant a skill file/terminal access | `skill.enable` (`uiOnly`, `skills/imports.ts:36`) | Permission grant. |
| B18 | `features/extensions/src/react/ExternalMcpPanel.tsx` (add/credential forms) | Add an external MCP server or attach its credential | `integration.add` / `integration.credential` (`uiOnly`, `integrations.ts:11,27`) | Owner setup and secret entry. |
| B19 | `features/extensions/src/react/skills/SkillDialogs.tsx:76-77` | Accept or reject a skill proposal | `skill.accept` / `skill.reject` (`uiOnly`, `skill-learning-ipc.ts:18-25`) | Approval decision: the owner decides whether a learned skill is kept. |
| B20 | `features/secrets-vault/src/react/passwords/LoginCsv.tsx:47-62` | Import a Chrome passwords CSV | `logins.manage {action:'preview'/'import'}` (`uiOnly`, `login-commands.ts:201`) | The CSV holds plaintext passwords; its contents stay with the owner. |

### C. Covered (agent-callable command exists)

| # | Dialog (file:line) | Action | Command (source) |
| --- | --- | --- | --- |
| C1 | `features/admin/src/react/Trash.tsx:99` | View a deletion audit entry | `trash.audit` (`admin/src/tools/trash.ts:55`) |
| C2 | `features/admin/src/react/SetupWizard.tsx:62` | Rescan engines | `workspace.setup.engines` (`workspace-setup.ts:16`) |
| C3 | `features/admin/src/react/SetupWizard.tsx:81` | Enable recommended plugins | `plugin.enable` (`extensions/src/tools/plugins/catalog.ts:84`) |
| C4 | `features/admin/src/react/SetupWizard.tsx:112` | Choose interface language | `settings.set` (`apps/desktop/src/main/app-data-ipc.ts:46`) |
| C5 | `features/admin/src/react/WorkspaceSettings.tsx:57-70` | Set automatic backup frequency | `workspace.backup.schedule` (`backups.ts:26`) |
| C6 | `apps/desktop/src/renderer/components/DownloadNotice.tsx:27` | Open the download folder | `files.open_download_folder` (`apps/desktop/src/main/commands/downloads.ts:9`) |
| C7 | `features/documents/src/react/slides/DeckTitleDialog.tsx:26` | Create/rename a deck | `deck.create` / `deck.rename` (`slides/tools.ts:216,246`) |
| C8 | `features/documents/src/react/slides/HtmlDeckTools.tsx:29` | Edit the deck style guide | `deck.set_style` (`slides/tools.ts:264`) |
| C9 | `features/documents/src/react/slides/HtmlDeckTools.tsx:87` | Mark up a slide | `deck.capture` + `deck.save_markup` (`slides/review.ts:47`) |
| C11 | `features/documents/src/react/slides/Presenter.tsx:45` | Present a deck | `deck.present` (`slides/tools.ts:132`) |
| C12 | `features/documents/src/react/pdfs/PdfsPage.tsx:121` | Rename a PDF | `pdf.rename` (`pdf/page-commands.ts:52`) |
| C13 | `features/documents/src/react/pdfs/PdfsPage.tsx:114` | Move a PDF to Trash | `library.delete` (`library-media/src/tools/renderer.ts:98`) / `files.delete` (`files.ts:160`) |
| C14 | `features/documents/src/react/pdfs/PdfsPage.tsx:79-84` | Share a PDF with chat | `files.share` (`files.ts:294`); `pdf.share` (`viewer-tools.ts:91`) is the `uiOnly` duplicate |
| C15 | `features/documents/src/react/pdf/PdfSigningWorkspace.tsx:23` | Finish signing and save the signed copy | `pdf.finish_signing` (`signing-commands.ts:157`) |
| C17 | `features/documents/src/react/pdf/SigningFieldDialogs.tsx:21` | Edit/remove a signing field | `pdf.update_field` (`signing-commands.ts:49`) / `pdf.remove_field` (`:67`) |
| C18 | `features/documents/src/react/pdf/SigningFieldDialogs.tsx:104` | Apply a signing-field value | `pdf.fill_fields` (`signing-batch-commands.ts:78`) / `pdf.apply_saved_signature` (`:90`) |
| C19 | `features/library-media/src/react/files/CardActions.tsx:74` | Move a file to Trash | `files.delete` (`files.ts:160`) |
| C20 | `features/library-media/src/react/files/CardActions.tsx:103` | Rename a file | `files.rename` (`files.ts:147`) |
| C22 | `features/notes-office/src/react/OfficePage.tsx:30` | Create a document/workbook | `doc.create` / `sheet.create` (`notes-office/src/tools/office.ts:42`) |
| C23 | `features/notes-office/src/react/OfficePage.tsx:30` | Rename/trash an Office item | `doc.rename` / `doc.trash` / `sheet.rename` / `sheet.trash` (`office.ts:95-115`) |
| C24 | `features/notes-office/src/react/QuickNoteDetails.tsx:15` | Edit note tags and links | `note.update` (`edits.ts:34`), read backlinks with `note.backlinks` (`catalog.ts:32`) |
| C25 | `features/notes-office/src/react/stickies/StickiesBoard.tsx:131` | Move a sticky to Trash | `stickies.delete` (`stickies.ts:43`) |
| C26 | `features/notes-office/src/react/NoteEditor.tsx:57` | Move a note to Trash | `note.remove` (`edits.ts:71`) |
| C27 | `features/tasks/src/react/schedule/WatchesWorkspace.tsx:148` | Delete a watch | `watch.delete` (`watch.ts:142`) |
| C28 | `features/tasks/src/react/schedule/WatchesWorkspace.tsx:95` | Create/edit a watch | `watch.create` / `watch.update` (`watch.ts:102,68`) |
| C29 | `features/tasks/src/react/board/TaskEditor.tsx:95` | Create/edit a task | `task.create` (`records.ts:29`) / `task.update` (`task-edits.ts:9`) |
| C30 | `features/tasks/src/react/schedule/editor.tsx:273` | Create/edit a schedule | `schedule.create` (`schedules.ts:83`) / `schedule.update` (`:107`) |
| C31 | `features/tasks/src/react/schedule/RecipePicker.tsx:109` | Preview/apply a recipe | `schedule.recipes` / `schedule.previewRecipe` (`recipes.ts:11`) / `schedule.createFromRecipe` (`:14`) |
| C32 | `features/tasks/src/react/schedule/SchedulesPage.tsx:73` | Move a schedule to Trash | `schedule.delete` (`schedules.ts:131`) |
| C33 | `features/tasks/src/react/board/RunPicker.tsx:44` | Run a task with an engine/model | `task.run` (`runner.ts:101`) |
| C34 | `features/tasks/src/react/board/TrackerImport.tsx:41` | Preview/confirm a tracker import | `task.previewTracker` / `task.confirmTracker` (`references.ts:72,80`) |
| C35 | `features/views-design/src/react/views/ViewEditor.tsx:127` | Create/edit a view | `page.create` (`views/tools.ts:176`) / `page.update` (`:183`) / `view.place` (`:137`) / `view.update` (`:144`) |
| C36 | `features/views-design/src/react/views/CustomPage.tsx:229` | Create a page | `page.create` (`views/tools.ts:176`) |
| C37 | `features/views-design/src/react/views/CollectionView.tsx:68` | Edit/delete/undo a record row | `collection.write` (`views/tools.ts:253`) |
| C38 | `features/views-design/src/react/playground/ChartNotesDialog.tsx:27` | Save/update a chart's name and notes | `visualization.save` (`admin/src/tools/saved-charts.ts:14`) / `visualization.change` (`:24`) |
| C39 | `features/views-design/src/react/playground/SavedCharts.tsx:108` | Edit a saved chart's name/notes | `visualization.change` (`saved-charts.ts:24`) |
| C40 | `features/views-design/src/react/playground/Canvas.tsx:100` | Save a canvas chart to Saved | `visualization.saveCard` (`saved-charts.ts:55`) |
| C41 | `features/views-design/src/react/views/PluginPageAccess.tsx:32` | Grant/revoke a reviewed plugin page | `page.pluginAccess` (`plugin-page-access.ts:8`) |
| C42 | `plugins/agent/difm-calendar/src/react/editor.tsx:81` | Move a task's due date | `calendar.moveTask` (`difm-calendar/src/tools/index.mts:126`) |
| C43 | `plugins/agent/meetings/src/react/recording-controls.tsx:41` | Transcribe a recording | `library.transcribe` (`transcription.ts:59`) + `library.transcriptionProviders` (`:57`) |
| C44 | `plugins/agent/meetings/src/react/recording-controls.tsx:106` | Discard a recording | `recording.discard` (`meetings/src/tools/index.ts:67`) |
| C45 | `features/extensions/src/react/PackageInspector.tsx:43` | Browse plugin files/notes/improvements/data | `plugin.readFile` / `plugin.readNotes` / `plugin.saveNotes` / `plugin.saveImprovement` / `plugin.removeImprovement` / `plugin.trashData` (`plugins/tools.ts:39,61`; `packages.ts:66-85`) |
| C46 | `features/extensions/src/react/PackageReview.tsx:25` | Install/update a reviewed package | `plugin.prepareInstall` (`catalog.ts:51`) / `plugin.install` (`:73`) |
| C47 | `features/chat/src/react/MemoryEditor.tsx` | Edit a memory record | `memory.edit` (`memory-actions.ts:28`) |
| C48 | `features/chat/src/react/ChatReferencePicker.tsx:93` | Read current chat references | `chat.references` (`chat-commands.ts:167`) |
| C49 | `features/admin/src/react/Settings.tsx` (theme/locale/font/tabs) | Change display preferences | `settings.set` (`apps/desktop/src/main/app-data-ipc.ts:46`) |
| C50 | `features/messaging-notify/src/react/messaging/MessagingSettings.tsx:107-112` | Pair/unpair/disconnect a channel | `messaging.pair` / `unpair` / `disconnect` (`messaging-settings.ts:35-40`) |
| C51 | `features/messaging-notify/src/react/notifications/NotificationSettings.tsx` | Save notification preferences | `notification.save` / `notification.preferences` (`notifications.ts:28-30`) |

*C10, C16 and C21 moved to A20-A22 after review; the remaining C numbers keep their original slots.*

## Findings in detail

### F1. `chat.open` is missing (High)

- Evidence: the Past chats panel offers open, rename and trash per row (`features/chat/src/react/PastChats.tsx:78-84`), and "New chat" (`:126-129`). The registry has `chat.list`, `chat.create`, `chat.history`, `chat.delete`, `chat.rename`, `chat.search` (`features/chat/src/tools/chat-commands.ts:86-128`) but no `chat.open`. `navigation.open` can target a page, not a conversation: `targetFor` has no chat entry (`apps/desktop/src/main/commands/navigation.ts:27-36`).
- Why it matters: the AI can find a past chat with `chat.search` and then cannot do anything with it except rename or delete it.
- Fix: add `chat.open { id }` in `chat-commands.ts` `registerHistory`, with a `conversations.open(id)` port wired to the renderer's session switch. Risk `local-reversible` (it is navigation). Test: `features/chat/src/tools/chat-commands.test.ts` (create two chats, open the first, assert the active id).

### F2. Computer-use settings are IPC-only (Medium)

- Evidence: the provider select calls `bridge.run({ type: 'provider' })` (`ComputerUseSettings.tsx:96-99`), the app list comes from `{ type: 'apps' }` (`:61`), and start posts `{ type: 'start', apps }` (`:63,83`). The registry only registers `computer.stop` and `computer.audit` (`apps/desktop/src/main/computer-use/wiring.ts:231-236`).
- Declared gaps already cover provider/apps/state (`development/ai-tool-coverage.md:73-75`), but start is not declared.
- Nuance: choosing which apps the AI may control is an OS-level grant and should stay a human step. Starting a session with apps the owner already granted is not.
- Fix: `computer.provider { provider }` (`local-reversible`), `computer.apps {}` (`read`), `computer.start { apps }` (`external`, approval card naming the apps).

### F3. Skill review/history dialogs are registered but `uiOnly` (Medium)

- Evidence: the dialogs call `{ action: 'accept'|'reject' }` (`SkillDialogs.tsx:76-77`), `{ action: 'rollback' }` (`:120-121`), `{ action: 'archive'|'restore' }` (`:122-124`), `{ action: 'review' }` (`:66`) and `{ action: 'history' }` (`:132`). All are registered as `skill.<action>` with `uiOnly: true` (`apps/desktop/src/main/plugins/skill-learning-ipc.ts:18-25`), so an agent gets `HUMAN_REQUIRED` (`packages/commands/src/index.ts:316`).
- This is already a declared renderer-only gap (`development/ai-tool-coverage.md:89-94`), so the audit confirms it rather than discovering it.
- Fix: expose only the `skill.review` / `skill.history` reads. Keep `skill.accept` / `skill.reject` as human approval decisions (B19); `skill.rollback` / `archive` / `restore` stay an owner decision. `skill.create` already shows the pattern of an agent-facing skill command with an approval (`features/extensions/src/tools/plugins/skill-create-command.ts:34-57`).

### F4. Website-login maintenance is bundled into one `uiOnly` command (Medium)

- Evidence: `logins.manage` is one `uiOnly` command whose input union holds list/write/reveal/delete/preview/import/export/revoke/pending/decide (`features/secrets-vault/src/tools/login-commands.ts:201`; schema `packages/contracts/src/logins.ts:37-48`). The dialogs use it for edit (`LoginForm.tsx:53-69`), delete (`Passwords.tsx:70-71`), import (`LoginCsv.tsx:47-62`), export (`:67-69`) and permission revoke (`Passwords.tsx:47-54`).
- The AI has `logins.list`, `logins.save`, `logins.fill` and `logins.set_redact_in_chat`, so create/fill/redact are covered; maintenance is not.
- Fix: split agent-safe sub-actions out: `logins.delete` (`destructive`), `logins.revokePermission` (`local-reversible`), `logins.update` metadata (`local-reversible`). Keep `import`, `export` and `reveal` human-only: they move plaintext password contents (B1, B20).

### F5. Page import/export is `uiOnly` (Medium)

- Evidence: `ImportPage` (`features/views-design/src/react/views/PageTransfer.tsx:69`) is bound to `view.pageImportReview` / `view.pageImport` (`apps/desktop/src/renderer/composition/views-design.tsx:43-47`); the native command family is `uiOnly` (`features/views-design/src/tools/views/ipc.ts:28,149-155`). Export is the same (`ViewsPage.tsx:76` → `view.pageExport`).
- The AI can already create and patch pages (`page.create`, `page.update`, `features/views-design/src/tools/views/tools.ts:176-185`), so only the bundle round-trip is missing.
- Fix: add agent-facing `page.import { source }` and `page.importApply { token, choices }` that call the same bundle adapter, plus `page.export { id, revision }` as a read. Risk `local-reversible` / `read`.

### F6. Setup state is `uiOnly` (Low)

- Evidence: `workspace.setup.read` and `workspace.setup.complete` (`features/admin/src/tools/workspace-setup.ts:13-15,30-32`), used by `SetupWizard.tsx:22-29,152,172`.
- Fix: expose the read to agents and let `complete` be `local-reversible`. The engine scan (`workspace.setup.engines`) is already agent-callable.

### F7. API-key test/connect are `uiOnly` (Low)

- Evidence: `keys.*` come from `apiKeyRequest.options` with `uiOnly: true` (`features/secrets-vault/src/tools/api-keys.ts:12-15`); the dialog's Test and Connect buttons call them (`KeyRow.tsx:159-167`).
- Saving/removing a key must stay human (secret entry). Testing and connecting do not need the secret value.
- Fix: expose `keys.test` (`read`) and `keys.connect` (`external`) only.

### F8. Scoped plugin-control inventory is `uiOnly` (Low)

- Evidence: `plugin.controlSettings.*` are `uiOnly` (`features/extensions/src/tools/plugins/packages.ts:100`), used by `PluginControlSettings.tsx:40,54,70-79`. Declared gap (`development/ai-tool-coverage.md:84-85`).
- Fix: expose the `inventory` read; connect/disconnect (token) and grant/revoke (permission) stay human.

### F9. Small user-only mutations (Low)

- `schedule.dismiss` (`features/tasks/src/tools/schedules.ts:145`, dialog `panels.tsx:54`): expose; confirm stays human.
- `workspace.backup.cancelRestore` (`features/admin/src/tools/backups.ts:29-30`, button `WorkspaceSettings.tsx:134`): expose.
- `file.saveExtraction` (`features/library-media/src/tools/scan.ts:91-92`, dialog `ScanDialog.tsx:70-74`): keep the human review, or expose the typed submission; this is an owner decision, not a clear bug.

## Fix plan in small independent units

Each unit is a separate branch-sized change with its own test; run only that feature's test file, per the CI rules.

| Unit | Change | Files | Test |
| --- | --- | --- | --- |
| U1 | Add `chat.open { id }` | `features/chat/src/tools/chat-commands.ts`, renderer port in `features/chat/src/react` | `features/chat/src/tools/chat-commands.test.ts` |
| U2 | Add `logins.delete` + `logins.revokePermission` | `features/secrets-vault/src/tools/login-commands.ts` | `features/secrets-vault/src/tools/*.test.ts` |
| U3 | Add `logins.update` metadata-only command | same | same |
| U4 | Keep `logins.import`/`export` human: no agent command for password CSV contents | none | none |
| U5 | Expose `skill.review/history` reads | `apps/desktop/src/main/plugins/skill-learning-ipc.ts` | skill-learning IPC test |
| U6 | Owner decision on `skill.rollback/archive/restore`; `skill.accept/reject` stay human | same | same |
| U7 | Add `computer.provider` + `computer.apps` | `apps/desktop/src/main/computer-use/wiring.ts` | computer-use wiring test |
| U8 | Add `computer.start { apps }` with an approval card | same | same |
| U9 | Add `page.import` / `page.importApply` / `page.export` | `features/views-design/src/tools/views/tools.ts` (+ bundle adapter) | `features/views-design/src/tools/views/*.test.ts` |
| U10 | Expose `workspace.setup.read`, allow `workspace.setup.complete` | `features/admin/src/tools/workspace-setup.ts` | admin tools test |
| U11 | Expose `keys.test` + `keys.connect` | `features/secrets-vault/src/tools/api-keys.ts` | secrets tools test |
| U12 | Expose `plugin.controlSettings.inventory` | `features/extensions/src/tools/plugins/packages.ts` | extensions tools test |
| U13 | Expose `schedule.dismiss` | `features/tasks/src/tools/schedules.ts` | tasks tools test |
| U14 | Expose `workspace.backup.cancelRestore` | `features/admin/src/tools/backups.ts` | admin tools test |
| U15 | Decide `file.saveExtraction` (keep human review or expose) | owner decision, then `features/library-media/src/tools/scan.ts` | library tools test |

Guard against recurrence (the structural fix, not a one-off):

- Add a check that every `uiOnly` command either has a `humanStep` declaration or appears in `development/parity/gap-baseline.json` with a reason. That turns an accidental `uiOnly` into a visible decision.
- Extend the generated `ai-tool-coverage` inventory with the modal actions (the dialog file:line → command id map from this audit) so a new dialog without a command fails a guard.

## Adjacent gaps noticed outside the modal scope

- `page.export` (page JSON export button, `features/views-design/src/react/views/ViewsPage.tsx:76`) is `uiOnly`, same family as A12.
- `memory.decide` is `uiOnly` (`features/chat/src/tools/memory-actions.ts:26-31`), so the AI cannot accept a proposed memory on the Memory page, while `learning.decide` for learned items is agent-callable (`features/learning/src/tools/index.ts:43`). Accept/Forget buttons are at `features/chat/src/react/MemoryEntries.tsx:18,22`.
- `audio.save` (voice settings) is `uiOnly` (`apps/desktop/src/main/audio.ts:158`); `audio.read` is available.
- `pdf.share` and `library.share` are `uiOnly` duplicates of `files.share` (`features/documents/src/tools/pdf/viewer-tools.ts:91`, `features/library-media/src/tools/renderer.ts:110`). Either dedupe or document why both exist.

## Limits

- I could not run the app or the suites (owner rule for this task), so none of this is a runtime confirmation; it is static reading of the checkout.
- Line numbers are from this checkout (`eef05dae`, based on `3a4dff52`).
- Plugin react code only exists for `difm-calendar` and `meetings` in this checkout; the other plugin dialogs are Jini-hosted and were out of scope.
- Whether an approval card is enough for a given action is an owner product decision; the table records the current risk level and the gap, not a final ruling.
