# R2 Chat and phone-run lifecycle — 2026-12-06

Started at `15203968` on `codex/refactor`, after Secrets Vault and Notes/Office. Chat now has the standard private `@difm/chat` workspace with five source-first, emitted ESM exports. Chat, inventory, references, Memory and phone actions use one Zod-checked catalog and the existing app dispatcher on IPC, authenticated browser RPC and assistant MCP. No new procedure registry or durable-run store was introduced.

## What moved

| From | To |
| --- | --- |
| `main/chat-*.ts`, `assistant-bridge.ts` and `desktop-chat-main.ts` | Chat adapters own the AG-UI session and replay, approvals, loopback MCP listener, bridge executor, run stream/watchdog/projection, conversation SQLite, search/migration, attachments, references and surface upgrades. The app supplies its existing scoped registry, diagnostics and turn policy. |
| `main/desktop-agent-{runtime,selection,inventory}.ts`, inventory cache and CLI and reply adapters | Chat adapters own runtime/inventory policy, CLI definitions, saved selection and reply activity. The app retains the bundled Codex and Antigravity loaders at their existing external paths. |
| `main/phone-*.ts` and Tasks Run phone/picker actions | Chat owns paired execution, recovery, review state and SQLite history. `./tools` owns the picker and phone catalogs. An app bridge injects the existing Library/PDF adapters and Messaging handoff. |
| `main/memory*`, `workspace-tools.ts` and chat commands | Chat's Memory adapter consumes the independent `@difm/memory` kernel. `./tools` owns command validation and workspace context. Checked IPC and Trash stay in the app. |
| Memory page, chat progress, delivery transport, approval notice and history search | `./react` owns the Memory views and CSS, stream/reattach client and chat leaf views. App composition supplies hooks, formatting, shell primitives and live editor delivery. Memory remains under R1d's routed page recovery boundary. |
| Shared chat/phone DTOs | `@difm/contracts` owns shared wires and ports. Compatibility re-exports keep existing app and pinned renderer call sites working. |

The binder is `main/composition/slices/chat.ts` on the existing manifest. Existing route and command IDs did not require parity JSON changes. The app mounts stream/stop/live-editor continuations as narrow transport ports and supplies Admin with pending approval, activity and protected-chat integration. R1d records unexpected adapter, stream and persistence failures. Expected refusal, cancellation and missing-reference paths remain distinct.

## Published Batch 2 seams

| Consumer | Exports from `@difm/contracts` |
| --- | --- |
| Tasks | `AgentSelection`, `DesktopAgentSummary`, `agentSelectionInput`, `ChatRunControl`, `ChatRunStreamPort`, `PhoneRunQueryPort`, `PhoneRunHistoryPort`, `PhoneRunsBridge`, and the phone request/summary/detail/review DTOs and queue links. Tasks renders the queue and invokes Chat's commands. |
| Messaging and Notifications | `PhoneRoute`, `PhoneRunIngress`, `PhoneExecutionPort`, `PhoneScope`, `PhoneReviewSlot`, `PhoneReviewRequest`, `PhoneReviewDecision`, `PhoneApprovalTarget`, `PhoneAttachment` and `PhoneDelivery`. Messaging hands Chat an already-paired route. Chat owns execution, history, review and cancellation. |
| Extensions | `ChatContextSlot`, `ChatScopeReader`, `ChatRunCaller`, `ChatToolProfile`, `ChatPluginTurnSlot`, `ChatPluginUsage`, `ChatAgentPluginsEvent`, `ChatSurfaceUpgrade` and `ChatNativeRun`. They carry turn context and plugin usage without handing Extensions a Chat or credential store. |
| Documents | `ChatDocumentSlot<Deck, Format>`, `LiveDocumentCall`, `LiveDocumentOperation`, `LiveDocumentSnapshot`, `DeckRenderOperation`, `LivePageOperation`, `TimedLiveDocumentOperation`, `PhoneArtifactSlot` and `ChatAttachmentLibraryPort`. The app still specializes the deck types and binds the same single-claim request to the initiating chat. |
| Host delivery and diagnostics | `ChatTransportPort`, `ChatRendererDelivery`, `ConversationBridge`, `ChatApprovalNoticePort`, `ChatFailureReporter` and `ChatOperationDispatcher`. |

`./testing` exports run and context doubles, `runChatRunDeliveryContractTests(factory)`, and `runPhoneRunPersistenceContractTests(factory)` with in-memory and SQLite fixtures. Chat consumes the published Notes reader and scoped Vault bindings through app composition. The independent First Call, Codex Startup and Meeting surfaces and the Memory kernel are unchanged. The full Chat/dock shell retains its existing meeting, audio, page-publication and sidebar inputs. Chart/data and ShellChrome render paths pinned by frozen canvas stay in place. `desktop-agent-turn-policy.ts` is byte-identical to `15203968` at its original path for the later AINSEP merge.

## Guard ratchets

Trusted base `bc7baabc`. `pnpm run guards:prepare` removed 45 exact guard findings and 28 error findings from the starting allowances. Both baseline diffs are deletion-only. No allowance increased, no ratchet or exemption was loosened, and the 13 frozen files are byte-identical.

