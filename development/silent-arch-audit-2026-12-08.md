# Silent schema and architecture audit

Audited DoItForMe `1e222d1f`, whose parent is the requested comparison base `42633c47`, with published Jini 0.7.8. No application, dependency, guard, or baseline changes. The cleanest reproduction is a malformed navigation call that never started but was logged as completed. The most useful next step is to put a compact, command-specific contract and usable example in discovery, then distinguish "not run", "awaiting owner", "dispatched", and "confirmed" all the way to the model and the UI. The existing startup tool cap is intentional. Publishing every command as a startup MCP tool is not necessary.

## Ranked findings

S = local copy, metadata or wiring; M = one subsystem and its tests; L = cross-layer contract and migrations. Historical evidence is labeled when it does not establish current behavior.

| Rank / issue | Evidence | User-visible effect | Owner / size | Suggested fix |
|---|---|---|---|---|
| 1. Generic wrappers hide command contracts | `apps/desktop/src/main/commands/mcp.ts:16–24,39–50,273–304`. Search returns description/risk, not required fields, examples, nested shape or dependencies. Blank search returns 15 by default, at most 40, with no next page; an empty search is not an inventory. `desktop-chat-main.ts:119–139` exposes a catalog of MCP IDs, not inner command descriptors. The real Codex trace `development/evals/stress-2/workflow-dock-sequence/trace.md:50–139` shows generic `get` and `invoke` signatures and descriptions-only results. | The assistant can pick the right command and still guess the wrong shape. The first-call navigation compatibility shim helps six commands only, and not every shape it accepts is advertised. | DIFM M; optional Jini L | Return a bounded input synopsis, example and source-ID hints on each relevant search hit. Preserve strict validation and the bridge cap. Use nested, actionable repair on rejection. |
| 2. Inbox zero-card funnel is not instrumented end to end | Real Mac result `development/evals/2026-12-08-demo-core.json:175–214,3251–3298` shows zero observed cards and no matching applied decision/answer, but does not ship the referenced raw real trace or prove the command was never attempted. Synthetic `development/evals/demo-cloud-run-2026-12-08/traces/inbox-main-app-events.md:25–39,86–103` has a matching decision and a clicked card. Older real `development/evals/stress-2/workflow-approval-detour/trace.md:1148–1182,8216–8222` **did** call the predecessor and saw a declined-or-expired result and an approval check error. Current `features/tasks/src/tools/action-decisions.ts:6–36` requires enabled, still-pending ID and revision before the apply path; `apps/desktop/src/main/commands/service.ts:24–62,137–142` has multiple approval delivery paths. | “No card” conflates discovery/ID resolution, refusal before review, dispatch, render, matcher failure and expiry. The synthetic pass rules out a universal broken card, not a main/dock handoff failure. | DIFM M, Jini only if the bridge drops a correlated emission | Correlate by proposal/conversation/run through attempted → preflight → issued → visible → answered → applied. Test the exact durable ID over active main and dock handoff, including disconnect and expiry. Keep failure and consent checks strict. |
| 3. UI events can report dispatch without observation | `features/chat/src/adapters/chat-ag-ui-turn.ts:56–74,127–136,174–181`: late followers skip page-switch and reload frames. Direct turn replay delivered one navigation frame to an attached sink and zero to a late follower. `apps/desktop/src/main/commands/navigation.ts:70–90,210–221` can return a route with unsupported confirmation after changing run scope. `features/tasks/src/tools/action-review.ts:17–27` sends navigation and returns the record without an observation. Related historical same-hash false negative: `development/demo-fixes-report-2026-12-08.md:16`. | Assistant context can say a record is open while the window stayed put. A same-hash successful no-op can also be mistaken for a failure by route-only checks. | DIFM M | Keep single-window side effects one-shot, but add an explicit route/selection acknowledgment and a recoverable desired-vs-observed result. Return `already-open`, `dispatched`, or `confirmed`; don't replay a stale navigation into a different window. |
| 4. Tool errors lose the repair the model needs | `apps/desktop/src/main/commands/tool-errors.ts:17–33,52–65` supplies worked examples for six commands, otherwise only Zod issues and top-level field names. `mcp.ts:144–158` only recovers a normalized `DIFM_INPUT` for those six. `composition/diagnostics/catalog.ts:27,55–68` and `dispatcher.ts:19–46` normalize refusals. Historical PDF and Stickies replays below include support-only incident text. | Retrying unchanged input or again asking for the same record wastes turns. Support IDs are useful, but not a substitute for distinguishable validation, missing record, capability and internal failures. | DIFM M, Jini M for transport preservation | Return safe field path, expected format, minimal input example, retry class and effect/approval state. Keep incident references for internal failures. |
| 4a. Result and Activity can say completed on input refusal | Live MCP replay returned a completed outer tool response containing `status: invalid, started: false` for `navigation.open` with a non-string page and `memory.search` with a non-string query. `features/admin/src/adapters/command-activity.ts:62–83,128–139,159–164` has no `invalid` entry for the inner status and falls back to completed on positive HTTP. The same replay recorded the rejected navigation as `tool_attempts.outcome=completed`. Contrast `apps/desktop/src/main/commands/tool-errors.ts:28–33`. | A rejected command can appear successful in transport counts and diagnostics, even though no effect was attempted. The model has to look inside the result before claiming success. | DIFM S, Jini M for an opt-in shared result contract | Map defined command outcome tags to telemetry explicitly and carry a typed effect status. Don't reinterpret status fields in successful read data. |
| 4b. Even explicit describe can lose schema information | Live MCP `describe_command(calendar.range)` returned a credential placeholder instead of the optional navigation token's **schema**, not its value. Declaration and usage at `plugins/agent/difm-calendar/src/tools/index.mts:175–180`; generic response redaction at `features/admin/src/adapters/command-activity.ts:91–96,221–231` and `packages/contracts/src/redaction.ts:29–40`. Live `describe_command(deck.get)` returned a saved-result pointer rather than inline fields because the reply includes the large output schema. Jini 0.7.8 `mcp/dist/server/tool-result-pages.js:68–81` gives a paging hint; not an unrecoverable loss. | One descriptor is malformed after retrieval, while another can take additional tool calls just to learn optional IDs. | DIFM M; Jini assist for descriptor paging | Separate trusted schema metadata from untrusted data and examples at the output scrub. Offer a compact input-only description plus independently pageable output schema. Keep output secret masking. |
| 5. Native-only actions remain discoverable in browser turns | `features/notes-office/src/tools/stickies.ts:14–18,35–36` advertises browser guidance in the description and the flag in a separate read, while `features/notes-office/src/core/stickies.ts:95–100` rejects pinning before mutation; no capability predicate for it in `mcp.ts:100–122`. Real headed `development/evals/2026-12-08-demo-core.json:284,298` reports repeated invalid pins, without raw payloads. Synthetic browser `.../traces/stickies-main-app-events.md:54–68` shows an ID-shaped pin attempt and generic incident. The real and historical synthetic failures need not have the same cause. On the current revision, headless MCP replay saw desktopAvailable=false, then a valid existing sticky ID produced DIFM_UNAVAILABLE (“Refresh the available commands”) and pinned remained false. | The assistant may retry something the browser intentionally cannot do. The demo can demand an inherently unavailable browser action. | DIFM S | Make transport availability part of search/describe and return a typed human/desktop step. Keep desktop pin semantics and the browser refusal. |
| 6. Playbook bodies and live page affordances are not guaranteed context | `plugins/agent/difm-playbook/skills/difm-playbook/SKILL.md:8` sends the model through a second lookup for route/workflow references. `features/extensions/src/tools/plugins/tools.ts:61–72` exposes plugin notes via a command. `auto-plugin-runs.ts:22–24,76–89,109–115` makes loaded text conditional and falls back to a pointer above 32 KB. `desktop-agent-turn-policy.ts:110–118,178–195,201–219,233–252` distinguishes route snapshot, gated page guidance, explicit skill selection and automatic matches. Real Codex fetched `references/workflows.json` explicitly in `development/evals/stress-2/workflow-lease-packet/trace.md:551–561`. | An installed “How Do It For Me works” playbook does not make the relevant recipe available when the model guesses. The same command from a live page, from unscoped chat, and on resume can have quite different guidance. | DIFM M | Inject bounded route/task guidance and page grants for the current turn. Include an explicit route reference pointer when text is omitted and audit what guidance actually reached planning. |
| 7. Batch, read/write and approval semantics sit outside the inner contract | `mcp.ts:18–24,181–193,275–305`: one `command` string, one object; `get`/ `find` refuse writes despite an indistinguishable envelope, and `invoke` cannot express a heterogeneous reviewed batch. Direct `get({items:[…]})` rejected in replay. `features/chat/src/adapters/chat-approval-cards.ts:95–110` allows one pending card per bound turn; `chat-ag-ui-approvals.ts:24–45` can resolve false on abort, terminal or failed park, while `packages/commands/src/index.ts:141–144` and diagnostics combine decline with expiry. | Parallel ordinary calls are not a preflighted batch. A second review can fail or appear to have been declined. A successful transport response can contain an inner `status: invalid` rather than an applied command. Jini 0.7.8 `core/dist/batch-tool-inputs.js:82–106` projects a batch off the descriptor’s top-level fields; applying that to this wrapper would still not validate the command-specific inner args as part of the batch schema. | DIFM M; Jini L if generalized | Publish per-command risk and review mode at discovery. Define typed inner outcomes first. Only add batching with full per-item validation before any effect and independently reviewable payloads. |
| 8. Some IDs are reachable only by another page or not by the typed read path | `features/tasks/src/tools/action-decisions.ts:13–21` exposes exact pending IDs and a cursor, while `action-review.ts:9,29–35` is offset-paged. `features/tasks/src/tools/schedules.ts:26–43,102–105` distinguishes schedule ID, numeric run cursor, and run ID. `features/chat/src/tools/memory-tools.ts:35–37` strips IDs from accepted-memory search, and `memory-actions.ts:15–25` keeps typed listing and several mutations UI-only (pin/delete remain callable). The memory replay returned a matching preference but no ID, and live describe marked memory.list UI-only. The general page-control path is only available with a live grant (`mcp.ts:97–103`), so it is not a universal substitute. | A target beyond the first page can seem not to exist. Chat can apply an accepted preference but cannot identify it reliably for a typed pin/delete from search alone. Inbox IDs are not intrinsically hidden once the correct read command is called. | DIFM M | Give bounded typed lookups with disambiguators and next tokens. Expose an authorized, scoped memory reference only with a matching reviewed action. Document ID provenance and ensure page-2 tests. |
| 9. Audit redaction itself degrades replay fidelity | `evals/lib/trace.mjs:23–38` opts into PII redaction. `.../traces/inbox-main-app-events.md:74–84` shows a truncated source UUID containing a card marker. The same fixture source in `evals/scenarios/demo-script-04-inbox.json:17` survives DIFM's normal typed scrub, but Jini’s PII-enabled scrub turns it into something the source schema rejects (deterministic check with the committed fixture ID; Jini `core/dist/redaction-collectors.js:190–192`). The synthetic run still showed a card. | Reviewers can misdiagnose a valid live call as malformed. This artifact is **not** evidence the model received a redacted UUID or that this caused the real Inbox failure. | DIFM S for trace marker, Jini M for schema-aware policy | Keep trace protection; preserve replayability with a typed opaque remap or nonsecret field-scoped handling for schema-marked internal IDs. Never relax arbitrary free-text redaction. |

