# R1b composition, transport and provider seams — 2026-12-06

Started from `179ca303` on `codex/refactor`. No feature package was extracted. The existing workspace, preload CJS sources and globals, literal channels, route/tool parity classifications, and all 13 frozen canvas files are unchanged.

## Composition and Wave 2 handoff

Both Electron and the loopback web host call `main/composition/index.ts` with `ServicePorts` and consume its `CompositionServices` handle. The host entry points still own profile locking, restore recovery, startup failure handling and publication of readiness. Composition owns workspace startup, migrations, subscriptions, and ordered stop/drain. The command catalog is bound before the assistant takes its MCP snapshot. Electron uses its own main-frame sender and the browser host uses its authenticated, per-tab synthetic sender.

`main/composition/manifest.ts` is the bind-completeness list. Wave 2 can replace the following binders without adding another root or extracting a sibling feature's implementation.

| Binder under `composition/slices/` | Handoff |
| --- | --- |
| `chat.ts`, `tasks.ts` | Session/history/approval and engine inventory in Chat. Task commands, drafts and route mounts in Tasks. The runner and picker handoff is in `bridges/tasks-chat.ts`. |
| `library-media.ts`, `documents.ts`, `notes-office.ts`, `views-design.ts` | Library/media lifecycle and transcription, PDF/sheets/slides and signing, Notes/Office adapters, and Custom/Design page wiring. The Library–Documents bridge publishes the shared change and stages slide assets. Office–Documents passes PDF/Library ports to Notes. Views–Documents owns embedded editors, Office session and export. The adjacent Library–Chat and Files–Office bridges bind references, attachments, downloads and viewer opens. |
| `secrets-vault.ts`, `extensions.ts` | Vault/key selection and notification glue. Vault–Extensions injects credentials and plugin health inputs. Tasks–Extensions injects the existing plugin task-data contribution. |
| `admin.ts` | Workspace setup/backups, activity, trash maintenance and Dashboard mount. Admin–Trash binds the existing collections, visibility refreshes and cleanup. Admin–Settings binds sidebar groups, preferences and navigation inputs. |
| `calendar.ts`, `schedules.ts`, `messaging-notify.ts`, `meeting.ts` | Calendar provider/local sources, scheduler power and delivery, notification/phone/messaging/audio, and recording/attachment lifecycle. These retain their current ports and startup order. |

Settings, health, extension and command contributions use neutral `@difm/contracts` descriptors. The renderer shell passes optional page-bar, Settings workspace and Dashboard calendar slots by prop. The existing Trash settings panel is supplied in the workspace slot. No slot adds a control by default.

Calendar uses the existing `plugins/agent/google-calendar` server through the app binder in `bridges/google-calendar.ts`. The provider port uses list/create/update/propose, not MCP tool names. The adapter keeps the same Google plugin/server IDs, primary calendar, OAuth scopes and client ID/secret targets, read/write-grant checks, draft proposal, account-session recheck and approval behavior. The Calendar credential shorthand now comes from the plugin's metadata. Dashboard and nav copy describe a synced calendar without assuming a provider. Calendar's branded connection instructions remain translated.

## Transport inventory

Chat and PDF's procedures are their Zod command definitions. They use the existing `CommandRegistry` for schema validation, execution, caller scoping and available MCP tools. `transport/chat.ts` and `transport/pdf.ts` map old wire names and project existing responses. They do not store a second set of command handlers. `transport/handle-ipc.ts` checks the frame before invoking the registry or a stream port. The common redaction wrapper still covers migrated and unmigrated requests. Browser RPC preserves its existing same-origin/token/tab checks and enters that same handler through the browser sender.

