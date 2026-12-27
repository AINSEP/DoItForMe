# Workspace storage, approvals and responsiveness

Branch `fix/backlog-1226-data` starts at `dde6f806` on `main`. The code head is `38098944`. The report commit is the final branch head. [Draft pull request](https://github.com/AINSEP/DoItForMe/pull/349)

## 1. Audit retention

`2050cf14` stops recording the verified pure polling commands `keys.status`, `messaging.status`, `recording.status` and `skill.status` in `command_operations`. The meeting eval still checks that the assistant completed the status read through `tool_attempts`. [Command audit adapter](../../features/admin/src/adapters/command-operations.ts#L5) · [Meeting eval](../../evals/scenarios/meeting.json#L17)

Startup applies a 90-day limit to eligible new rows in the command and tool audit tables. Only new inserts set the nullable retention timestamp. Updates leave that timestamp alone, so existing and imported unmarked rows remain outside the delete predicate regardless of their date. The command sweep retains unfinished and approval-related records and runs before the registry creates its in-memory undo stack. The tool sweep limits pruning to completed, approval-free reads without login metadata. It preserves writes, unresolved attempts and review evidence used in Activity. [Command retention](../../features/admin/src/adapters/command-operations.ts#L8) · [Tool retention](../../features/admin/src/adapters/tool-activity.ts#L85)

| Store | Retention decision |
| --- | --- |
| Schedule runs and entries | Keep the run records, slot claims and details. The runs carry tokens and cost, determine the current schedule summary and link delivery notifications to their originating run. The entries are the saved run details. [Scheduler store](../../packages/scheduler/src/sqlite.ts#L9) · [Notification join](../../features/messaging-notify/src/adapters/notification-sources.ts#L45) |
| Task attempts and receipts | Keep task execution and goal history. Task attempts drive recovery and mutation guards, and action receipts refer to their attempt and can have uncertain outcomes. [Task recovery and guards](../../features/tasks/src/adapters/task-runner-storage.ts#L6) · [Attempt and receipt schema](../../features/tasks/src/adapters/execution/schema.ts#L1) |
| Daemon event log and Jini-managed jobs and operations | Jini owns the daemon event log, routine persistence and integration operation store. The event-log store needs an age policy for newly written, sealed runs with an explicit way to pin run IDs used for replay. The routine store needs to preserve claim and spend evidence when expiring settled attempts. The integration operation store needs to retain leases, uncertain vendor effects and idempotency keys when expiring terminal records. The app has no independent lifecycle proof for pruning those rows. [Daemon event log binding](../../features/chat/src/adapters/chat-database.ts#L187) |

## 2. Unanswered approvals

`f24fa11a` requires a recorded refusal before a false result counts as declined. Desktop queue close reports abandonment and the command ledger records cancellation. Explicit rejection and expiry retain their own outcomes. Browser action and form reviews forward the card's refusal reason. Electron's native fallback shares one response for Cancel, Escape and window dismissal, so that ambiguous result is treated as unanswered. Closing the workspace window resolves its command queue even when the app remains resident. [Queue and relay](../../apps/desktop/src/main/commands/service.ts#L94) · [Browser reviews](../../apps/desktop/src/main/browser-tab/wiring.ts#L47) · [Native fallback](../../apps/desktop/src/main/external-mcp-confirmation.ts#L12)

## 3. Unchecked checklist items

`d24a7556` scopes an unchecked tool and exact input to the reply that showed the checklist. A new reply can ask about it again and must receive its own answer. Existing affirmative grants keep their previous scope and revision checks. [Grant lookup](../../features/chat/src/adapters/chat-approval-grants.ts#L19) · [Owner checklist regression](../../features/chat/src/adapters/chat-owner-plan.test.ts#L36)

## 4. Phone reviews

`a5310869` relays external as well as destructive registry reviews to the paired phone. Direct message and draft sending also use the phone review path when the run belongs to the phone. Reviews carry the title, preview details or command summary, and exact arguments. An oversize review fails closed with a message instead of displaying cut-off details. The existing paired user, chat, and review target checks still authorize inbound answers. An unanswered send reports `not_sent`. [Registry phone relay](../../apps/desktop/src/main/commands/service.ts#L21) · [Paired reply check](../../features/messaging-notify/src/core/messaging/inbound.ts#L26) · [Phone review formatting](../../features/chat/src/adapters/phone-reviews.ts#L30)

## 5. Memory diagnostics

`fba6540d` handles missing process inventories as an unavailable reading. The old adapter threw when a bounded OS probe failed or omitted the app PID, and the fallback classified that as a `diagnostics.memory.sample` incident. Simulating a missing probe returned null metrics and no incident. Unexpected host or schema failures still retain their existing incident reporting. The historical invocation's original cause could not be verified. [Sampler](../../apps/desktop/src/main/composition/diagnostics/memory.ts#L63) · [Regression](../../apps/desktop/src/main/composition/diagnostics/memory.test.ts#L56)

## 6. Workbook stalls

`bd2a939d` moves explicit recalculation into a worker and admits one active recalculation at a time. The worker uses the existing formula engine and workbook size checks. The host still checks the editor target and revision before committing the returned workbook and writes the same undo snapshot. Failed worker jobs never reach that commit. The focused test compared the worker and local outputs for a cross-sheet formula and verified the source stayed intact. [Worker](../../features/views-design/src/adapters/views/workbook-recalculation.ts#L4) · [Editor transaction](../../features/views-design/src/adapters/views/embedded-store.ts#L62)

Workbook opening and XLSX parsing, recalculation triggered by edits, exports, and editor snapshot encoding and decoding remain on the host. Moving them together requires format parity for the existing grid and imported original, plus the revision check and undo tests across all entry points. The delivered slice changes neither the XLSX codec nor the persisted representation.

## 7. Calendar date bounds

Already done on the base. `taskEntries` calculates both dates on the first all-day task and passes the cached pair to each subsequent overlap check. Timed tasks use timestamp comparisons. [Calendar sources](../../plugins/agent/difm-calendar/src/core/sources.mts#L23)

## 8. Startup ordering

The current startup ordering stays in place. Bundled seeding publishes plugin records and task definitions in batches, and can publish an installed record after the renderer would have edited it. Schedule construction uses the final set of plugin upgrade declarations and immediately arms the scheduler. Computer-use startup registers its IPC handler alongside its commands. The chat runtime snapshots the shared registry after command registration. Moving the wait alone would expose a partial catalog, allow schedules to start before their upgrades, or leave IPC unavailable on the first renderer request. A safe change needs staged IPC for those dependent surfaces, package mutation fencing, and a shutdown drain for the late stage. [Current startup barrier](../../apps/desktop/src/main/composition/workspace.ts#L60) · [Batch publication](../../features/extensions/src/adapters/plugins/bundled-catalog.ts#L66) · [Schedule upgrades](../../features/tasks/src/adapters/schedule/upgrades.ts#L30) · [Computer IPC](../../apps/desktop/src/main/computer-use/wiring.ts#L292) · [Chat catalog staging](../../apps/desktop/src/main/composition/chat-runtime.ts#L19)

## 9. Chat usage

`desktop_chat_usage` has one row per finished reply run ID, with its conversation, event timestamp, engine, model, nullable token counts and direct cost. It indexes timestamp and conversation-plus-timestamp. `desktop_chat_usage_session_charges` stores compact numeric readings, the reconciled delta, and the resulting baseline for each hashed engine/session key and reply. Both tables are updated in one transaction. Inserting an older reply reprojects the affected session from that point forward using Jini's existing cost logic. [Table definitions and cost projection](../../features/chat/src/adapters/chat-usage-store.ts#L8)

`e900ce01` writes usage after a terminal assistant message is saved. Startup recovery is followed by an idempotent backfill from linked finished runs and saved replies, with short yields between log reads. Counts that may include earlier replies remain unavailable, as do costs the engine never reported. Reads use the app tables after migration. This batch deletes no event-log rows. Tests cover re-running the backfill, live recording after log rollover, and late recovery without double-charging the session. [Save integration](../../features/chat/src/adapters/chat-database.ts#L147) · [Backfill and reads](../../features/chat/src/adapters/chat-usage-store.ts#L89)

Other readers have different lifetimes. Desktop and phone recovery need all events for still-unsettled runs, regardless of age. The live stream needs replay while a turn is active or reconnecting. Skill review can replay a user-selected completed reply from old history and has no fixed recency cutoff. The timing harness reads its own run's raw usage. Usage reports now need only the app ledger, but future event expiry still has to account for those replay consumers. [Desktop recovery](../../features/chat/src/adapters/chat-runs.ts#L54) · [Phone recovery](../../features/chat/src/adapters/phone-chat.ts#L236) · [Skill review](../../features/extensions/src/adapters/plugins/skill-learning.ts#L113) · [Timing harness](../../apps/desktop/scripts/measure-chat-turns.ts#L129)

## 10. Redaction

All passes remain. The synthetic comparison found that the generic prompt pass changed output after the chat-specific scanner. The replay-specific user scan also changed an old user message after generic object masking. The reply projection supplies finished text independently of database writes. The database checks full objects and events at storage and disclosure boundaries. The user-history pass and model transcript preparation apply the chat-specific policy to older text. These paths have distinct coverage. [Reply projection](../../features/chat/src/adapters/chat-run-projection.ts#L230) · [History and storage](../../features/chat/src/adapters/chat-database.ts#L58) · [Prompt ingress](../../features/chat/src/adapters/chat-session.ts#L58) · [History replay](../../features/chat/src/adapters/chat-session.ts#L204) · [Model transcript](../../features/chat/src/adapters/turn-transcript.ts#L4)

Median milliseconds per call over five warmed batches on Node 24. The synthetic fixture used 16 remembered values, a credential-shaped label and a small thinking event. The history preparation row measures its masking call alone. Timings exclude storage, upgrade transforms and rendering.

| Pass | 1 KiB | 32 KiB |
| --- | ---: | ---: |
| Final reply text | 0.338 | 1.310 |
| Save message object | 0.435 | 1.332 |
| Prepare saved history object | 0.383 | 1.409 |
| Chat prompt scanner | 0.196 | 2.426 |
| Generic prompt pass after scanner | 0.076 | 1.425 |
| Chat history user pass | 0.208 | 2.822 |

## Verification

- `git fetch origin main` and branch creation succeeded. Each fix was committed and pushed individually. The PR was opened as a draft after the first push.
- `CI=true NODE_USE_ENV_PROXY=1 corepack pnpm install --frozen-lockfile --ignore-scripts` succeeded with pinned pnpm. An initial install with the environment's default pnpm reported ignored build scripts. Workspace JavaScript and declarations were emitted with `tsrs --noCheck` before verification.
- `corepack pnpm run check:quick` passed before each push, including Oxlint, tsrs and changed-file guards. Early attempts found missing workspace builds, guard findings and type errors. Those checks passed after their fixes.
- `node --import tsx --test` passed on the touched desktop paths. Part 1 ran `agent-approval.test.ts` (21 tests). Part 2 ran it with `native-approval-routing.test.ts` and `external-mcp-confirmation.test.ts` (36). Part 4 ran it with `native-approval-routing.test.ts` and `messaging-send-card.test.ts` (32). `memory.test.ts` passed 5 tests, and `skill-status-storage.test.ts` passed 2.
- `node --conditions=@difm/source --import tsx --test` passed on `chat-owner-plan.test.ts` (6 tests) and `chat-usage.test.ts` (5).
- `node --test features/views-design/src/testing/sheet-grid.test.ts` passed all 5 tests. Running first through tsx loaded duplicate Univer modules. The repository specifies the native loader for this file.
- The full guard first required the trusted base and emitted web-host files. Emitting the web host with `tsrs -p apps/desktop/tsconfig.web.json --noCheck` resolved the generated import. The storage ratchet then identified unledgered schema changes. `38098944` put both schema upgrades in pinned Jini migration ledgers and preserved the phone preview wording. The migrated desktop fixture group passed 42 tests and the chat usage file passed 5.
- `DIFM_GUARD_BASE=dde6f806 node development/scripts/check-guards.mjs` passed with 34 findings covered by the existing allowances. Unledgered schema entries fell from 101 to 100 and raw transaction statements remained at zero. Full tsc and the full test suites are CI checks.

## Real-run verification still needed

- Upgrade a populated profile and observe audit sweeps over cold starts. Verify real install size, startup time and untouched legacy rows.
- Close and quit a real Electron window while each approval surface is active. Confirm delivery, full details, expiry and owner-only authorization on a paired phone with a real messaging provider.
- Compare packaged Electron stalls on a large workbook and verify recalculate, save, reopen and undo with real imported files.
- Compare usage with real engine totals across a resumed session and a restart. Verify migration duration on a large history and check replay-dependent features before any future log expiry.
- Profile redaction in a real streaming turn and a long chat load. The timings above measure only synthetic masking calls.
