# R1c command registration — 2026-12-06

Started at `0631f918` on `codex/refactor`. The existing `@difm/commands` registry remains the one dispatcher for renderer IPC, browser HTTP and the in-app MCP command projection. No feature workspace, new registry, new user-facing command ID, route, or IPC channel was added.

## Commands moved

| Domain | Definitions normalized or moved |
| --- | --- |
| Existing desktop actions | Replaced `registerAction`, `defineAction` and `registerNativeAction` with `command()` definitions. Renderer adapters still use their existing validated inputs and wire replies. JSON commands normalize results before validation, and native binary/opaque results and UI-only steps stay native. |
| Chat, Tasks and Phone | `navigation.selectSection`, `task.{saveDraft,log,answers,siteNotes}`, `taskRun.{progress,skill,references,draft,complete}`, `phone.saveAttachment`. Kept active tab and task claim checks, task-stop timing and phone limits. |
| Notes, Memory and Action Items | `note.{search,rename}`, `memory.{search,propose}`, `actionItems.{readSource,propose,weeklyTasks}`. Removed the unmounted duplicate Note Append tool definition. The existing `note.append` and `note_append` alias are unchanged. |
| Library, Sheets and Media | `library.{search,get,import,link}`, `sheet.{inspect,query,saveResult}`, `media.{read,crop,rotate,resize,convert,rename,tag,undo}`. Kept shared/attached Library references and the current media selection. The PDF assistant commands from R1b remain typed. |
| Office, Views and Design | Office `doc.*` and `sheet.*` list, read, open, create, rename, duplicate, trash, revisioned edits and undo. Also `view.{catalog,get,place,update}`, `page.{create,update,rename,undo,preview,pin,list,manage}`, `template.{search,install}`, `collection.{list,query,write}` and `widget.search`. Preserved the saved-record and live-editor paths. Twenty-one definitions retain their inverse metadata. Actual inverses still come from the domain result before JSON normalization, so no-op or live draft results do not acquire a fabricated persistent inverse. |
| Schedules and Messaging | `schedule.{propose,list,pause}` and `messaging.{send,receipt}`. The renderer and assistant keep the existing schedule edit and delivery controls. Sends still review the exact paired recipient and message. |
| Vault and Extensions | `secrets.requestCredential`, `plugin.{readFile,readNotes,load,searchLocal}`, `skill.read`, `integration.{listTools,call}` and `web.fetch`. Kept the human credential card, per-run scopes, external grant/session/credential revision, and federated confirmation for phone, scheduled and channel-message callers. |

Composition passes run-bound domain catalogs to the Extensions contribution host before Jini snapshots its MCP projection. Slice binders remain the Wave 2 extraction seams. Existing checked Chat/PDF aliases, renderer command allowlist and the remaining compatibility IPC mounts are unchanged. The live A2UI emission, activity diagnostic, Chat delivery/events and browser companion's timed provider tools keep their specialized bridges. Bundled and external plugin descriptors and approval gates remain separate from first-party argument validation.

The app no longer converts a batch of Jini registrations into commands at startup. The one Jini-owned plugin loading handler stays behind an explicit adapter. Its advertised argument schema and the checked command now come from the same strict Zod object. It requires a non-empty `pluginId`, accepts non-empty `skill` and `file` when provided, and rejects extra properties. Removed the last app-owned AJV compiler and the two direct dependencies, `ajv` and `ajv-formats`. Transitive validators still used by dependencies were left alone.

## Parity and Cloud verification