## Startup contract and evidence boundaries

- A fresh desktop chat receives a DIFM system overlay with bridge instructions, route snapshot where present, calendar/editor/action-item/destination hints, browser status, and additional gated guidance. The snapshot includes route, section and sometimes current record/viewer IDs, not the entire page, selection inventory or control state (`packages/contracts/src/workspace-context.ts:98–115`). For those, the model must request `page.context`, `get_page_context` or `page.find_elements` with the live page-control grant (`apps/desktop/src/main/commands/page-controls.ts:25–51`). A resumed non-Claude turn moves the current-turn overlay into the prompt and omits the generic fresh plugin pointer. The prior session may retain older instructions. This is not a claim of missing all plugin guidance.
- At the actual launch boundary, read-only Jini 0.7.8 inspection shows Claude uses the capability-probed `--append-system-prompt` flag (`agent-runtime/dist/defs/claude/index.js:298–303`), and fresh Codex uses the `developer_instructions` config override (`agent-runtime/dist/defs/codex/index.js:335`). The daemon resolves delivery before staging or shipping the prompt, and uses a delimited prompt prefix when no native strategy is available (`daemon/dist/agent-executor/launch.js:111–128`, `launch-arguments.js:75–107`). That fallback has user-message priority, not native system-role priority. The source and fixture checks do not inspect the vendor's private base prompt or assert every real CLI honored its injected overlay.
- `features/chat/src/core/chat-startup-tools.ts:1–10` picks eight DIFM startup tools: `find`, `get`, `search_commands`, `describe_command`, `invoke`, `undo`, `assistant_render_ui`, `tool_gaps_list`. `development/scripts/check-turn-one-tools.mts:90–122` assembles the Jini bridge without an engine. On this revision it reports Claude 21/24, Codex 22/24, Antigravity 22/24, zero startup browser schemas. Scoped Jini `search_tools` / `describe_tool` work on the MCP catalog. The command catalog used by `search_commands` is separate and its result strips schemas. The private fixture inventory is not a model-visible tool.
- The guard is real where the read bridge refuses a write or the exact proposal must be reviewed. Do not infer authorization from a schema, infer applied state from a transport success, or retry approvals via another mode.
- No proof that the Dec 8 declined export case and lost Inbox approval have the same cause. The historical headed report (`development/headed-demo-run-report-2026-12-08.md:43–45`) merits an independent exact-revision/export audit. No proof here of a new write following a decline on `1e222d1f`.

## First-call validity in checked-in event logs