| Measure | At `15203968` | After Chat |
| --- | ---: | ---: |
| Exact guard findings | 1,330 | 1,285 |
| Contract impurities | 11 | 10 |
| Legacy feature imports of app-private code | 32 | 26 |
| Additional type-cycle edges | 124 | 108 |
| Runtime cycle edges | 2 | 2 |
| Unresolved import findings | 2 | 1 |
| Hook injection | 765 | 753 |
| Renderer effects | 187 | 181 |
| Cognitive complexity | 30 | 28 |
| Empty-block lint | 1 | 0 |
| Error ratchet total | 547 | 519 |
| Catch did not use its error | 392 | 375 |
| Uncataloged catch copy | 137 | 127 |
| Vague error copy | 18 | 17 |

Boundary findings fell after separating run services and moving the phone and picker catalogs out of Tasks Run. The app bridge still has existing type-only cycles around the turn policy, scoped registry, Tasks host, activity, and plugin/browser providers. The feature workspace has no app or sibling feature dependency. Memory and the chat leaf views account for the hook drops. Memory changes and Chat event/stream effects now pass through host command and delivery adapters. Replay and recovery dropped both complexity findings without changing event order. Error drops cover migration, sessions, startup, inventory, attachments/references, credential cards, Memory commands, phone recovery/delivery and renderer stream handling.

## Cloud verification

- Node 24.22.3 and pnpm 10.33.2. The isolated frozen install built Chat and the desktop. The Chat no-emit source project typechecked. A return annotation on the existing Notes/Office binder was needed for portable declaration emission through the isolated pnpm links. It changes no Notes behavior.
- The emitted Node browser host and explicit `@difm/source` host passed the same disposable loopback hand-check with a fixture CLI and no signed-in engine. It covered missing auth and invalid input, inventory, history/search, one ordered terminal frame, same-run replay, cross-thread replay rejection, stop, Memory mutation/publication, the phone queue read, and feature CSS.
- Electron Builder 26.18.0 staged Linux x64 with Electron 43.8.13. In the staged executable's Node mode all five Chat exports resolved from emitted files in ASAR with no workspace link or feature source. The packaged adapters opened an in-memory SQLite phone record and an AG-UI turn from the staged package. The relative Memory CSS and bundled engine adapter files were present.
- After `git pull --rebase origin codex/refactor`, `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed. Parity checked 608 routes and actions with zero classification errors. Transport, turn-one MCP, typecheck, builds, feature conformance, both ratchets and the 538-name playbook check passed. The browser host was emitted first with `pnpm --filter difm-desktop run build:web`, as existing guard-visible fixture imports reference it. The trace formatter now reads the same redactor directly from `@difm/contracts`. No eval runner was invoked.
- No automated suites, evals, or journeys ran. Mac UI, real-engine and external approval flows, a live phone pairing, native dialogs and signing remain owner checks.

## Owner Mac hand-check

Use a disposable profile for Electron and browser mode on a free port other than 5176. Repeat applicable prompts in both full Chat and the docked assistant. Use a disposable pairing and no production credentials or records. Repeat the Memory and picker checks in Spanish as well as English.

| UI check | Exact prompt or phone message |
| --- | --- |
| Select each configured CLI and Fast model, start and rename a chat, switch to the dock mid-stream, reconnect the reader, then reopen history. Verify the same transcript and one terminal event. | “Give me three short paragraphs about why leaves change color, then summarize them in one sentence.” |
| Stop with a queued message, discard one held message, send another, then retry. Open the conversation in another window and check isolation. | “Write a long numbered outline for a weekend museum trip.” Then queue “Replace that outline with just three stops.” |
| Select Office text, switch tabs, approve then decline a change, and check the exact revision. Export a staged deck. Verify that only the originating renderer services the live request. | “Which document, tab, and text did I select? Propose replacing only that selection with ‘Draft for review’. Wait for approval before applying it.” Then “Export slide one of the open deck as PDF. Do not edit the deck.” |
| Attach a disposable file, separately grant and then remove a note reference. Verify an unshared sibling is unreachable and history search reopens the right message. | “Summarize the attached file and the note I shared. Cite the source references. Do not read any other file.” Then “Find the earlier message that mentioned the museum trip and open it.” |
| Open and dismiss a secure credential card from both surfaces. Verify the conversation, stream, activity and logs contain no credential value. | “Open a secure credential card for an API key labeled Chat hand-check. Leave the value blank and do not ask me to paste it in chat.” |
| In Memory exercise Saved, Candidates, search, add/edit text and scope, accept/forget, pin/unpin, pagination, and Trash/restore. A proposal should not be available as accepted memory until reviewed. | “Remember for future chats that I prefer a quiet workspace.” After accepting it, “Find the accepted memory about my workspace preference.” |
| Complete, stop and recover paired runs through the phone and Work → Inbox. Use slash status/stop and try both approve and deny from each side. Check artifact links and the same review state on both surfaces. | “Make a CSV with two columns and three example rows, attach it here, then show the DIFM result link.” Then “With my approval, run the disposable demo server’s review-only action on record Demo-1. If I deny it, do not retry.” |
| In the staged app, enable and exclude a disposable Agent Plugin for one chat, reopen the chat, and inspect the Using strip, page/tab context and packaged assets. | “Which Agent Plugin guidance did you use in this chat? Exclude that plugin from this chat, and tell me which page and tab are still open behind the assistant.” |
