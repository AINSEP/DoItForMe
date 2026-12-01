# Hermes to Jini module gaps

This compares the local Hermes `64a0dbb` and Jini `2c2961d` sources. The gap calls use Jini package docs and source entries, including subpath exports. Published tarball parity, live engine behavior, and FTS5 support in consumer builds are **UNVERIFIED**. App reuse is proposed. DIFM means DoItForMe. OM means Open Marketing. [Architecture](hermes-architecture.md) · [Code walkthrough](hermes-code-walkthrough.md) · [What people love](hermes-what-people-love.md)

## 1. Summary

1. `@jini-ai/tasks` — Persist dependent tasks, fenced attempts, and evidence across process restarts.
2. `@jini-ai/daemon/action-receipts` — Carry exact human approvals through restart and record the outcome of an external write.
3. `@jini-ai/daemon` routines — Run typed jobs without model calls and extend the existing schedule policy.
4. `@jini-ai/integrations/notifications` — Deliver completed results independently and recover interrupted sends safely.
5. `@jini-ai/tasks/checks` — Evaluate completion evidence and persist bounded follow-through.
6. `@jini-ai/agentic/skills/review` — Turn a verified outcome into a reviewable, versioned skill edit.
7. `@jini-ai/memory/curated` — Review proposed facts and supply a short, scoped digest of accepted memory.
8. `@jini-ai/chat/store/sqlite` — Implement ranked message recall with snippets and exact message links.
9. `@jini-ai/daemon/routine-blueprints` — Validate plugin-provided automation templates and preview the resulting setup.
10. `@jini-ai/agentic/skills/curation` — Track learned skill usage and support reversible retirement.

## 2. Gap table

Hermes paths start at its checkout root. Jini paths start at `Jini/packages/`. **HAS IT** covers the named capability. **PARTIAL** identifies the missing seam. **MISSING** means no equivalent reusable implementation surfaced in the inspected source. S is a small extension, M is a module with integration work, and L is a new durable subsystem. P0 is first delivery, P1 follows, and P2 is conditional. A dash means no extraction is proposed.