One first `find/get/invoke` attempt per command per trace, with `describe_command` counted only when an earlier bridge-level entry names that exact command in the same trace. This deliberately does not double-count the prefixed MCP or Codex CLI mirrors. “No error recorded” is not synonymous with accepted input or applied effect. Traces span different builds, redact payloads, and generally do not include the descriptor actually sent for each first call. Analyze the real and scripted runs separately.

| Trace cohort | First attempts | With earlier describe | Without earlier describe | Explicit errors |
|---|---:|---:|---:|---:|
| Three real Codex Stress 2 traces | 45 | 32 | 13 | 5, all described |
| 28 synthetic browser demo traces with command calls | 106 | 0 | 106 | 9 |

The five real errors were two approval refusals, two read-only integration refusals and a Viewer precondition. There is no explicit schema rejection on first command attempts in that small real trace sample. A description is therefore not a guarantee of a valid *operation*, and the sample does not estimate the fleet's first-call error rate. For examples see `development/evals/stress-2/workflow-approval-detour/trace.md:1166–1182,2929–2944,7459–7475` and `development/evals/stress-2/workflow-dock-sequence/trace.md:2764–2782,4466–4485`. In the synthetic sample, three cancellations and two intentional review refusals are not schema errors. The other four are generic incidents, two `pdf.open` and two `stickies.pin`. Keep them unclassified as historical schema errors. See `development/evals/demo-cloud-run-2026-12-08/traces/{docs-main,docs-dock,stickies-main,stickies-dock}-app-events.md`.

Against the **current advertised** schema, 43/45 real first attempts match (30/32 after describe, 13/13 without). One old `calendar.create` call includes `sendUpdates`, not accepted by the current local Calendar contract. Its historical recorded failure was access policy, not input. One `actionItems.review` has no current descriptor. In the scripted cohort, 96/106 match and 10 are unscorable because the recorded argument contains a redaction marker. This is JSON shape comparison, not a live replay of writes, not a check of Zod refinements or normalization, and not a causal comparison of described vs undescribed calls.

The Mac headed JSON has aggregate check/failure results and machine-local raw trace paths, not sequence-complete calls. It verifies at least three rejected `stickies.pin` attempts across two cases and the zero-card symptom, not prior describe order or first-call schema validity. The owner's navigation examples are documented in `development/demo-fixes-report-2026-12-08.md:35`, which explicitly notes that the exact cause of the bare-Memory live rejection was not determined. `apps/desktop/src/main/commands/navigation.ts:245–248` already publishes an example in its *description*, and `desktop-agent-turn-policy.ts:182–183,201–204` already exposes canonical navigation guidance for applicable live turns at this SHA. Navigation is the motivating regression, not an unchanged universal failure.

## Requests for Tovu's Jini inbox

### Let a scoped wrapper expose inner contracts without promoting every command to startup MCP

**Repro:** On Jini 0.7.8, a DIFM desktop turn receives `get` / `invoke` with a free-form nested object. Jini tool discovery describes the wrapper, not the scoped command selected in that object. Compare the startup assembly in `development/scripts/check-turn-one-tools.mts:90–122` to DIFM bridge descriptors and discovery in `apps/desktop/src/main/commands/mcp.ts:39–50,273–304`. Existing `describe_tool` works for actual direct tools and is not a replacement for inner discovery.

**Request:** Support a scoped nested-contract projection or discovery extension that merges compact required fields, formats, a worked example, risk and ID provenance into the relevant hits without expanding the initial tool list. Use the same scope and authorization checks for projection and execution. DIFM can improve its own `search_commands` independently.

**Acceptance:** A fixture can discover and call a UUID-and-revision command without a separate describe round trip. The starter MCP count stays under budget. Out-of-scope commands and IDs remain undisclosed.

### Preserve safe failure and approval outcome distinctions across delegated tools

**Repro:** DIFM returns `{status:"invalid",started:false,shape,example}` on selected recovery paths (`apps/desktop/src/main/commands/tool-errors.ts:28–33`). Jini 0.7.8 `mcp/dist/server/tool-protocol.js:121–151` recognizes explicit output error and failed batch markers, not arbitrary per-app `status` fields. Do not globally reinterpret app data. Separately, a real stress trace received “declined or expired” (`development/evals/stress-2/workflow-approval-detour/trace.md:1166–1182`). DIFM owns that collapsed message today.

**Request:** Define an opt-in typed effect outcome across direct and delegated execution and paging, with safe field issues/example and identifiable approval states. Allow host integrations to supply stable correlation IDs for ask, deliver, render, answer or expire. Keep effect data and diagnostic metadata distinct.

**Acceptance:** Invalid, unavailable, busy, expired, user-declined, aborted, already-done, and applied remain distinguishable to consumers. No invalid/declined path reports an effect. Approved payload/risk/revision remains bound to the exact command.

### Avoid destroying schema-declared opaque IDs in replay exports

**Repro:** Pass the synthetic Inbox source UUID from `evals/scenarios/demo-script-04-inbox.json:17` through Jini 0.7.8 `redactSecrets({input}, {redactPii:true})`. The numeric UUID tail is masked as a card candidate (`core/dist/redaction-collectors.js:190–192`); it is not masked through the normal DIFM projection with PII redaction off. The checked-in synthetic trace shows the masked argument although the exact proposal proceeded. The redactor is behaving as configured on arbitrary text.

**Request:** Offer a structured trace/replay mode that can preserve or consistently pseudonymize validated internal IDs without reclassifying matching free-text card numbers. Keep the default privacy policy and exact secret masking intact.

**Acceptance:** A schema-marked UUID passes round-trip shape validation, an actual synthetic card value in arbitrary text stays redacted, and no scoped records or credentials leak.

## Command inventory ranked by scenario demand

Read all 61 JSON files in `evals/scenarios/`, 370 cases total. The demo subset is the 30 cases in the seven `demo-script-*.json` files. Count a canonical ID once per case when it appears literally anywhere in the case, including SQL and named checks. Do not infer calls from natural-language prompts or roll up historical aliases. A zero does not mean an engine never uses the command. Sort by all-case count, then demo count and ID. Demo-only leaders are navigation.open (9), task.create (7), doc.create and schedule.create (5 each), and calendar.update, integration.call and task.open (4 each).

Scope is an ordinary full interactive local browser chat, with bundled default plugins and no live external companion or owner credentials. The real `tools/list` and private scoped-catalog observation from `development/tool-coverage/fixture.mjs:153–183` identified 407 available inner command IDs. All 407 were requested via the bridge. 406 returned inline descriptors and deck.get was cross-checked from its registration after the live result was paged. 354 advertise named/constrained input, of which 276 have an explicit required field in the top level or at least one advertised alternative. The 53 empty/no-field contracts are omitted. UI-only and other scope-only IDs are not counted. Conditional requiredness and runtime semantics can be stronger or weaker than the published JSON Schema.