| Surface | Concrete contract and exceptional behavior |
| --- | --- |
| Chat commands | 19 aliases under `difm:chat:`: redact, agent-plugin-exclusions, answer-approval, pending-approval, search, list-conversations, create/load/rename/delete-conversation, inventory, rescan-agents, read/save-selection, upload/resolve-files, references/save-references, and open-public-link. Aliases preserve raw-string redaction, argument-free reads, and the old no-value replies. Browser public links stay in the browser click handler so user activation and browser open behavior are preserved. |
| Chat lifecycle and subscriptions | Electron start/detach/stop and live-document continuation are four checked non-command channels. Electron sends `{ deliveryId, event }` on `difm:chat:event`; a terminal event, renderer destruction, explicit detach or host stop removes the reader. Browser excludes the three Electron delivery wires from RPC and uses `POST /__difm/ag-ui` SSE and `POST /__difm/ag-ui/stop` (204 on success). HTTP close detaches SSE; malformed stream admission returns redacted 400 JSON. The app/external owner scopes and live-document restrictions are unchanged. Approval, history, inventory and picker notifications still unregister their renderer listeners. |
| PDF commands | All 18 `difm:pdf:` invokes: list, import, read, open, find, view, view-state, sign-start, share, rename, preview, save, load-asset, sign-state, sign-detect, sign-update, sign-adopt, sign-finish. Binding includes the old open/find/view loop. Sign detection still returns the suggestions array, finish returns the private viewer draft to the renderer, and share returns no value. PDF change and view-change still have matching subscribe/unsubscribe channels. Shared-PDF assistant inspect/fill/merge/split/extract now use typed Zod definitions directly instead of the legacy JSON-schema adapter. |
| Browser transfer | RPC continues to use MessagePack `{ value }` and redacted 400 `{ error }`. Chat upload bytes are decoded to ArrayBuffer before command validation. PDF imports retain the multipart allowlist and picker limits. PDF saves retain octet-stream and filename/result headers. The transfer directory is removed on success and failure; video cancellation and WebSocket disconnect cleanup stay in their transport adapters. |
| Specialized senders | App version keeps its trusted, top-level frame check without requiring the current main window. The native computer Stop banner remains a one-way channel with its own banner sender check and listener teardown. Widget/video/MCP sandbox protocol handlers are not IPC aliases and retain their dedicated host guards. |

### Remaining IPC worklist

104 legacy invokes remain mounted by their existing registrars. The strings below omit the `difm:` prefix. Shared multiplexers keep their existing action discriminators in the parity gate. Migrate each group with its owning slice and retain its sender checks, projections, events and human steps.

| Owners | Channels |
| --- | --- |
| Root/admin | `app:get-version`, `activity:list`; `commands:{invoke,state,answer,navigate}`; `setup:{read,engines,complete}`; `trash:request`; `backup:{list,create,schedule,download,restore,cancel-restore}`; shared App Data `app:{read-display,save-display,change-sidebar,list-charts,save-chart,change-chart}`. |
| Tasks/Chat bridge | `tasks:{open,execute,approve,confirm-tracker,create,delete,detail,list,preview-tracker,references,save-reference,step,types,update}`; `phone-runs:request`. |
| Library/Notes/Office/Documents | `files:{drop,request}`; `library:{drop,request,delete-document,get-document,image,import,list,preview}`; `notes:{backlinks,edit-task-draft,get,links,mutate,search}`; `action-items:{decide,inspect,list}`; `sheets:request`; `decks:request`; `memory:{list,mutate}`. |
| Views/Design | `views:request`, `design:request`; shared App Data chart actions above. |
| Calendar/Schedules/Meeting/Messaging | `calendar:request`, `schedules:request`, `recording:{renderer,request}`, `notifications:request`, `messaging:request`, `audio:request`. |
| Vault/Extensions | `api-keys:{open,request}`; `logins:request`; `secrets:{answer,create,delete,list,rotate}`; `mcp:{add,check,credential,grant,list,remove}`; `plugins:{connect,control-settings,file,install,layers,list,preview,preview-bundled,purge,remove,remove-improvement,save-improvement,save-notes,search,toggle}`; `skills:{catalog,enable,import,request}`; `action-modes:request`; `computer-use:request`. |

The remaining preload listeners have paired removals. The `changed` channels are action-modes, audio, backup, calendar, commands, computer-use, decks, design, files, library, logins, memory, notes, notifications, phone-runs, plugins, recording, schedules, skills, tasks, trash and views. App Data separately relays display/chart changes, API Keys relays `open`, and recording relays `capture` and tears down its additional Library subscription.