| Hermes capability and location | Jini status and evidence | Proposed module | Reuse | Size | Priority |
|---|---|---|---|---|---|
| Task dependencies, claims, worker attempts, evidence (`hermes_cli/kanban_db.py`, `hermes_cli/kanban_db_dispatch.py`) | **MISSING** — `daemon/src/store/` records engine runs. `ui/src/features/resource-dashboard` groups cards. `integrations/src/media-providers` has media-specific tasks. None supplies a shared dependency graph or task-attempt lifecycle. | New `@jini-ai/tasks` [§1](#1-durable-tasks) | Tovu / DIFM / OM | L | P0 |
| Exact write approval and effect outcome (`tools/approval.py`, `tools/write_approval.py`, `gateway/approval_actor.py`) | **PARTIAL** — `core/src/gated-mutations/gateway.ts` already binds and redeems plans. `db/src/gated-mutations/repo.sql.ts` persists tokens. Missing restart-safe pending proposals tied to external-effect receipts and reconciliation. | `daemon/src/action-receipts` [§2](#2-durable-approvals-and-effect-receipts) | Tovu / DIFM / OM | M | P0 |
| Routine CRUD, timers, slot claims, run-now and history (`cron/jobs.py`, `cron/scheduler_tick.py`, `tools/cronjob_tools.py`) | **HAS IT** — `daemon/src/routines/{durable-scheduler,routine-store.sqlite}.ts`, `daemon/src/http/routines.ts`. Includes leases, catch-up and interrupted run handling. | Reuse daemon routines | Tovu / DIFM / OM | — | — |
| One-shot, interval and cron schedules. Model-free jobs and gated model wakeups (`cron/jobs.py`, `cron/occurrences.py`, `cron/scheduler.py`) | **PARTIAL** — `daemon/src/routines/types.ts` has hourly, daily, weekdays and weekly schedules. The injectable handler still returns project, conversation and agent run IDs. Missing richer schedule variants, explicit missed-slot policy and typed no-chat outcomes. | `daemon/src/routines` [§3](#3-typed-routines) | Tovu / DIFM / OM | M | P0 |
| Independent delivery settlement and unknown sends (`cron/delivery_queue.py`, `cron/delivery_outcome.py`) | **PARTIAL** — `infra/src/events/outbox/worker.ts` already fences dispatch and makes ambiguous sends `uncertain`. Its reference adapter is in-memory. `integrations/src/webhooks/` has webhook delivery. Missing a portable fenced SQL store and per-target result receipts with reconciliation. | `db/src/events` and `integrations/src/notifications` [§4](#4-result-delivery) | Tovu / DIFM / OM | M | P1 |
| Persistent goals, checks and continuation budgets (`hermes_cli/goals.py`, `gateway/run_goals.py`) | **MISSING** — `daemon/src/continuation` and `chat/src/server/durable-runs` recover runs. They provide no task-level completion contract, evidence checks or budget ledger. | `tasks/src/checks` [§5](#5-completion-checks) | Tovu / DIFM / OM | M | P1 |
| Post-success skill learning and reviewed edits (`agent/background_review.py`, `tools/skill_manager_tool.py`) | **PARTIAL** — `agentic/src/skills/install` and `agent-plugins/src/lifecycle` install and activate skills. Missing durable, outcome-linked proposals and approved local revisions over installed skills. | `agentic/src/skills/review` [§6](#6-reviewed-skill-learning) | Tovu / DIFM / OM | M | P1 |
| Skill discovery, lazy reads and live refresh (`tools/skills_tool.py`, `agent/skills_index_delta.py`, `tools/skills_hub_install.py`) | **HAS IT** — `agentic/src/skills/{install,tools,site}`, `agent-plugins/src/lifecycle/{search,skill-file-reader}.ts`, `ui/src/features/skills`. Cache behavior in live native threads is **UNVERIFIED**. | Reuse the skill lifecycle | Tovu / DIFM / OM | — | — |
| Skill bundles and slash commands (`agent/skill_bundles.py`, `hermes_cli/commands.py`) | **PARTIAL** — `agent-plugins/src/lifecycle/resolve-agent-plugin-refs.ts` supports selection and resolution. Hermes' slash bundle invocation is shell UX. | App command over existing selection | DIFM | — | — |
| Skill usage, archive, restore and curation (`tools/skill_usage.py`, `agent/curator.py`, `agent/curator_backup.py`) | **PARTIAL** — `agent-plugins/src/lifecycle/index.ts` handles package updates and retirement. Missing usage and reversible archival for locally learned skills with dependency checks. | `agentic/src/skills/curation` [§10](#10-skill-curation) | Tovu / DIFM / OM | S | P2 |
| Editable facts, review, safe writes and bounded prompt memory (`tools/memory_tool{,_store}.py`, `agent/system_prompt.py`) | **PARTIAL** — `memory/src/{note-store,extract-facts}.ts` provides editable Markdown, active-note selection and fact extraction. `diagnostics/src/redaction/secret-scan.ts` detects secret shapes. Missing the proposal lifecycle, write policy, SQL adapter and bounded digest. | `memory/src/curated` [§7](#7-curated-memory) | Tovu / DIFM / OM | L | P1 |
| Search and recall with message anchors (`persistence/sqlite/conversation/_store/search.py`, `tools/session_search_tool.py`) | **PARTIAL** — `chat/src/store/sql/store-queries.ts` finds conversations by literal text and reads messages. `chat/src/store/ports.ts` defines optional message search. Missing a ranked message-hit implementation and a rebuildable transcript index. `registry/src/tool-catalog/sqlite.ts` has FTS5 for tools. | `chat/src/store/sqlite` [§8](#8-ranked-chat-recall) | Tovu / DIFM / OM | M | P1 |
| Automation blueprints (`cron/blueprint_catalog.py`, `cron/skill_blueprints.py`) | **MISSING** — `daemon/src/http/routines.ts` explicitly omits templates. Routine CRUD is available. | `daemon/src/routines/blueprints` [§9](#9-routine-blueprints) | Tovu / DIFM / OM | S | P2 |
| Named chats, transcript persistence, engine session links and event replay (`hermes_state.py`, `tui_gateway/`) | **HAS IT** — `chat/src/store/sqlite`, `daemon/src/store/{agent-sessions,event-log}`, `chat/src/core/assistant-client/durable-run-subscription.ts`. | Reuse chat and daemon stores | Tovu / DIFM / OM | — | — |
| Conversation rewind and file checkpoints (`persistence/sqlite/conversation/_store/rewind.py`, `agent/checkpoints/manager.py`) | **PARTIAL** — `vibecoding/src/core/session.ts` supports artifact snapshots and undo. Chat checkpoints preserve run data. Native-thread rewind parity is **UNVERIFIED**. | Use artifact undo. Defer cross-engine rewind. | Tovu / DIFM | — | — |
| Tool registry, tool families, clarification and interactive replies (`tools/registry.py`, `toolsets.py`, `tools/clarify_tool.py`) | **HAS IT** — `core/src/tool-registry.ts`, `daemon/src/http/`, `daemon/src/surface-exchanges.ts`, `chat/src/core/question-form/`. | Reuse the existing surfaces | Tovu / DIFM / OM | — | — |
| Child agent spawning (`tools/delegate_tool.py`) | **PARTIAL** — `daemon/src/delegated-tool-bridge.ts` and `daemon/src/delegated-result-correlation.ts` bridge delegated tool calls. Native child-session control varies by engine and parity is **UNVERIFIED**. | Use explicit task handoffs or native engine delegation | Tovu / DIFM / OM | — | — |
| MCP discovery, federation, OAuth and serving (`tools/mcp_tool_discovery.py`, `tools/mcp_tool_registration.py`, `tools/mcp_oauth_provider.py`) | **HAS IT** — `mcp/src/{client,federation,server}`, `agent-plugins/src/connect`, `oauth/src/index.ts`. Host-specific tool exposure and native adapter parity are **UNVERIFIED**. | Reuse Jini MCP | Tovu / DIFM / OM | — | — |
| Plugin discovery, pinning, activation, hooks and owned data (`hermes_cli/plugin_catalog.py`, `hermes_cli/plugins.py`, `gateway/hooks.py`) | **HAS IT** — `plugin-catalog/catalog.json`, `agent-plugins/src/lifecycle`, `plugins/src/{host,glue}`, `db/src/data-modules`. | Reuse both plugin contracts and DB ownership | Tovu / DIFM / OM | — | — |
| Plugin pages, settings tabs and widgets (`apps/desktop/src/contrib/plugin.ts`) | **PARTIAL** — `admin/src/core/module` assembles admin surfaces. `agent-plugins/src/admin-surfaces` has a sandboxed surface API. `plugins/src/host/contributions.ts` captures routes and widgets. The regular plugin manifest has unwired admin surface claims. A shared native page projection is **UNVERIFIED**. | `plugins/src/host/page-contributions` [§11](#11-trusted-plugin-page-projection), conditional | DIFM / Tovu / OM | S | P2 |
| Long-lived host, sidecar discovery and restart supervision (`gateway/run.py`, `gateway/restart_loop_guard.py`, `hermes_cli/gateway_runtime_attach.py`) | **HAS IT** — `server/src/index.ts`, `daemon/src/index.ts`, `sidecar/src/index.ts`, `desktop-host/src/index.ts`. Remote viewer admission is a separate capability. | Compose existing host primitives | Tovu / DIFM / OM | — | — |
| Remote attach, mobile chat, pairing and persisted heartbeat (`hermes_cli/gateway_runtime_tickets.py`, `gateway/{pairing,run_heartbeat_restore}.py`, `plugins/platforms/`) | **PARTIAL** — Existing host, auth and routine primitives cover local ownership and scheduled work. A reusable remote messaging gateway with these semantics is **UNVERIFIED**. | Use result delivery. Defer remote control. | DIFM / OM | — | — |
| Provider selection, fallback, credential pools and prompt cache policy (`hermes_cli/runtime_provider.py`, `agent/{credential_pool,prompt_caching,context_compressor}.py`) | **PARTIAL** — Runtime inventory, model registry and provider contracts exist in `agent-runtime/src/`. Credential custody exists in `platform/src/secrets/credential-sets`. Hermes' cross-provider retry and prompt policies are engine-specific. | Keep routing, compaction and failover in the owning adapter | Tovu / DIFM / OM | — | — |
| Per-turn usage and reported cost (`agent/usage_pricing.py`) | **HAS IT** — `chat/src/core/turn-usage.ts` aggregates usage and reported charges. Vendor price estimates belong in adapters. | Reuse chat usage accounting | Tovu / DIFM / OM | — | — |
| Native Codex app-server transport (`agent/transports/codex_app_server.py`) | **PARTIAL** — `agent-runtime/src/defs/codex/index.ts` implements `exec --json` and `exec resume`. A shipped app-server bridge for the DIFM plan is **UNVERIFIED**. | Separate Codex adapter request | DIFM | — | — |
| Layered profile config and workspace prompt files (`hermes_cli/profiles.py`, `agent/{prompt_builder,subdirectory_hints}.py`) | **PARTIAL** — `desktop-host/src/config.ts`, `core/src/settings`, `daemon/src/continuation/run-scoped-context-store.ts` and the engine launch seams provide the pieces. Engine precedence and native instruction loading parity are **UNVERIFIED**. | Product scope and adapter wiring | Tovu / DIFM / OM | — | — |
| Terminal, sandbox, browser, media and credential safety (`tools/{terminal_tool,browser_session,vision_tools}.py`, `agent/{vault_store,redact}.py`) | **HAS IT** — `daemon/src/`, `platform/src/shell.ts`, `sandbox/src/core`, `diagnostics/src/web-evidence`, `integrations/src/media-providers`, `db/src/secrets-vault`, and `core/src/redact.ts` cover the primitive boundaries. | Reuse ports and existing adapters | Tovu / DIFM / OM | — | — |
| Backup and import (`hermes_cli/{backup,migrate}.py`) | **PARTIAL** — `db/src/{transfer,recovery}` has SQLite snapshots, DB transfer and recovery. A complete portable assistant/profile archive is **UNVERIFIED**. | Use DB backup. Keep import formats in adapters. | Tovu / DIFM / OM | — | — |
| Trajectory and fault probes (`batch_runner.py`, `evals/`) | **PARTIAL** — `diagnostics/src`, `chat/src/testing` and `integration-tests/src` supply diagnostics and fixtures. Cross-engine task and effect recovery coverage is **UNVERIFIED**. | Add conformance fixtures with the owning modules | Tovu / DIFM / OM | — | — |

## 3. Module specs

Ship additive `0.x` entries. Inject dependencies. Use one required argument object per function. Keep functions at most 50 lines and complexity at most 10. Use host-owned migrations and injected DB kernels. DIFM puts task, policy and memory records in `app.db`, and transcript projections in `chats.db`. Plugins own their business records. Keep references across databases opaque. Table names below are proposed unless marked existing. Keep vendor SDKs and engine protocol code in plugins or adapters. Keep the Hermes MIT notice with any copied code.

### 1. Durable tasks

**Purpose.** Give hosts a task ID that survives retries, chat deletion and engine loss. Use it for site review and publish, job drafts, and campaign production.

```ts
declare function createTaskGraph(args: { repo: TaskRepo; clock: Clock; ids: Ids; authorize: TaskPolicy }): TaskGraph
declare function createTask(args: { scope: Scope; spec: TaskSpec; requestKey: string }): Promise<Task>
declare function listReadyTasks(args: { scope: Scope; limit: number }): Promise<readonly Task[]>
declare function addDependency(args: { scope: Scope; taskId: string; prerequisiteId: string }): Promise<void>
declare function claimTask(args: { scope: Scope; taskId: string; workerId: string; leaseMs: number }): Promise<Claim | null>
declare function renewClaim(args: { scope: Scope; claim: Claim }): Promise<boolean>
declare function finishAttempt(args: { scope: Scope; claim: Claim; outcome: AttemptOutcome }): Promise<Task>
```

**Ports and storage.** Inject authorization, clock, IDs, transaction-capable store, and artifact reference verification. Start with an in-memory contract fixture and a SQLite adapter. Store `tasks`, `task_dependencies`, `task_attempts`, and `task_artifacts`. Persist an optional engine run or chat reference on each attempt. Use one active attempt per task and a unique scoped request key.

**Port and redesign.** Port Hermes' transaction-time dependency check and claim fencing. Commit the attempt and lease together. Require the current claim to renew or finish. Keep worker launch in the host. Define success as the default dependency gate. A canceled or failed parent keeps children blocked. Reclaim safe interrupted work as a new attempt. Unknown external results wait for reconciliation.

**Tests and risks.** Race two SQLite connections. Reject cycles, foreign dependencies, expired leases and late completions. Test interrupted work and a dangling artifact reference. A fencing token protects task rows. External effects also need module 2 or equivalent domain protection.

### 2. Durable approvals and effect receipts

**Purpose.** Let an authenticated person approve a particular publish, submit or send. Recover the decision and its outcome after the UI or worker closes.

```ts
declare function stageAction(args: { scope: Scope; actor: Actor; plan: ActionPlan }): Promise<ActionProposal>
declare function decideAction(args: { scope: Scope; proposalId: string; human: Human; decision: Decision }): Promise<ActionProposal>
declare function executeApproved(args: { scope: Scope; proposalId: string; actor: Actor; signal: AbortSignal }): Promise<EffectReceipt>
declare function reconcileEffect(args: { scope: Scope; receiptId: string; actor: Actor }): Promise<EffectReceipt>
```

**Ports and storage.** Inject the existing gated-mutation and token ports, human identity, current permission and revision checks, canonical digest, redactor and effect adapters. Store `action_proposals` and `action_receipts` in `app.db`. Reuse the host's gated mutation token table. Keep tokens host-side. Store actor, canonical action hash, target revision, expiry, effect key and redacted outcome.

**Port and redesign.** Port Hermes' staged review and last-mile gate. Bind the Jini plan hash to operation, adapter, destination, exact payload and revision. Reauthorize on dispatch. Use Jini's atomic one-use redemption. Couple redemption and reservation of a `started` receipt in the same host transaction, or expose a narrow transactional store extension. Close the revision race with a conditional domain write where supported. After an ambiguous response, resolve by stable effect key or mark `unknown` for review. Use `createApprovalHandler` and surface exchanges to display the decision.

**Tests and risks.** Cover impersonation, expiry, changed hash, stale revision, double-click and concurrent redemption. Kill the worker before and after the external write. Assert redaction and that recovery never blindly repeats an ambiguous effect. Jini can enforce the local claim. End-to-end deduplication depends on the destination.

### 3. Typed routines

**Purpose.** Poll a listing source, check a published site or load campaign metrics without opening a chat. A typed result can request an explicitly configured follow-up.

```ts
declare function registerRoutineJob<I>(args: { key: string; input: Validator<I>; run: RoutineJob<I> }): Registration
declare function createTypedRoutine(args: { scope: Scope; schedule: ScheduleSpec; job: JobRef }): Promise<Routine>
type RoutineJob<I> = (args: { input: I; slot: Slot; signal: AbortSignal }) => Promise<JobOutcome>
```

**Ports and storage.** Inject registered handlers, authorization, timers, clock, the existing store and result persistence. Reuse `jini_routines`, `jini_routine_runs`, and `jini_routine_leases`. Add versioned job descriptors and relax the v1 run ID constraints for typed jobs through a forward migration. Keep the existing routine API and preserve old prompt rows. Make typed results a distinct run variant so old callers keep their required run IDs.

**Port and redesign.** Port the model-free path and explicit no-change result. Use `changed`, `unchanged`, or `failed` outcomes. Reuse the existing atomic slot claim and run-now admission. Add one-shot, interval and cron policies in that order. Give each schedule a defined timezone and bounded missed-slot behavior. Report skipped slots or their count. Bind scheduled and manual calls to stable execution IDs. Use a registered handler with validated input for each job. Treat a follow-up as a new admission with its own permissions and limits.

**Tests and risks.** Use a fake clock for restart, wake, edits, DST and one-shot completion. Race run-now and the timer. Verify no-change runs store an outcome without invoking a model. Test migrated rows and missing handler versions. An interrupted run can have made changes before its receipt. Require handler deduplication for retries that can write.

### 4. Result delivery

**Purpose.** Show whether work finished and whether each intended recipient received the result.

```ts
declare function enqueueResult(args: { scope: Scope; result: ResultRef; targets: readonly TargetRef[] }): Promise<readonly DeliveryId[]>
declare function drainDeliveries(args: { scope: Scope; signal: AbortSignal }): Promise<DrainSummary>
declare function listDeliveries(args: { scope: Scope; result: ResultRef; limit: number }): Promise<readonly DeliveryReceipt[]>
declare function reconcileDelivery(args: { scope: Scope; deliveryId: DeliveryId; actor: Actor }): Promise<DeliveryReceipt>
```

**Ports and storage.** Inject `FencedOutboxPort`, `FencedEnqueuePort`, clock, redactor, target policy, and transport send and lookup ports. Add a reusable SQL adapter in `db/src/events` over a host-owned `fenced_outbox` table. Use a unique scoped result, channel and target key. Store target, result reference, lease, attempts and redacted receipt in the same delivery record. Join the result transaction when they share a DB. Otherwise repair missing intents from the durable result with the same key. Existing host bindings for the fenced port are **UNVERIFIED**.

**Port and redesign.** Port Hermes' separate run and delivery status. Use `processFencedOutbox` for claims, backoff and ambiguous sends. Show its `uncertain` state as unknown delivery. Use transport lookup to reconcile it. Automatic retry follows the existing `confirmed-no-effect` contract. Preserve work status and keep each target's receipt independent.

**Tests and risks.** Run Jini's fenced outbox conformance suite against the SQL adapter. Crash between result and enqueue, and between send and settlement. Test two targets, duplicate wakeups, lease loss, revoked destinations, ambiguous timeouts and bounded retries. A transport's idempotency promise can expire before Jini's retry horizon.

### 5. Completion checks

**Purpose.** Let a task prove completion from artifacts, domain state or receipts. Wake another attempt only when the check and the remaining budget permit it.

```ts
declare function setGoal(args: { scope: Scope; taskId: string; spec: GoalSpec; expectedRevision: number }): Promise<Goal>
declare function evaluateGoal(args: { scope: Scope; claim: Claim; evidence: readonly EvidenceRef[] }): Promise<GoalDecision>
declare function resumeGoal(args: { scope: Scope; taskId: string; actor: Actor; expectedRevision: number }): Promise<Goal>
```

**Ports and storage.** Inject clock, typed check registry, evidence readers, approval and receipt reads, task store and routine wakeups. Add `task_goals` and `task_attempt_checks`. Persist goal revisions, deadlines, attempt caps, budget consumption, check evidence and stop reason. Reserve a continuation in the same transaction that spends its budget.

**Port and redesign.** Port Hermes' persisted contract, check ordering and stop reasons. Use host-registered checks such as an approved draft revision or a passing site check. Model judgment can propose follow-up later. Approvals, uncertain writes and unavailable checks produce a blocked state. Resume from saved evidence as a fresh attempt.

**Tests and risks.** Cover restart, duplicate wakeups, exhausted budgets, stale evidence, pending approval and check timeouts. Validate evidence against the goal revision. A late check cannot finish a reclaimed attempt.

### 6. Reviewed skill learning

**Purpose.** Turn a verified workflow, or a user correction, into a skill proposal with a visible diff.

```ts
declare function proposeSkillRevision(args: { scope: Scope; skillId: string; source: VerifiedOutcomeRef; baseRevision: string }): Promise<SkillProposal>
declare function decideSkillRevision(args: { scope: Scope; proposalId: string; human: Human; decision: Decision }): Promise<SkillProposal>
declare function resolveSkillRevision(args: { scope: Scope; skillId: string }): Promise<SkillRevision>
```

**Ports and storage.** Inject task evidence, the installed skill reader, bounded draft generation, content scanning, permission and revision store. Reuse artifact storage for large diffs. Add `skill_proposals` and `skill_revisions`. Record source, base digest, author, approval and current revision. Deduplicate review for the same outcome and base revision.

**Port and redesign.** Port Hermes' limited evidence review, staged diff and validation at apply time. Give the draft generator a data-only proposal contract. Approve via a compare-and-swap on the current digest. Store a local overlay over the immutable installed revision. Reference shared facts by ID so later corrections have one owner. Resolve the overlay during supported run admission. A changed upstream revision requires review before rebasing.

**Tests and risks.** Test read-only proposal generation, stale base, concurrent edits, disallowed content, disabled plugins and restore. Test that only approved revisions reach the next run. Untrusted task output can seed unsafe instructions. Scan the candidate and require human acceptance.

### 7. Curated memory

**Purpose.** Keep shared facts and preferences inspectable across engines. Give each run only the accepted facts it needs.

```ts
declare function stageFacts(args: { scope: Scope; source: SourceRef; candidates: readonly FactDraft[] }): Promise<readonly MemoryProposal[]>
declare function decideFact(args: { scope: Scope; proposalId: string; human: Human; decision: Decision }): Promise<MemoryItem | null>
declare function buildDigest(args: { scope: Scope; query: string; maxChars: number; maxItems: number }): Promise<MemoryDigest>
```

**Ports and storage.** Inject `extractFacts` behind a provider port, redaction and write-policy ports, authorization, clock, ranking and storage. Add `memory_items`, `memory_proposals`, and a derived `memory_items_fts` in the SQLite adapter. Store provenance, revision, pin and active state. Offer a deliberate import path from Markdown where a host already uses it. Keep one authoritative store per scope.

**Port and redesign.** Port Hermes' write scan and bounded prompt projection. Reuse Jini secret scanning and report blocked categories without sensitive text. Check all writes, including imports and manual edits. Put accepted pinned items first, then rank relevant and recent items. Enforce bounds when building the digest. Emit source and revision references. Refresh at the next supported run boundary. Leave live native thread refresh **UNVERIFIED** until adapter tests cover it.

**Tests and risks.** Exercise stale approvals, policy rejection, deletions, mixed scopes, pinned overflow and deterministic ordering. Test edits and rebuild of the derived index. Scanners can miss harmful content. Treat recalled facts as data and keep normal tool permissions in force.

### 8. Ranked chat recall

**Purpose.** Find the specific message and open it from a bounded excerpt.

```ts
declare function createSqliteChatSearch(args: { kernel: ChatKernel; scope: ChatOwnerScope; redact: TextRedactor }): ChatSearchCapability
declare function rebuildChatSearch(args: { kernel: ChatKernel; batchSize: number; signal: AbortSignal }): Promise<RebuildReport>
```

**Ports and storage.** Inject the borrowed chat kernel, owner scope, redactor and rebuild controls. Add derived `ai_chat_messages_fts` and index progress metadata in `chats.db`. Preserve `ai_chats` and `ai_chat_messages` as canonical. Implement the existing `ChatSearchCapability`. Use the existing direct message lookup for anchors.

**Port and redesign.** Port literal term handling, ranked snippets and exact IDs. Reuse the safe query pattern from Jini's tool catalog. Start with user and assistant display text. Exclude raw tool events, private attachments and secret fields. Sanitize before indexing and before insertions of highlight markup. Join to the live authorized chat on each query. Cover edits and deletes. Retain existing literal conversation search when FTS5 is unavailable or rebuilding.

**Tests and risks.** Test cross-owner queries and cursors, punctuation, Unicode, empty terms, redaction, updates, expiry, deletion and index rebuild from an existing DB. Check ranking in the packed consumer's SQLite driver. Search coverage for specific languages and native FTS5 availability are **UNVERIFIED**.

### 9. Routine blueprints

**Purpose.** Let a plugin offer a typed starter for site checks, listing polls or campaign reports.

```ts
declare function previewBlueprint(args: { scope: Scope; ref: BlueprintRef; values: JsonObject }): Promise<RoutinePreview>
declare function instantiateBlueprint(args: { scope: Scope; actor: Actor; preview: PreviewRef }): Promise<Routine>
```

**Ports and storage.** Inject the plugin contribution reader, schema validator, current grants, handler registry and routine writer. Store the blueprint ID, version and resolved configuration on the routine. Keep the catalog in the existing plugin distribution.

**Port and redesign.** Port typed slots, defaults and preview from Hermes. Resolve to registered job and target IDs. Require a valid current plugin revision and explicit enablement. A product supplies its own templates and labels.

**Tests and risks.** Test invalid slots, stale previews, disabled plugins, repeated confirmation and grants removed between preview and apply. Never copy credentials into a blueprint or silently widen access after an update.

### 10. Skill curation

**Purpose.** Show which learned skills are in use and retire stale ones with a way to restore them.

```ts
declare function recordSkillUse(args: { scope: Scope; skill: SkillRevisionRef; runId: string }): Promise<void>
declare function listArchiveCandidates(args: { scope: Scope; olderThan: Timestamp }): Promise<readonly SkillCandidate[]>
declare function setSkillArchived(args: { scope: Scope; human: Human; skill: SkillRevisionRef; archived: boolean }): Promise<SkillRevision>
```

**Ports and storage.** Inject skill revisions, clock, usage deduplication, routine and dependency lookups, and authorization. Keep `skill_usage` plus archive audit events. Keep the old revision as the restore target.

**Port and redesign.** Port age and usage rules, reports and reversibility. Start with manual archive and restore of local overlays. Check references again at apply time. Changes to bundled skills stay with the plugin lifecycle. Defer model consolidation and automatic dependent rewrites.

**Tests and risks.** Deduplicate repeated use events. Block archive when a live routine references the skill. Test restore, stale revisions and a reference added during archive. Sparse telemetry can make a useful skill appear idle.

### 11. Trusted plugin page projection

**Purpose.** Use stable page IDs to mount and remove enabled plugin pages in more than one shell. Build this if DIFM and a second host need the same bridge after evaluating the existing admin surface contract.

```ts
declare function projectPluginPages(args: { scope: Scope; active: readonly PluginRevision[] }): Promise<readonly PageContribution[]>
```

**Ports and storage.** Inject the existing contribution reader, scoped grants, renderer registry and route admission. Use existing install and grant state. Shell preferences, such as nav order, stay host-owned.

**Port and redesign.** Port stable route and slot identity from Hermes. Project trusted descriptors onto registered components. Reuse admin modules and the existing sandboxed surface API where applicable. Verify the regular-plugin and agent-plugin boundaries before adding fields to either manifest.

**Tests and risks.** Check collision refusal, direct route authorization, disable and unmount, and unchanged plugin data after disable. Reject capabilities a renderer cannot enforce. Actual native mount parity is **UNVERIFIED**.

## 4. Do NOT extract

- Skip `run_agent.py`, Hermes' loop and its prompt cache, compaction and credential rotation internals. DIFM uses Claude Code, Codex and opencode. A Codex app-server bridge belongs in its adapter.
- Skip Python plugin ABCs, the loader and `pm/`. Jini already has portable agent plugins, trusted app plugins, provider artifacts and catalog provenance.
- Skip Telegram, Discord, Slack, WhatsApp, Honcho, Obsidian and other vendor implementations. Keep any later integrations in vendor plugins or adapters.
- Skip the cron subprocess runner and ad hoc script protocols. Registered jobs provide a stable input schema and recoverable outcomes. Use existing sandbox ports for any product that explicitly needs scripts.
- Skip the gateway protocol, remote SSH/pairing UX, PTY dashboard and Ink shell. Use Jini host and transport primitives when a product needs a surface. An attached viewer's trust and ownership are product choices.
- Skip Hermes profile homes, YAML precedence and OpenClaw migrations. Each product owns scope and settings. DB snapshots and product import adapters already have separate homes.
- Skip automatic filesystem rollback and cross-engine conversation rewind for now. Use artifact undo and preserve the run record. External effects require their own reconciliation.
- Skip Hermes' corpus, packaged skills, training trajectories, pricing tables and live eval runners. Borrow test cases for duplicate claims, replay, approval drift and recovery. Keep workflow content in product plugins.

## 5. Order of work

1. **Durable tasks.** Ship the graph, SQLite adapter and evidence references. Prove a dependency and a reclaimed attempt through the public API.
2. **Approvals and receipts.** Extend the existing approval and token owners. Prove restart and ambiguous effect handling with a fixture adapter.
3. **Typed routines.** Add registered jobs to the existing scheduler. Prove one deterministic routine with no chat. Add schedule shapes without changing old rows.
4. **Result delivery.** Add the SQL binding for Jini's fenced outbox, then consume the durable outcome from tasks or routines. Prove that retrying delivery never repeats the work.
5. **Completion checks.** Compose tasks, receipts and wakeups. Prove that blocked or exhausted goals stop across restart.
6. **Reviewed skill learning.** Consume verified task evidence. Ship proposals, revision checks and the approved overlay reader.
7. **Curated memory.** Ship the proposal and digest ports, then the SQLite adapter. Wire accepted facts into supported engine launches.
8. **Ranked chat recall.** Implement the existing search port and its migration. This can move earlier because it depends only on the chat store.
9. **Routine blueprints.** Add a plugin template over typed routines once two hosts have a concrete template.
10. **Skill curation.** Add usage and manual archive over reviewed revisions and routine reference checks.
11. **Trusted plugin page projection.** Confirm a second shell and land the narrow bridge only if the existing admin surface seam falls short. This can proceed independently.