Every row below has a contract detail behind describe, even when an inline hint already gives part of it. `!` denotes an advertised required field in that shape. Alternatives are separated by `/`. A top-level synopsis is not a substitute for nested schemas (for example, actionItems.readSource's source is `{kind,id}`, with enum and UUID, and schedule.create accepts an offset-qualified time or epoch milliseconds in the short variant). `nested` means an object or array, not a promise that arbitrary nested fields are accepted.

<details>
<summary>All 354 non-empty contracts</summary>

| Command | All cases | Demo subset | First-level input hints |
|---|---:|---:|---|
| `task.create` | 38 | 7 | title!:string, status:enum, fields:nested, sourceUrl:union, reason:union, evidence:union, typeId:pattern, due:date, priority:enum |
| `navigation.open` | 19 | 9 | page!:string, item:string, tab:string |
| `doc.create` | 12 | 5 | title!:string, quickNote:boolean, markdown:string |
| `calendar.update` | 12 | 4 | eventId!:string, etag!:string, title:string, location:string, notes:string, timeZone:string, start:union, end:union |
| `calendar.create` | 12 | 2 | title!:string, location:string, notes:string, timeZone:string, start!:union, end:union |
| `schedule.create` | 11 | 5 | input!:nested / name:string, text!:string, at!:union, severity:enum |
| `doc.read` | 10 | 0 | id:uuid, node:pattern, officeId:uuid |
| `task.update` | 9 | 2 | title:string, status:enum, fields:nested, sourceUrl:union, reason:union, evidence:union, id!:uuid |
| `task.open` | 8 | 4 | typeId:pattern, status:enum, inbox:boolean, query:string, due:union, sort:enum, limit:integer, offset:integer, id:uuid, layout:enum, typePage:boolean, panel:enum, stickyId:uuid |
| `calendar.read` | 7 | 2 | bounds:nested / start!:string, end!:string, timeZone:string |
| `doc.open` | 7 | 2 | id:uuid, officeId:uuid |
| `doc.replace_section` | 7 | 0 | section!:integer, markdown!:string, id:uuid, node:pattern, officeId:uuid, revision!:integer |
| `activity.list` | 6 | 0 | view:enum, tool:string, principal:string, source:enum, risk:enum, approval:enum, outcome:enum, before:integer, period:enum, changesOnly:boolean |
| `get_page_context` | 6 | 0 | role:enum, query:string, withState:boolean |
| `actionItems.decide` | 5 | 3 | id!:uuid, approve!:boolean |
| `actionItems.inspect` | 5 | 3 | id!:uuid, view!:enum |
| `actionItems.pending` | 5 | 3 | id:uuid, before:integer |
| `doc.export` | 5 | 3 | id:uuid, node:pattern, officeId:uuid, revision:integer, format!:enum / id:uuid, node:pattern, officeId:uuid, revision:integer, formats!:nested |
| `office.export` | 5 | 3 | id!:uuid, node:pattern, revision!:integer, format!:enum, sheet:pattern |
| `schedule.run` | 5 | 3 | id!:uuid, wait:boolean |
| `dashboard.get` | 5 | 2 | limit:integer |
| `files.list` | 5 | 2 | folderId:union, path:string, query:string, everywhere:boolean, sort:enum, offset:integer |
| `task.list` | 5 | 2 | typeId:pattern, status:union, inbox:boolean, query:string, due:union, sort:enum, limit:integer, offset:integer, timeZone:string |
| `doc.save` | 5 | 1 | id:uuid, node:pattern, officeId:uuid, revision:integer |
| `doc.insert` | 5 | 0 | markdown!:string, afterSection:integer, id:uuid, node:pattern, officeId:uuid, revision!:integer |
| `plugin.enable` | 5 | 0 | id:string, name:string, enabled!:boolean |
| `trash.restore` | 5 | 0 | ids!:nested |
| `integration.call` | 4 | 4 | id!:pattern, tool!:pattern, arguments!:nested |
| `pdf.find_text` | 4 | 3 | id!:pattern, query:string, pages:nested, includeLines:boolean |
| `pdf.start_signing` | 4 | 3 | id!:pattern |
| `deck.open` | 4 | 2 | id!:uuid |
| `files.rename` | 4 | 2 | key!:pattern, name!:string |
| `memory.propose` | 4 | 2 | text!:string, kind:enum, scope:enum |
| `sheet.read_range` | 4 | 2 | id:uuid, node:pattern, officeId:uuid, sheet:pattern, range:pattern |
| `computer.snapshot` | 4 | 0 | app!:string, window!:string |
| `files.delete` | 4 | 0 | keys!:nested |
| `trash.list` | 4 | 0 | query:string, kind:string, deletedDay:enum, timeZone:string, deletedAfter:date-time, deletedBefore:date-time |
| `trash.purge` | 4 | 0 | ids!:nested |
| `actionItems.readSource` | 3 | 3 | source!:nested, page:union, offset:integer |
| `notification.test` | 3 | 3 | title:string, body:string |
| `pdf.add_field` | 3 | 3 | id!:pattern, revision!:integer, field!:nested |
| `pdf.add_fields` | 3 | 3 | id!:pattern, revision!:integer, fields!:nested |
| `pdf.apply_saved_signature` | 3 | 3 | id!:pattern, revision!:integer, fieldId!:uuid |
| `pdf.finish_signing` | 3 | 3 | id!:pattern, revision!:integer, values:nested |
| `calendar.delete` | 3 | 2 | eventId!:string, etag!:string |
| `deck.export` | 3 | 2 | id:uuid, revision:integer, format!:enum, slideId:uuid |
| `deck.move_slide` | 3 | 2 | id!:uuid, revision!:integer, slideId!:uuid, direction!:enum |
| `files.move` | 3 | 2 | keys!:nested, folderId:union, fromFolderId:union, path:string |
| `schedule.history` | 3 | 2 | id:uuid, before:integer |
| `schedule.openRun` | 3 | 2 | cursor!:integer |
| `sheet.set_range` | 3 | 2 | sheet:pattern, range:pattern, values!:nested, id:uuid, node:pattern, officeId:uuid, revision!:integer |
| `doc.list` | 3 | 0 | search:string, query:string, trash:boolean |
| `files.organize` | 3 | 0 | folders!:nested, summary:string |
| `files.read` | 3 | 0 | key!:pattern |
| `note.update` | 3 | 0 | title!:string, body!:string, tags!:nested, links!:nested, id!:uuid, revision!:integer |
| `page.fill` | 3 | 0 | handle!:string, text!:string |
| `task.delete` | 3 | 0 | id!:uuid |
| `task.editDraft` | 3 | 0 | id!:uuid, expected!:string, content!:string |
| `task.previewTracker` | 3 | 0 | typeId!:pattern, markdown!:string / typeId!:pattern, csv!:string / typeId!:pattern, reference!:pattern |
| `calendar.open` | 2 | 2 | view:enum, date:date, id:string |
| `files.locate` | 2 | 2 | query!:string, limit:integer |
| `files.open` | 2 | 2 | key:pattern, folderId:union, target:enum |
| `files.search` | 2 | 2 | query:string, label:string, folderId:union, everywhere:boolean, includeLoose:boolean |
| `stickies.create` | 2 | 2 | text:string, color:enum |
| `stickies.pin` | 2 | 2 | id!:uuid, bounds:nested |
| `stickies.to_todo` | 2 | 2 | id!:uuid |
| `memory.search` | 2 | 1 | query!:string |
| `chat.setSelection` | 2 | 0 | agentId!:string, model:pattern, reasoning:pattern |
| `computer.read_clipboard` | 2 | 0 | app!:string, window!:string |
| `deck.add_slide` | 2 | 0 | id!:uuid, revision!:integer, slide!:union, afterSlideId:uuid, position:integer |
| `deck.rename` | 2 | 0 | id!:uuid, revision!:integer, title!:string |
| `deck.update_slide` | 2 | 0 | id!:uuid, revision!:integer, slideId!:uuid, patch!:nested |
| `design.board.list` | 2 | 0 | query:string, title:string |
| `page.create` | 2 | 0 | spec!:nested, bindings!:nested, params:nested |
| `page.pin` | 2 | 0 | id:uuid, revision:integer, route:pattern, pinned:boolean |
| `phone.list` | 2 | 0 | before:integer |
| `recording.stop` | 2 | 0 | id!:uuid |
| `schedule.update` | 2 | 0 | id!:uuid, input!:nested |
| `settings.set` | 2 | 0 | locale:enum, theme:enum, font:enum, wrapTabs:boolean, hideAssistantButton:boolean, chatHistoryOpen:boolean, sidebarCollapsed:boolean, sidebarFilesPinned:boolean, folderTreeWidth:integer, sidebarSections:nested, sidebarItems:nested, agentPlugins:enum |
| `sheet.add_rows` | 2 | 0 | sheet:pattern, values!:nested, id:uuid, node:pattern, officeId:uuid, revision!:integer |
| `sidebar.move` | 2 | 0 | object or conditional schema; see describe |
| `task.confirmTracker` | 2 | 0 | token [projection masked] / previewId!:uuid |
| `pdf.open` | 1 | 1 | id!:pattern |
| `action.reviewBrowser` | 1 | 0 | url!:uri, action!:string |
| `assistant.move` | 1 | 0 | corner!:enum |
| `chat.history` | 1 | 0 | conversationId!:pattern |
| `chat.rename` | 1 | 0 | id!:pattern, title!:string |
| `chat.search` | 1 | 0 | query!:string, conversationId:string |
| `computer.list_windows` | 1 | 0 | app!:string |
| `computer.type` | 1 | 0 | app!:string, window!:string, element!:string, text!:pattern |
| `dashboard.openSigning` | 1 | 0 | id!:uuid |
| `deck.create` | 1 | 0 | title!:string, theme:enum, style:nested, slides:nested |
| `deck.list` | 1 | 0 | query:string, search:string, offset:integer |
| `deck.remove_slide` | 1 | 0 | id!:uuid, revision!:integer, slideId!:uuid |
| `design.board.open` | 1 | 0 | id!:uuid, screenId:uuid, navigate:boolean |
| `design.board.rename` | 1 | 0 | id!:uuid, title!:string |
| `design.export` | 1 | 0 | boardId!:uuid, format!:enum |
| `design.screen.add` | 1 | 0 | boardId!:uuid, title!:string, frame:enum, html!:string, position:nested, after:uuid |
| `design.screen.capture` | 1 | 0 | boardId!:uuid, screenId!:uuid, markup:boolean |
| `design.screen.update` | 1 | 0 | boardId!:uuid, screenId!:uuid, html:string, title:string, frame:enum, position:nested |
| `doc.rename` | 1 | 0 | id:uuid, officeId:uuid, revision!:integer, title!:string |
| `feed.read` | 1 | 0 | url!:uri, fallbackUrls:nested, limit:integer |
| `files.folder.rename` | 1 | 0 | id!:uuid, name!:string |
| `files.item.add` | 1 | 0 | keys!:nested, folderId!:uuid |
| `library.delete` | 1 | 0 | id!:uuid |
| `library.linkTask` | 1 | 0 | id!:uuid, link!:nested |
| `library.links` | 1 | 0 | id!:uuid |
| `library.search` | 1 | 0 | query:string, tag:string, kinds:nested, offset:integer |
| `library.transcribe` | 1 | 0 | reference!:pattern, provider!:pattern |
| `logins.fill` | 1 | 0 | id!:uuid, usernameRef:pattern, passwordRef:pattern, submitRef:pattern, computer:nested |
| `logins.save` | 1 | 0 | site!:string, username:string |
| `memory.delete` | 1 | 0 | action!:string, id!:uuid |
| `note.append` | 1 | 0 | id!:uuid, revision!:integer, markdown!:string |
| `note.backlinks` | 1 | 0 | kind!:enum, id!:uuid |
| `note.create` | 1 | 0 | title!:string, body!:string, tags:nested, links:nested |
| `note.remove` | 1 | 0 | id!:uuid, revision!:integer |
| `notification.save` | 1 | 0 | preferences!:nested |
| `page.click` | 1 | 0 | handle!:string |
| `page.manage` | 1 | 0 | object or conditional schema; see describe |
| `page.pluginAccess` | 1 | 0 | contribution!:string, digest!:pattern, grant!:boolean |
| `page.preview` | 1 | 0 | id:uuid, revision:integer, route:pattern |
| `pdf.detect_sign_fields` | 1 | 0 | id!:pattern |
| `pdf.set_signer` | 1 | 0 | id!:pattern, revision!:integer, signer!:union |
| `pdf.signing_state` | 1 | 0 | id!:pattern |
| `phone.detail` | 1 | 0 | id!:uuid |
| `plugin.list` | 1 | 0 | status:enum, needsSetup:boolean |
| `plugin.readFile` | 1 | 0 | id:string, name:string, skill:string, file:string |
| `plugin.search` | 1 | 0 | query:string, limit:integer, name:string |
| `recording.discard` | 1 | 0 | id!:uuid |
| `schedule.delete` | 1 | 0 | id!:uuid |
| `schedule.overview` | 1 | 0 | offset:integer, limit:integer |
| `secrets.delete` | 1 | 0 | id!:uuid, expectedRevision!:integer, label:string |
| `sheet.add_chart` | 1 | 0 | sheet:pattern, range:pattern, title!:string, style!:enum, id:uuid, node:pattern, officeId:uuid, revision!:integer |
| `sheet.create` | 1 | 0 | title!:string, quickNote:boolean |
| `sheet.list` | 1 | 0 | search:string, query:string, trash:boolean |
| `sheet.open` | 1 | 0 | id:uuid, officeId:uuid |
| `sheet.undo` | 1 | 0 | id:uuid, node:pattern, officeId:uuid, revision!:integer |
| `skill.create` | 1 | 0 | name!:pattern, description!:string, instructions!:string |
| `skill.learned` | 1 | 0 | query:string |
| `task.confirmStatus` | 1 | 0 | id!:uuid, status!:enum |
| `task.get` | 1 | 0 | id!:uuid |
| `task.run` | 1 | 0 | id!:uuid, agentId:string, model:pattern |
| `task.setStep` | 1 | 0 | id!:uuid, key!:pattern, state!:enum, notes:union, retry:boolean |
| `taskRun.refresh` | 1 | 0 | id!:uuid, approvalId!:uuid |
| `template.search` | 1 | 0 | query:string |
| `trash.audit` | 1 | 0 | id!:uuid |
| `view.get` | 1 | 0 | id:uuid, revision:integer, route:pattern |
| `view.pin` | 1 | 0 | id!:uuid, revision!:integer, pinned!:boolean |
| `view.place` | 1 | 0 | spec!:nested, bindings!:nested, params!:nested |
| `visualization.save` | 1 | 0 | components!:nested / chart!:nested |
| `watch.create` | 1 | 0 | url!:uri, fallbackUrls:nested, keywords:nested, everyMinutes!:enum, top:integer, name:string, severity:enum, runNow:boolean |
| `watch.list` | 1 | 0 | offset:integer, limit:integer |
| `watch.pause` | 1 | 0 | id!:uuid, paused!:boolean |
| `watch.run_now` | 1 | 0 | id!:uuid |
| `widget.search` | 1 | 0 | query:string |
| `workspace.backup.schedule` | 1 | 0 | interval!:enum |
| `action.route` | 0 | 0 | site:string, app:string, plugin:nested, computer:boolean |
| `action.settings` | 0 | 0 | object or conditional schema; see describe |
| `actionItems.list` | 0 | 0 | offset:integer, focus:uuid |
| `actionItems.propose` | 0 | 0 | source!:nested, items!:nested |
| `actionItems.weeklyTasks` | 0 | 0 | since:date, until:date |
| `audio.read` | 0 | 0 | action!:string |
| `calendar.moveTask` | 0 | 0 | id!:uuid, date!:date |
| `calendar.navigate` | 0 | 0 | direction:enum, view:enum, date:date |
| `calendar.range` | 0 | 0 | view!:enum, date!:date, bounds!:nested, token [projection masked] |
| `calendar.refresh` | 0 | 0 | bounds:nested / start!:string, end!:string, timeZone:string |
| `calendar.select` | 0 | 0 | id!:union |
| `calendar.tab` | 0 | 0 | tab!:enum |
| `chat.delete` | 0 | 0 | id!:pattern |
| `chat.excludeAgentPlugins` | 0 | 0 | conversationId!:string, excluded!:nested |
| `chat.openPendingApproval` | 0 | 0 | id:uuid |
| `collection.query` | 0 | 0 | collection!:union, filter:nested, sort:nested, limit:integer, offset:integer, format:enum, fields:nested |
| `collection.write` | 0 | 0 | collection!:uuid, mutation!:union |
| `computer.click` | 0 | 0 | app!:string, window!:string, element!:string |
| `computer.double_click` | 0 | 0 | app!:string, window!:string, element!:string |
| `computer.drag` | 0 | 0 | app!:string, window!:string, from!:nested, to!:nested |
| `computer.focus_app` | 0 | 0 | app!:string, window!:string |
| `computer.key` | 0 | 0 | app!:string, window!:string, element!:string, key!:enum |
| `computer.propose_handoff` | 0 | 0 | app!:string, window!:string, reason!:enum |
| `computer.screenshot` | 0 | 0 | app!:string, window!:string |
| `computer.scroll` | 0 | 0 | app!:string, window!:string, element!:string, direction!:enum, amount!:integer |
| `computer.wait_for` | 0 | 0 | app!:string, window!:string, label!:string, timeoutMs!:integer |
| `deck.apply_theme` | 0 | 0 | id!:uuid, revision!:integer, theme!:enum |
| `deck.capture` | 0 | 0 | id!:uuid, revision!:integer, slideId!:uuid, markup:boolean |
| `deck.duplicate_slide` | 0 | 0 | id!:uuid, revision!:integer, slideId!:uuid |
| `deck.get` | 0 | 0 | id:uuid, slideId:uuid |
| `deck.move_to` | 0 | 0 | id!:uuid, revision!:integer, slideId!:uuid, position!:integer |
| `deck.present` | 0 | 0 | id:uuid, revision:integer, slideId:uuid, mode:enum |
| `deck.save` | 0 | 0 | id:uuid, revision:integer |
| `deck.save_markup` | 0 | 0 | id!:uuid, revision!:integer, slideId!:uuid, dataUrl!:pattern, note!:string |
| `deck.set_style` | 0 | 0 | id!:uuid, revision!:integer, style!:nested |
| `deck.undo` | 0 | 0 | id!:uuid, revision!:integer |
| `design.annotate` | 0 | 0 | boardId!:uuid, screenId!:uuid, marks!:nested, replace:boolean |
| `design.board.create` | 0 | 0 | title!:string, style:nested |
| `design.board.delete` | 0 | 0 | id!:uuid |
| `design.image.place` | 0 | 0 | boardId!:uuid, source!:union, label:string, position:nested, width:number, onBoard:boolean |
| `design.screen.duplicate` | 0 | 0 | boardId!:uuid, screenId!:uuid, title:string |
| `design.screen.remove` | 0 | 0 | boardId!:uuid, screenId!:uuid |
| `design.sketch.add` | 0 | 0 | boardId!:uuid, items!:nested |
| `design.style.set` | 0 | 0 | boardId!:uuid, style!:nested |
| `diagnostics.errors.get` | 0 | 0 | id!:pattern |
| `diagnostics.errors.list` | 0 | 0 | limit:integer |
| `diagnostics.memory.get` | 0 | 0 | panelOpen:boolean |
| `doc.duplicate` | 0 | 0 | id:uuid, officeId:uuid, revision!:integer |
| `doc.format` | 0 | 0 | section:integer, bold:boolean, italic:boolean, underline:boolean, font:enum, align:enum, id:uuid, node:pattern, officeId:uuid, revision!:integer |
| `doc.import_files` | 0 | 0 | object or conditional schema; see describe |
| `doc.rewrite_selection` | 0 | 0 | expected!:string, markdown!:string, id:uuid, node:pattern, officeId:uuid, revision!:integer |
| `doc.trash` | 0 | 0 | id:uuid, officeId:uuid, revision!:integer, trashed!:boolean |
| `doc.undo` | 0 | 0 | id:uuid, node:pattern, officeId:uuid, revision!:integer |
| `document.delete` | 0 | 0 | id!:uuid |
| `file.extract_fields` | 0 | 0 | reference!:pattern, range:nested, schema!:nested / id!:uuid, range:nested, schema!:nested |
| `file.extract_table` | 0 | 0 | reference!:pattern, range:nested, schema:nested / id!:uuid, range:nested, schema!:nested |
| `file.ocr` | 0 | 0 | reference!:pattern, range:nested / id!:uuid, range:nested, engine!:enum |
| `file.ocrState` | 0 | 0 | reference!:pattern / id!:uuid |
| `files.back` | 0 | 0 | folderId:union, key:pattern |
| `files.download` | 0 | 0 | key!:pattern |
| `files.duplicate` | 0 | 0 | key!:pattern |
| `files.folder.color` | 0 | 0 | id!:uuid, color!:union |
| `files.folder.create` | 0 | 0 | name:string, path:string, parentId:union, color:enum |
| `files.folder.delete` | 0 | 0 | ids!:nested |
| `files.folder.move` | 0 | 0 | id!:uuid, parentId!:union |
| `files.get` | 0 | 0 | key!:pattern, folderId:union |
| `files.import` | 0 | 0 | paths!:nested, folderId:union |
| `files.item.remove` | 0 | 0 | keys!:nested, folderId!:uuid |
| `files.label.add` | 0 | 0 | target!:union, label!:string |
| `files.label.remove` | 0 | 0 | target!:union, label!:string |
| `files.share` | 0 | 0 | key!:pattern, shared!:boolean |
| `files.tags` | 0 | 0 | key!:pattern, tags!:nested |
| `files.view` | 0 | 0 | sort:enum, direction:enum, inspector:enum, panel:enum |
| `image.generate` | 0 | 0 | object or conditional schema; see describe |
| `integration.check` | 0 | 0 | id!:pattern |
| `integration.grant` | 0 | 0 | id!:pattern, tool!:pattern, grant!:union |
| `integration.remove` | 0 | 0 | id!:pattern |
| `library.get` | 0 | 0 | reference!:union |
| `library.import` | 0 | 0 | name!:string, encoding:enum, content!:string, tags:nested |
| `library.link` | 0 | 0 | reference!:pattern, kind!:enum, targetId:string |
| `library.tags` | 0 | 0 | id!:uuid, tags!:nested |
| `library.unlink` | 0 | 0 | id!:uuid, link!:nested |
| `logins.list` | 0 | 0 | site!:string |
| `media.convert` | 0 | 0 | format!:enum, id:uuid, revision!:pattern |
| `media.crop` | 0 | 0 | left!:integer, top!:integer, width!:integer, height!:integer, id:uuid, revision!:pattern |
| `media.read` | 0 | 0 | id:uuid |
| `media.rename` | 0 | 0 | name!:pattern, id:uuid, revision!:pattern |
| `media.resize` | 0 | 0 | width!:integer, height:integer, fit:enum, id:uuid, revision!:pattern |
| `media.rotate` | 0 | 0 | degrees!:union, id:uuid, revision!:pattern |
| `media.tag` | 0 | 0 | tags!:nested, replace:boolean, id:uuid, revision!:pattern |
| `media.undo` | 0 | 0 | id:uuid, revision!:pattern |
| `memory.pin` | 0 | 0 | action!:string, id!:uuid, pinned!:boolean |
| `messaging.disconnect` | 0 | 0 | id!:pattern, action!:string |
| `messaging.pair` | 0 | 0 | id!:pattern, action!:string |
| `messaging.receipt` | 0 | 0 | channel!:pattern, messageId!:string |
| `messaging.send` | 0 | 0 | channel!:pattern, text!:string |
| `messaging.status` | 0 | 0 | id!:pattern, action!:string |
| `messaging.unpair` | 0 | 0 | id!:pattern, action!:string |
| `navigation.selectSection` | 0 | 0 | section:string |
| `note.get` | 0 | 0 | id!:uuid |
| `note.links` | 0 | 0 | query!:string |
| `note.list` | 0 | 0 | query!:string |
| `note.rename` | 0 | 0 | id!:uuid, revision!:integer, title!:string |
| `note.search` | 0 | 0 | query:string, id:uuid |
| `notification.open` | 0 | 0 | id!:string, postIndex:integer |
| `notification.read` | 0 | 0 | id:string |
| `notification.retry` | 0 | 0 | id!:string |
| `notification.setOpen` | 0 | 0 | open!:boolean |
| `page.find_elements` | 0 | 0 | role:enum, query:string, withState:boolean |
| `page.highlight` | 0 | 0 | handle!:string, durationMs:number |
| `page.list` | 0 | 0 | trashed:boolean |
| `page.rename` | 0 | 0 | id:uuid, revision!:integer, route:pattern, title!:string |
| `page.scroll_to` | 0 | 0 | handle!:string |
| `page.select_option` | 0 | 0 | handle!:string, option!:string, selected:boolean |
| `page.undo` | 0 | 0 | id:uuid, revision!:integer, route:pattern |
| `page.update` | 0 | 0 | id:uuid, revision!:integer, route:pattern, patches!:nested |
| `pdf.extract` | 0 | 0 | fileId!:pattern, pages:nested |
| `pdf.fill` | 0 | 0 | fileId!:pattern, values!:nested, flatten:boolean |
| `pdf.import` | 0 | 0 | path:string, reference:pattern |
| `pdf.inspect` | 0 | 0 | fileId!:pattern |
| `pdf.list` | 0 | 0 | query:string |
| `pdf.merge` | 0 | 0 | fileIds!:nested |
| `pdf.remove_field` | 0 | 0 | id!:pattern, revision!:integer, fieldId!:uuid |
| `pdf.rename` | 0 | 0 | id!:pattern, name!:string |
| `pdf.set_view` | 0 | 0 | id!:pattern, page:integer, zoom:integer, panel:enum, guided:boolean, findOpen:boolean, focusedFieldId:union |
| `pdf.split` | 0 | 0 | fileId!:pattern, ranges!:nested |
| `pdf.update_field` | 0 | 0 | id!:pattern, revision!:integer, fieldId!:uuid, changes!:nested |
| `pdf.view_state` | 0 | 0 | id!:pattern |
| `phone.decide` | 0 | 0 | id!:uuid, approvalId!:uuid, decision!:enum |
| `phone.open` | 0 | 0 | id:uuid |
| `phone.stop` | 0 | 0 | id!:uuid |
| `plugin.callRead` | 0 | 0 | id:string, name:string, tool!:string, arguments!:nested |
| `plugin.control` | 0 | 0 | id:string, name:string, tool!:string, arguments!:nested |
| `plugin.describe` | 0 | 0 | id:string, name:string |
| `plugin.install` | 0 | 0 | installRequestId!:uuid, id!:pattern, name!:string, version!:string, family!:enum, digest!:pattern |
| `plugin.load` | 0 | 0 | pluginId!:string, skill:string, file:string |
| `plugin.prepareInstall` | 0 | 0 | id!:pattern |
| `plugin.readNotes` | 0 | 0 | id:string, name:string |
| `plugin.remove` | 0 | 0 | id!:pattern |
| `plugin.removeImprovement` | 0 | 0 | id!:pattern, file!:string |
| `plugin.saveImprovement` | 0 | 0 | id!:pattern, file!:string, content!:string, expectedUpstream:string |
| `plugin.saveNotes` | 0 | 0 | id!:pattern, content!:string |
| `plugin.searchLocal` | 0 | 0 | query:string, offset:integer, limit:integer |
| `recording.open` | 0 | 0 | reference!:pattern |
| `recording.prepareReview` | 0 | 0 | reference!:pattern |
| `schedule.background` | 0 | 0 | keepRunning!:boolean, startAtLogin!:boolean |
| `schedule.list` | 0 | 0 | offset:integer, limit:integer |
| `schedule.pin` | 0 | 0 | id!:string, pinned!:boolean |
| `schedule.propose` | 0 | 0 | name!:string, timing!:union, timezone!:string, enabled!:boolean, catchUp!:boolean, job!:union, delivery:union, severity:enum, limits!:nested |
| `schedule.retryDelivery` | 0 | 0 | id!:uuid |
| `schedule.setPaused` | 0 | 0 | id!:uuid, paused!:boolean |
| `secrets.requestCredential` | 0 | 0 | provider!:pattern / pluginId!:pattern, target!:pattern / mcpId!:pattern / label!:string / target!:pattern |
| `security.inspect` | 0 | 0 | content!:string |
| `sheet.add_sheet` | 0 | 0 | name!:pattern, id:uuid, node:pattern, officeId:uuid, revision!:integer |
| `sheet.duplicate` | 0 | 0 | id:uuid, officeId:uuid, revision!:integer |
| `sheet.format` | 0 | 0 | sheet:pattern, range:union, format!:enum, currency:enum, id:uuid, node:pattern, officeId:uuid, revision!:integer |
| `sheet.inspect` | 0 | 0 | reference!:pattern, sheet:string |
| `sheet.query` | 0 | 0 | reference!:pattern, sheet:string, sql!:string |
| `sheet.recalc` | 0 | 0 | id:uuid, node:pattern, officeId:uuid, revision!:integer |
| `sheet.rename` | 0 | 0 | id:uuid, officeId:uuid, revision!:integer, title!:string |
| `sheet.saveResult` | 0 | 0 | reference!:pattern, sheet:string, sql!:string, name!:string |
| `sheet.setRange` | 0 | 0 | id!:uuid, edits!:nested |
| `sheet.trash` | 0 | 0 | id:uuid, officeId:uuid, revision!:integer, trashed!:boolean |
| `skill.catalog` | 0 | 0 | source!:pattern, query:string |
| `skill.fileRead` | 0 | 0 | path!:string |
| `skill.fileWrite` | 0 | 0 | path!:string, content!:string |
| `skill.import` | 0 | 0 | source!:pattern, skill!:pattern |
| `skill.read` | 0 | 0 | name!:pattern |
| `skill.search` | 0 | 0 | query:string, limit:integer |
| `skill.terminal` | 0 | 0 | command!:pattern, arguments:nested |
| `stickies.delete` | 0 | 0 | id!:uuid |
| `stickies.list` | 0 | 0 | query:string, id:uuid, offset:integer |
| `stickies.move` | 0 | 0 | id!:uuid, position!:integer |
| `stickies.unpin` | 0 | 0 | id!:uuid |
| `stickies.update` | 0 | 0 | id!:uuid, text:string, revision:integer, color:enum |
| `task.answers` | 0 | 0 | typeId!:pattern |
| `task.approveDraft` | 0 | 0 | id!:uuid |
| `task.log` | 0 | 0 | id!:uuid, message!:string, evidence:string |
| `task.references` | 0 | 0 | typeId:pattern, query:string, kind:enum, offset:integer, limit:integer |
| `task.saveDraft` | 0 | 0 | id!:uuid, kind!:string, content!:string, fileRef:string |
| `task.saveReference` | 0 | 0 | object or conditional schema; see describe |
| `task.siteNotes` | 0 | 0 | typeId!:pattern, domain!:pattern |
| `taskRun.review` | 0 | 0 | object or conditional schema; see describe |
| `template.install` | 0 | 0 | contribution!:pattern |
| `trash.setRetention` | 0 | 0 | days!:union |
| `video.generate` | 0 | 0 | object or conditional schema; see describe |
| `view.catalog` | 0 | 0 | component:string |
| `view.delete` | 0 | 0 | id!:uuid, revision!:integer |
| `view.inspect` | 0 | 0 | id!:uuid, revision!:integer, timeZone:string, sampleOffset:integer |
| `view.list` | 0 | 0 | trashed:boolean |
| `view.templateUpgrade` | 0 | 0 | id!:uuid, revision!:integer, apply!:boolean, keepEdits:boolean, digest:sha256_hex |
| `view.undo` | 0 | 0 | id!:uuid, revision!:integer |
| `view.update` | 0 | 0 | id:uuid, revision!:integer, route:pattern, patches!:nested |
| `visualization.change` | 0 | 0 | object or conditional schema; see describe |
| `watch.delete` | 0 | 0 | id!:uuid |
| `watch.update` | 0 | 0 | url:uri, fallbackUrls:nested, keywords:nested, everyMinutes:enum, top:integer, name:string, severity:enum, id!:uuid |
| `web.fetch` | 0 | 0 | url!:uri |
| `workspace.setup.engines` | 0 | 0 | engineId:enum |

</details>

## Verification and remaining work

- **Revision and scope.** Before: clean requested checkout `1e222d1fbdb32cfc56bbb064298673a6534be706`, also the remote branch tip at start. Comparison base: `42633c47cb54a00831c71559c30eb866fd393338`. After: this report only. No app, Jini, test baseline, lockfile or guard changes. No installs into owner data, demo-script runs, eval runs, journeys, headed runs, or Mac commands.
- **Replays.** Ran source-level deterministic assertions via Node 24 with `--conditions=@difm/source --import tsx`, using the real turn projection, plan, memory and redaction code. The same navigation event was observed by an already-attached follower and skipped on late attach (1 vs 0). Fresh Claude/Codex had workspace and generic plugin pointer, resumed Codex had workspace in the prompt without that pointer. Neither fresh fixture plan injected the workflows file. Production-style source scrub kept the synthetic UUID valid, trace scrub invalidated it, and a matched Memory preference had no ID. The fixture used no provider calls. For the live MCP checks, used the repo's headless synthetic Claude fixture with its isolated loopback profile. Started a normal synthetic turn, called `catalog()`, then requested `describe_command` for each available ID in chunks of 65 per turn. Also checked malformed navigation and memory payloads, a get-batch and write-through-get refusal, a live page context read, Calendar schema masking and browser pin refusal. Invalid navigation did not start an effect but Activity labeled it completed. The sticky readback stayed unpinned.
- **Required gates.** `DIFM_GUARD_BASE=42633c47 pnpm run gates` and `pnpm run guards:fixtures` both exited 0 with Node 24.22.3 and pinned pnpm 10.33.2. Parity checked 695 routes/IPC actions with 0 classification errors, the allowlist stayed 0 → 0, and the error guard counts stayed 183/13/52 → 183/13/52. Storage sites/schema entries/raw transactions/raw statements stayed 52/108/0/0 → 52/108/0/0. Playbook checked 538 fixture names. Negative fixtures confirmed the expected violations and validated the 30 demo-case definitions without launching an eval. The initial managed pnpm setup needed a workspace-local store and a Corepack shim for the pinned version. No setup artifacts were staged.
- **Still open.** The raw Dec 8 real-engine Inbox traces are not checked in. Retain typed issue/decision and surface lifecycle logs on a future exact-revision real run before assigning the zero-card cases to a single layer. Verify native Stickies and actual provider-specific system context separately. Do not treat the synthetic trace incidence or literal scenario coverage as a model-quality score.