Use `pnpm run transport:check --inventory` for registrar paths, including loops, shared handlers and the one-way `computer-use:stop-banner` channel. The static gate checks 145 concrete sandboxed preload invokes against the host mounts, the 37 command aliases against command definitions, all Chat/PDF browser RPC mappings, and the seven migrated preload event pairs. The sandboxed preload does not import new code.

## Cloud verification and ratchet

| Guard measure | At `179ca303` | R1b |
| --- | ---: | ---: |
| Exact guard allowance | 1,615 | 1,607 |
| Boundary findings including cycle edges | 348 | 342 |
| Boundary findings excluding cycle edges | 81 | 80 |
| Runtime cyclic directed edges | 4 | 4 |
| Additional type-cycle directed edges | 263 | 258 |
| Dependency-cruiser circular diagnostics | 166 | 162 |
| Hook-injection findings | 865 | 863 |

`DIFM_GUARD_BASE=bc7baabc pnpm run guards:prepare` removed eight exact entries and added none:

- Five type-cycle edges: Chat IPC → command actions, desktop chat runtime → PDF access, and PDF access → agent turn policy, Library tools and workspace files.
- Two Dashboard hook findings: summary and notification-parameter hooks now use injectable props.
- One legacy Calendar feature → app-private External MCP import.

No thresholds, exemptions or original size snapshot changed. The ratchet was measured without generated `dist/web` files so the three existing emitted-path diagnostics weren't accidentally removed from the source-only allowance.

- Node 24.22.3 and pnpm 10.33.2. Frozen dependency installation passed.
- `DIFM_GUARD_BASE=bc7baabc pnpm run gates` passed. Parity checked 601 routes and IPC actions with zero classification errors. The transport, turn-one tool, desktop typecheck, main/preload and renderer builds, exact guard comparison, and playbook fixture check (538 names) all passed.
- `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed the negative guard diagnostics.
- `pnpm --filter difm-desktop run build:web` passed. Plain Node served the disposable browser profile. A loopback hand-check verified the document, refusal without an auth token, Chat create/list/rename/load, PDF list and the invalid-input error envelope, AG-UI Stop, same-profile rejection, and profile lease release on normal shutdown.
- No test suites, evals, journeys or installer builds ran. The Playwright Chromium download was denied by Cloud's network policy, so the interactive UI and real-engine checks are left to the owner.

## Owner Mac hand-check

Use a disposable profile and a free browser-mode port other than 5176. Repeat native checks in Electron with a separate disposable profile. Check both full Chat and the docked assistant for the equivalent request. Real engines, Google account authorization, native dialogs and signing require the owner.

| UI check | Equivalent in-app chat check |
| --- | --- |
| Open Chat, create/rename a conversation, attach a file, add a reference, stream a reply, stop it, reload/reconnect, search and reopen it, then move it to Trash and restore it. Rescan engines and change the picker. Check two browser tabs and switching between dock and full Chat. | “List available engines, pick one, find this earlier reply by phrase, and open its conversation. What references can you see?” Try reading an unshared file and verify it is unavailable. Check that a pending approval still returns to the correct conversation. |
| Import a disposable PDF and open it. Find text, adjust the view, toggle sharing, preview edits and download. Detect/add/edit/remove fields. Adopt or clear a mark, cancel finish once, then finish a disposable copy. Verify browser download and native dialog/cancel behavior. | “Find this shared PDF, show page text, open the right page, and prepare a filled or merged draft. Start signing and propose Finish.” Verify an unshared PDF stays inaccessible and the actual mark/approval remain human actions. |
| In English and Spanish, connect Google Calendar using API Keys, then check read-only and write grants. Refresh Calendar and Dashboard, open an event from Dashboard, cancel a proposal, approve a disposable event, and change account/grant while a proposal is pending. | “Show today’s events and open that event. Propose a harmless event and then reschedule it.” Confirm the correct account, stale-proposal rejection, no write without approval and unchanged Google-specific labels in connection UI. |
| Open shell controls, Dashboard, Settings Workspace and Trash. Change a setting, move a task, open it from a notification, and open a PDF or Office item from Files and Custom. Quit during a reply and reopen. Attempt a second host against the same disposable profile and verify the lease. | “Change the interface preference, move the task, open its notification, then export this Office item to the chat.” Check the same confirm/cancel, Trash, live-page and download behavior. |