- The detector now reads typed definitions, native output spreads, shorthand properties, finite literal IDs and the future `features/*/src/tools` roots. Historical aliases still resolve but are no longer evidence that a definition exists. The existing unused `weather_forecast` alias stays for compatibility and is not advertised as a command.
- PDF preview/read classifications now name `pdf.fill`, `pdf.inspect` and `pdf.extract` directly. The old spellings still resolve. No route, channel variant, parity gap or human-only reason was added or removed.
- Node 24.22.3 and pnpm 10.33.2. Frozen installation passed with the updated lockfile. `DIFM_GUARD_BASE=bc7baabc pnpm run gates` passed. Parity checked 601 routes and IPC actions with zero errors. The static inventory found 386 visible command/bridge IDs and 135 UI-only IDs. The transport gate found 37 command aliases, four lifecycle/continuation channels, seven event lifecycles and 104 existing compatibility invokes. Turn-one schema counts stayed at 21/24 for Claude Code and 22/24 for Codex and agy. Desktop typecheck, build, exact guards and the 538-name playbook gate passed.
- `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed. No automated test suites, evals, journeys or installer builds ran. All 13 frozen files are byte-identical at their original paths.
- The emitted browser host started under plain Node with a disposable profile on port 5188. A loopback RPC hand-check passed for conversation create, rename and list, a binary chat attachment, assistant move, invalid command input and the PDF list.
- Cloud blocked the bundled Chromium download with HTTP 403. Interactive UI, real-engine chat and native-owner checks remain for the Mac.

| Guard measure | At `0631f918` | R1c |
| --- | ---: | ---: |
| Exact guard allowance | 1,607 | 1,539 |
| Boundary findings, including cycles | 342 | 274 |
| Boundary findings, excluding cycles | 80 | 79 |
| Runtime directed cycle edges | 4 | 4 |
| Additional type-involving directed cycle edges | 258 | 191 |
| Dependency-cruiser circular diagnostics | 162 | 106 |
| Hook-injection findings | 863 | 863 |

`DIFM_GUARD_BASE=bc7baabc pnpm run guards:prepare` removed 68 exact findings and added none. One legacy feature-to-app-private edge was dropped when tracker output reused the existing command output helper. The other 67 removals were type-involving cycle edges listed below. No rules, thresholds, exemptions, or original size snapshot changed.

## Owner Mac hand-check

Use disposable workspace data and a free browser port other than 5176. Repeat native-only flows in Electron with a separate disposable profile. In both full Chat and the docked assistant, run the equivalent chat request and verify it reaches the same record, current context, and confirmation step as the UI.

| UI check | Equivalent chat check |
| --- | --- |
| Open a workspace page with tabs, switch tabs, change pages, and use sidebar history. Test with two browser tabs. | “Which page, item and tab am I on? Open the relevant tab and go back.” Verify the active-page command does not unexpectedly change another tab or a page the user has left. |
| List/open a task, inspect its playbook and references, save a draft and complete a disposable run step. Preview and cancel tracker import, then approve a fresh preview. | “Find this task and its references, then save a draft and record progress.” Ask for tracker import and confirm it requires the exact staged data. Check that task runner tools are unavailable outside a task run. |
| Search and rename a note, select a source and review an Action Item, and review a memory proposal. Change the selected source while a proposal is pending. | “Find and rename this note, propose the Action Item from this selected source, then remember this just for this chat.” Verify revision/selection checks and that the personal memory review still applies. |
| Open a shared Library file, preview a sheet query, save the result, and review a media edit. Open a shared PDF and preview a fill. Try an unshared file. | “Read this Library item, save a bounded spreadsheet query, and prepare a crop. Inspect and fill the shared PDF as a draft.” Make sure only the current/approved file is used and the actual signature or local-file decision is left to the owner. |
| Create, rename, reorder and pin a Custom page. In Office, edit a disposable document and spreadsheet, then export. Undo after an edit, after a no-op, and after a competing edit. | “Read the active view or editor revision, change this item, then preview and undo the last turn.” Verify the correct inverse, stale revision refusal, accepted content on export, and intact binary download. |
| Check plugin discovery and setup, open the credential card, and list a granted integration. Change a grant or account while a disposable write review is pending. | “Find and load the plugin’s guidance, list this integration’s tools, then propose the write.” Confirm the secure card never exposes a credential, the changed grant invalidates the review, and the tool stays read-only where required. |
| List and pause a schedule with its delivery targets. Pair a disposable channel, approve or decline one exact message, inspect its receipt, and request a phone attachment. | Ask each caller to list permitted commands and perform its supported action. Confirm one approval for the precise paired recipient, no silent send or retry on unknown status, restricted schedule visibility, and correctly scoped phone attachments. |

<details>
<summary>Removed type-cycle edges, grouped by source</summary>

Paths are relative to `apps/desktop/src/main/`.

- `action-items/source.ts` → `desktop-agent-turn-policy.ts`, `library-wiring.ts`, `library/tools.ts`, `workspace-files.ts`
- `action-items/tools.ts` → `action-items/source.ts`, `notes/tools.ts`
- `commands/actions.ts` → `commands/legacy.ts`
- `commands/edits.ts` → `commands/service.ts`, `notes/service.ts`, `trash/ipc.ts`
- `commands/legacy.ts` → `action-modes/router.ts`, `commands/service.ts`
- `desktop-chat-main.ts` → `commands/legacy.ts`, `external-mcp-tools.ts`, `library-wiring.ts`, `library/media-tools.ts`, `messaging-tools.ts`, `notes-wiring.ts`, `phone-artifacts.ts`, `plugins/actions.ts`, `plugins/credential-tool.ts`, `plugins/invoke-tool.ts`, `views/embedded.ts`, `views/tools.ts`, `workspace-files.ts`, `workspace-tools.ts`
- `external-mcp-confirmation.ts` → `chat-ipc.ts`
- `external-mcp-tools.ts` → `command-activity.ts`, `phone-chat.ts`
- `library/media-tools.ts` → `desktop-agent-turn-policy.ts`, `library/tools.ts`, `notes/tools.ts`, `workspace-files.ts`
- `memory-wiring.ts` → `memory/tools.ts`
- `memory/tools.ts` → `memory/run.ts`
- `messaging-tools.ts` → `external-mcp-confirmation.ts`, `messaging-wiring.ts`
- `notes-wiring.ts` → `action-items/source.ts`, `action-items/tools.ts`, `library-wiring.ts`, `notes/ipc.ts`, `notes/service.ts`, `notes/tools.ts`
- `notes/ipc.ts` → `commands/actions.ts`, `commands/edits.ts`, `commands/service.ts`, `notes/service.ts`
- `notes/tools.ts` → `notes/service.ts`
- `plugins/action-media.ts` → `library-wiring.ts`, `library/tools.ts`
- `plugins/actions.ts` → `action-modes/router.ts`, `commands/service.ts`, `desktop-agent-turn-policy.ts`, `library-wiring.ts`, `plugins/action-media.ts`, `workspace-files.ts`
- `plugins/invoke-tool.ts` → `action-modes/router.ts`, `commands/legacy.ts`, `commands/service.ts`, `plugins/scoped-controls.ts`, `views/tools.ts`
- `plugins/learned-skill-tool.ts` → `commands/actions.ts`
- `plugins/scoped-controls.ts` → `external-mcp-confirmation.ts`
- `views/embedded-tools.ts` → `commands/legacy.ts`, `notes/tools.ts`
- `views/tools.ts` → `commands/legacy.ts`
- `workspace-tools.ts` → `desktop-agent-turn-policy.ts`

</details>
