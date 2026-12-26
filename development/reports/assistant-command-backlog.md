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

| Dialog or group | Direct commands and owner interactions |
| --- | --- |
| Workspace setup, memory/CPU, and Trash details | `workspace.setup.read`, `workspace.setup.engines`, `workspace.setup.complete`, `diagnostics.memory.get`, `trash.audit`, `trash.restore`, `trash.purge`, `trash.empty`. Engine sign-in stays with the owner. |
| Workspace backup and restore | `workspace.backup.list`, `workspace.backup.createLocal`, `workspace.backup.restoreLocal`. Encrypted archives require the owner to enter a passphrase. |
| Chat settings, history, deletion, and references | `settings.get`, `settings.set`, `chat.list`, `chat.rename`, `chat.delete`, `chat.references`, `chat.saveReferences`. The save command now uses an in-chat approval showing the exact set of grants and any removals. |
| New/edit task, delete, drafts, and tracker review | `task.types`, `task.get`, `task.create`, `task.update`, `task.confirmStatus`, `task.delete`, `task.editDraft`, `task.approveDraft`, `task.previewTracker`, `task.confirmTracker`. |
| Schedules, recipe and proposal review, watches, and event links | `schedule.overview`, `schedule.create`, `schedule.update`, `schedule.recipes`, `schedule.previewRecipe`, `schedule.createFromRecipe`, `schedule.confirm`, `schedule.dismiss`, `schedule.delete`, `watch.create`, `watch.update`, `watch.delete`, `eventLink.overview`, `eventLink.create`, `eventLink.change`. Raw link credentials stay in the renderer. |
| Calendar event editor and move task due date | `calendar.read`, `calendar.create`, `calendar.update`, `calendar.delete`, `calendar.moveTask`. |
| Files and Library folder, details, deletion and scan | `files.folder.create`, `files.get`, `files.rename`, `files.delete`, `library.link`, `library.tags`, `library.delete`, `file.saveExtraction`. |
| Office Doc/Sheet creation and rename | `doc.create`, `doc.rename`, `sheet.create`, `sheet.rename`. |
| PDF rename, delete, signing, signature and field editor | `pdf.list`, `pdf.rename`, `library.delete`, `pdf.signing_state`, `pdf.add_field`, `pdf.update_field`, `pdf.remove_field`, `pdf.set_signer`, `pdf.create_signature`, `pdf.apply_saved_signature`, `pdf.start_signing`, `pdf.finish_signing`. The owner supplies their signing appearance and confirms signing. |
| Slides title, asset picker, style, markup and presenter | `deck.create`, `deck.rename`, `files.search`, `visualization.list`, `deck.update_slide`, `deck.set_style`, `deck.capture`, `deck.save_markup`, `deck.present`. |
| Plugins, connectors, MCP credentials, and Computer Use settings | `plugin.describe`, `plugin.prepareInstall`, `plugin.install`, `plugin.previewFile`, `plugin.readFile`, `plugin.saveNotes`, `plugin.saveImprovement`, `plugin.removeImprovement`, `plugin.enable`, `plugin.remove`, `plugin.trashData`, `integration.add`, `integration.check`, `integration.signIn`, `integration.remove`, `computer.state`, `computer.audit`, `computer.set_provider`, `computer.stop`. The owner enters credentials, grants OS access and starts Computer Use sessions. |
| Skill details, proposal review and history | `skill.search`, `plugin.readFile`, `skill.import`, `skill.review`, `skill.mark`, `skill.history`, `skill.rollback`, `skill.archive`, `skill.restore`. Imported skill terminal and file grants still go through the owner-only `skill.enable` flow. |
| Vault, API keys, channel credentials, password editing/import/export and login authorization | The associated settings and metadata have commands. Raw secret entry, password CSV transfer, and sign-in decisions stay with the owner. |
| Charts save and notes | `visualization.saveCard`, `visualization.list`, `visualization.change`. |
| View editor, record edit, page import, plugin page access and effect confirmation | `view.get`, `view.update`, `page.create`, `page.update`, `collection.read`, `collection.write`, `page.export`, `page.previewImport`, `page.import`, `page.pluginAccess`. Import reuses the renderer bundle validation and binds its review token to this chat. Custom-page simulation effect confirmation still belongs to its existing owner card. |
| Recording and transcription choice, discard, review | `recording.start`, `recording.status`, `recording.stop`, `recording.discard`, `recording.prepareReview`, `recording.open`. Recording requires OS permission and the owner reviews external transcription. |

This is a source audit of dialog outcomes and the existing parity map. It does not verify every renderer control in a running app. Native file selection, secrets, and OS prompts require a real user session.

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
