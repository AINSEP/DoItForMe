# Hermes Agent architecture for DIFM

Source snapshot: Nous Research Hermes Agent at `64a0dbbceddb39f81e54f01cc83b48d403b40274`.
Paths and line numbers refer to the local Hermes checkout unless prefixed with `DIFM/` or `Jini/`.
This is a static reading of the source, scoped `AGENTS.md` files, and the documentation in `website/docs/`.
Where the code and docs differ, this outline follows the checkout.
An **UNVERIFIED** label marks a runtime claim, external implementation, or schema that the checkout could not establish.

Read [What people love about Hermes](hermes-what-people-love.md) for product evidence and [the code walkthrough](hermes-code-walkthrough.md) for ten worked examples.
This document connects those examples to ownership, process boundaries, extension contracts, and storage.
DIFM runs Electron and TypeScript on Jini. Its interactive engines are Claude Code, Codex, and opencode.
Hermes is an architecture reference for DIFM.

## 1. Big picture

Hermes is a Python agent runtime with several ways to admit a turn.
The surfaces share the agent and tools, but differ in which process owns the turn, how it streams, and how it delivers the result.
The long-lived runtime also supports work that starts with a clock or a task claim.

```text
  Terminal, classic      Terminal, Ink                Browser          Electron main/preload
  hermes chat / -q       hermes --tui                 dashboard                |
           |                 |                            |             typed machine IPC
           v                 v                            v                    |
    Python HermesCLI    Node/Ink ui-tui            FastAPI dashboard      React renderer
           |                 |                     /api/pty | /api/*          |
           |                 | JSON-RPC                   PTY                 | REST + ticketed
           |                 | stdio or WebSocket           |                 | JSON-RPC WS
           |                 |                     Node/Ink TUI               |
           |                 |                              |                 |
           |                 v                              v                 v
           |         Python stdio sidecar       RPC to owner, sidecar, or  canonical gateway
           |         or canonical gateway      dashboard transport path   local or remote
           |                 |                              |                 |
           |                 +------------------------------+-----------------+
           |                                                                |
           |         Messaging adapter -> ingress / authorization -> GatewayRunner
           |                                                                |
           |         Cron ticker -> claim -> script or fresh agent ----------+
           |         Kanban dispatch -> claim -> worker process -------------+
           |                                                                |
           +--------------------> AIAgent turn <----------------------------+
                                      |   ^
                       model request /|   | tool results
                             response/    |
                                    v     +--> tools -> local/sandbox/MCP/services
                              provider API
                                      |
                        canonical transcript + run metadata
                                      v
                       profile store and subsystem ledgers
```

- **Classic CLI.** The `hermes` entry goes through `hermes_cli/main.py`. The classic REPL uses `cli.py:HermesCLI`, Rich, and prompt_toolkit. One-shot query uses `hermes_cli/cli_single_query.py`. The agent normally lives in the Python CLI process.
- **TUI.** `ui-tui/` owns the React/Ink UI. The UI speaks JSON-RPC over stdio to the Python `tui_gateway/entry.py:main` sidecar or over WebSocket to an owner. `tui_gateway/server.py` and `methods_*.py` own the Python RPC seam.
- **Gateway.** `gateway/run.py:GatewayRunner` is a long-lived async runtime. It handles messaging, local/native session admissions, delivery, and coordination with background workers. A gateway can start without messaging adapters. A multiplexing gateway can serve multiple profile homes.
- **Desktop.** `apps/desktop/electron/` owns processes and native APIs. `apps/desktop/src/` owns the React renderer. The current native path uses `gateway ensure` to find or start `hermes gateway run` and connects with a scoped ticket. An attached remote or multiplexed owner can serve the same renderer. Disconnecting the viewer leaves the owner serving work. Compatibility paths depend on capabilities.
- **Web dashboard.** `hermes dashboard` serves a browser SPA and APIs via FastAPI. Its `/chat` page embeds a real Ink TUI through xterm.js and a PTY. The PTY can speak back to an owner over WebSocket. Other dashboard pages use REST and shared RPC where applicable.
- **Headless serve.** `hermes serve` exposes API and RPC compatibility surfaces without the SPA. A canonical gateway can mount the same API, including Webapp routes. Read `web/AGENTS.md` for the role split and `apps/desktop/src/AGENTS.md` for current Desktop ownership.
- **Cron.** The default ticker is attached to a long-lived owner. A job can run a script by itself or launch a fresh agent. Managed scheduling can hand admission to an external scheduler. The canonical gateway has precedence over an eligible Desktop/serve fallback ticker.
- **Kanban.** Dispatch claims durable tasks and starts workers. The task, worker attempt, and conversation have distinct identities.
- **Other entrances.** ACP provides a JSON-RPC-facing IDE adapter. The optional OpenAI-compatible HTTP server supports Responses and runs. Python callers can instantiate the agent. The batch runner produces trajectories.

Read `website/docs/developer-guide/{architecture,cli-internals,gateway-internals,gateway-local-sessions,multiplexing-gateway,acp-internals}.md`.
The root `AGENTS.md` is the reading router. Its local counterparts describe invariants and ownership.

## 2. Repository map

**Start** marks directories or files to read in the first week.
**Next** marks the next layer for DIFM architecture work.

### Top-level directories

| Directory | Ownership |
|---|---|
| `.git/` | Local Git metadata. |
| `.github/` | CI, release and catalog workflows, templates, and repository automation. |
| `acp_adapter/` | **Next.** Agent Client Protocol server and IDE session, permissions, and event translation. |
| `agent/` | **Start.** Turn phases, prompt, transports, context, memory orchestration, and agent-side lifecycle. |
| `apps/` | **Start.** Electron Desktop, shared TypeScript gateway contracts, and bootstrap installer. |
| `assets/` | Branding and reusable project media. |
| `contributors/` | Contributor-facing repository materials. |
| `cron/` | **Start.** Durable schedules, ownership, execution, and delivery. |
| `docker/` | Container entrypoints, build helpers, and sandbox images. |
| `evals/` | **Next.** Focused behavioral, wire, performance, and regression probes. |
| `gateway/` | **Start.** Long-lived agent ownership, messaging, routing, runtime admissions, and delivery. |
| `hermes_agent/` | Python package namespace and compatibility surface. |
| `hermes_cli/` | **Start.** Commands, config, profiles, runtime selection, plugin lifecycle, and HTTP routes. |
| `hermes_platform/` | Machine facts and runtime resource discovery. |
| `locales/` | Shared and surface-specific translation catalogs. |
| `nix/` | Nix packaging, modules, and build/deployment support. |
| `optional-mcps/` | Installable MCP configuration templates. |
| `optional-skills/` | First-party skills available through explicit install. |
| `persistence/` | **Start.** Storage contracts, SQLite implementation, and recovery. |
| `plugin-catalog/` | **Next.** Reviewed, commit-pinned install metadata and removal records. |
| `plugins/` | **Start.** In-tree integrations, provider families, and plugin helpers. |
| `pm/` | Dependency resolution, environment assembly, and managed package workflows. |
| `providers/` | **Next.** Lazy registry and model provider profile contracts. |
| `scripts/` | Build, packaging, test, release, CI, and maintenance tooling. |
| `session_rules/` | Pure session and hosted-room state rules shared by storage and runtime. |
| `skills/` | **Next.** Bundled SKILL.md trees and their authoring conventions. |
| `tests/` | Python tests organized by subsystem and end-to-end behavior. |
| `tests-js/` | Cross-workspace JavaScript tests and fixtures. |
| `tools/` | **Start.** Tool registry, tool implementations, and execution backends. |
| `tui_gateway/` | **Next.** Python JSON-RPC dispatch, session records, watchers, and TUI/desktop transport support. |
| `ui-tui/` | Ink terminal UI, input, layout, and wire client integration. |
| `utils/` | Reusable Python utility helpers. |
| `web/` | **Next.** Vite/React dashboard SPA, xterm, and browser plugin SDK. |
| `website/` | **Start.** Docusaurus docs, generated reference surfaces, and public catalog publication. |

### Top-level files and entry points

| File | Ownership |
|---|---|
| `AGENTS.md` | **Start.** Scope routing, repo shape, and cross-cutting contributor rules. |
| `README.md` | Product orientation, startup surfaces, and links to documentation. |
| `README.es.md` | Spanish README. |
| `README.ur-pk.md` | Urdu README. |
| `README.zh-CN.md` | Simplified Chinese README. |
| `CONTRIBUTING.md` | Contribution, environment, and project workflow reference. |
| `CONTRIBUTING.es.md` | Spanish contribution guide. |
| `SECURITY.md` | Threat model, security controls, and disclosure process. |
| `SECURITY.es.md` | Spanish security guide. |
| `LICENSE` | Repository license. |
| `SOUL.md` | Checkout persona and example identity context. |
| `hermes` | Thin source-tree launcher. |
| `pyproject.toml` | Python build, dependencies, optional packages, and command entry points. |
| `package.json` | Root JavaScript workspace commands and metadata. |
| `pnpm-workspace.yaml` | JS package membership, catalogs, and dependency constraints. |
| `pnpm-lock.yaml` | Resolved JS dependency graph. |
| `uv.lock` | Resolved Python dependency graph. |
| `cli.py` | **Start.** Classic CLI facade and shared entry helpers. |
| `run_agent.py` | **Start.** Public `AIAgent` facade, mixins, and runtime integration. |
| `model_tools.py` | **Start.** Model-facing schema resolution, hooks, guards, and dispatch. |
| `toolsets.py` | **Start.** Core tool groups, expansion, and platform presets. |
| `toolset_distributions.py` | Distribution-oriented toolset membership and policy. |
| `persistence_assembly.py` | **Start.** Opens and assembles scoped reader/writer stores. |
| `hermes_state.py` | Compatibility session DB facade over SQLite storage components. |
| `hermes_state_common.py` | Shared session-state errors, constants, and compatibility helpers. |
| `hermes_state_loop_guard.py` | Guards unsafe state calls on runtime loops. |
| `hermes_state_registry.py` | Connection/store tracking for state DB coordination. |
| `sqlite_support.py` | **Next.** Connection, journal mode, migration, and operational safeguards. |
| `storage_errors.py` | Storage error classification and reporting support. |
| `storage_limits.py` | Shared retained-storage limits. |
| `storage_user_copy.py` | User-facing explanations for storage failures. |
| `hermes_constants.py` | **Start.** Home resolution, scoped paths, managed roots, and shared constants. |
| `hermes_scope.py` | Profile/scope resolution and boundaries shared by hosts. |
| `hermes_yaml.py` | Common YAML processing helpers. |
| `hermes_time.py` | Shared time handling. |
| `hermes_logging.py` | Logging configuration and redaction integration. |
| `hermes_bootstrap.py` | Early interpreter, platform, and stdio setup. |
| `hermes_startup_watchdog.py` | Startup timeout and diagnostic support. |
| `hermes_dir_acl.py` | Local directory access and permission handling. |
| `hermes_constants_scratch.py` | Scratch artifact in this checkout. Production use **UNVERIFIED**. |
| `hermes_constants_scratch_detach.py` | Scratch artifact in this checkout. Production use **UNVERIFIED**. |
| `hermes_constants_scratch_stuck.py` | Scratch artifact in this checkout. Production use **UNVERIFIED**. |
| `lineage_adoption.py` | Helpers for reconciling session lineage across owners. |
| `process_identity.py` | Process identity checks for ownership and recovery. |
| `registration_lifecycle.py` | Common registration and teardown primitives. |
| `session_keys.py` | Session key conventions shared across layers. |
| `session_rescue.py` | Compatibility entry for session rescue operations. |
| `session_retention.py` | Session retention and pruning policy. |
| `batch_runner.py` | Batch prompt execution and trajectory emission. |
| `trajectory_compressor.py` | Offline compaction and analysis of saved trajectories. |
| `.env.example` | Examples for credentials and environment overrides. |
| `cli-config.yaml.example` | Annotated configuration example. |
| `Dockerfile` | Hermes container build stages and runtime. |
| `docker-compose.yml` | Container service and volume declarations. |
| `docker-compose.windows.yml` | Windows-oriented compose overrides. |
| `flake.nix` | Nix entry point and exported packages. |
| `flake.lock` | Pinned Nix inputs. |
| `activate` | Bash-style environment activation. |
| `activate.fish` | Fish activation. |
| `activate.ps1` | PowerShell activation. |
| `setup-hermes.sh` | POSIX setup entry. |
| `setup-hermes.ps1` | PowerShell setup entry. |
| `setup.py` | Python packaging build glue. |
| `justfile` | Developer task shortcuts. |
| `lefthook.yml` | Git hooks. |
| `ruff.toml` | Python lint settings. |
| `eslint.config.shared.mjs` | Shared JavaScript lint settings. |
| `.coderabbit.yaml` | Automated review configuration. |
| `.dockerignore` | Docker build context exclusions. |
| `.envrc` | direnv environment activation. |
| `.gitattributes` | Git file attributes and normalization. |
| `.gitignore` | Git exclusions. |
| `.hadolint.yaml` | Dockerfile lint settings. |
| `.mailmap` | Author identity normalization. |
| `.npmrc` | JS package manager policy. |
| `.nvmrc` | Node version pin. |
| `.prettierignore` | Format exclusions. |
| `.prettierrc` | Formatter configuration. |
| `.python-version` | Python version pin. |

## 3. The agent loop

### Admission and inputs

1. **Accept input at a surface.** The classic CLI uses `hermes_cli/cli_chat_turn_mixin.py:204 chat`. Gateway messaging starts with `gateway/run_inbound.py:1373 _handle_message`. The gateway normalizes an adapter event, checks sender policy, then resolves a conversation. Native RPC or the TUI has its own admission and session lookup before reaching the same agent facade. The TUI sidecar's `prompt.submit` is in `tui_gateway/methods_prompt.py:856`.
2. **Find or construct the agent.** `run_agent.py:215 AIAgent` assembles mixins and uses `agent/agent_init.py:2042 init_agent`. Inputs include provider mode, model, selected tools, session metadata, callbacks, and storage. Gateway routing is separate from this construction. See `gateway/run_turn.py:189 _handle_message_with_agent` and `tui_gateway/agent_factory.py`.
3. **Lease and bind the turn.** `agent/turn_facade.py:41 run_conversation` enters the per-session turn lease. `agent/conversation_loop.py:1820 run_conversation` owns transient route lifetime and outer cleanup. `agent/turn_context.py:629 _bind_turn_identity` binds identity and scope before model or tool work.
4. **Restore history and the prompt.** `agent/conversation_loop.py:822 _restore_or_build_system_prompt` restores compatible persisted context or builds it. Persisted tool snapshots can also be restored. `agent/turn_context.py:771 _hydrate_from_history` attaches prior history and compressor state.
5. **Assemble the static prompt.** `agent/system_prompt.py:770 build_system_prompt_parts` builds stable, context, and volatile tiers. Stable carries identity, operating guidance, and pinned skills. Context carries caller instructions, project context and workspace-dependent guidance. The volatile tail carries the skill index, memory, profile, session timestamp, plugin sections, and environment hints. These tiers describe cache placement within a prompt snapshot.
6. **Read context files within bounds.** `agent/prompt_builder.py:1523 load_soul_md` handles persona. `agent/prompt_builder.py:1688 discover_context_files` and `:1770 build_context_files_prompt` handle the workspace sources, including `HERMES.md`, `AGENTS.md`, `CLAUDE.md`, and `.cursorrules`. Project discovery is anchored to the working directory with suppression, size, read, and scanning controls. `agent/subdirectory_hints.py:148 SubdirectoryHintTracker` can append a discovered hint to a tool result when the run enters a subdirectory.
7. **Prepare this user's turn.** `agent/turn_context.py:1205 build_turn_context` stages the input, merges per-turn notes, performs pre-LLM hooks and memory recall, prepares boundary data, and coordinates preparation and persistence. API-only context can travel in a sidecar so its placement is independent of the user's visible message. A blocked prompt can be withheld. See `:912 _collect_pre_llm_call_context`, `:1065 _memory_turn_start_and_prefetch`, and `:1188 _persist_turn_start`.

### Model and tools

8. **Prepare the next request.** `agent/conversation_loop.py:1657 _run_conversation_turn` holds the loop state. Iteration phases prepare the working context and run a preflight gate. `agent/turn_request_assembly.py:133 assemble_api_request` and `agent/turn_context.py:1445 build_api_messages` build the API projection. Request-time guidance and cache markers can differ from persisted history. Context pressure can compact or defer before a call.
9. **Call the provider.** `hermes_cli/runtime_provider.py:1236 resolve_runtime_provider` chooses runtime credentials, endpoint, and API mode. `agent/conversation_loop.py:1588 _run_api_retry_loop` handles the call/retry loop. `agent/transports/` normalizes provider-specific request and response shapes. The eligible Codex app-server route has its own path at `agent/conversation_loop.py:1639 _codex_app_server_turn`. Streaming and output callbacks are projected to the surface.
10. **Normalize the model response.** `agent/turn_response_intake.py:170 normalize_model_response` produces data for the next phase. The loop tracks finish reason, usage, and request ID. Provider errors can trigger retry, credential rotation, compaction, or eligible fallback. The execution budget bounds the loop.
11. **Execute a tool round.** The loop selects `agent/turn_tool_round.py:50 run_tool_round` for tool calls. `agent/tool_executor.py` normalizes names and arguments, checks the turn's allowed surface, and coordinates callbacks, middleware, and sequencing. `agent/inline_tool_executors.py` handles tools requiring agent state. `model_tools.py:918 handle_function_call` dispatches registry tools through `tools/registry.py:1079 dispatch`. Mutating filesystem calls can take checkpoints. Independent calls can be grouped where policy allows.
12. **Authorize at the effect boundary.** `agent/tool_executor.py:687 _dispatch_authorized_once` and `model_tools.py:804 _pre_dispatch_guards` are execution gates. `tools/approval.py:1421 check_all_command_guards` applies command guards, and `:1391 request_tool_approval` supports other gated tools. `tools/approval.py:208 resolve_gateway_approval_card` binds a UI decision to a pending request. A denied tool returns an outcome to the loop. See [the approval walkthrough](hermes-code-walkthrough.md#3-approval-for-an-external-action).
13. **Append results and iterate.** Tool results carry the corresponding tool-call ID. The executor publishes progress/results and flushes at durability boundaries. The next request gets the new tool rows and eligible injected context. A text round goes through `agent/turn_final_response.py:106 finish_text_response` and can trigger final-output or verification hooks before completion.

### Exit and follow-up

14. **Finalize the transcript.** `agent/turn_finalizer.py:649 finalize_turn` closes pending tool sequences, removes synthetic scaffolding, records usage and trajectory where enabled, and persists the assistant tail. Interruption and a missing final response are explicit outcomes. `agent/conversation_loop.py:1934 _close_durable_failed_turn` closes failed durable boundaries.
15. **Return structured output.** The result carries messages, final response, completion/interruption metadata, and counters. `agent/turn_context.py:376 export_current_turn_boundary` exports the current turn fence. The surface decides delivery and presentation. Hooks can transform visible output under an explicit hold contract. See `agent/turn_finalizer.py:579 settle_held_final`.
16. **Sync and review.** `agent/turn_finalizer.py:621 _mirror_turn_to_memory` syncs eligible external memory and requests background review if due. `agent/background_review.py:1460 spawn_background_review_thread` runs a detached fork with a bounded snapshot. The whitelist at `:1212 _review_tool_whitelist` limits its effect surface. Fresh interactive work can cancel the prior review. See [the review walkthrough](hermes-code-walkthrough.md#4-learn-from-a-completed-task).
17. **Apply workflow policy outside the loop.** Gateway goal evaluation can schedule a separate turn. Cron and Kanban settle their own attempts. Session-end cleanup belongs to the owner. See `gateway/run_goals.py:346`, `cron/scheduler.py:2745 run_one_job`, and Section 4.

Read `website/docs/developer-guide/{agent-loop,prompt-assembly,context-compression-and-caching,middleware,observer-hooks}.md`.
Read `agent/AGENTS.md` for append-only context and prompt-cache invariants.

### Prompt and history boundaries to keep straight

- The project-context types are ordered. The first type with meaningful content wins. The order is `.hermes.md` or `HERMES.md`, the `AGENTS.md` chain, `CLAUDE.md`, then Cursor rules.
- The Hermes file lookup walks up to the Git root. The AGENTS lookup walks from the Git root down to the working directory.
- Each directory in that chain chooses the first nonempty candidate among `AGENTS.override.md`, `AGENTS.md`, and `agents.md`. See `agent/prompt_builder.py:1633 _agents_md_candidates`.
- Claude and Cursor project rules use the active working directory. Cursor discovery includes `.cursor/rules/*.mdc`. The profile persona has its own loader.
- A resumed session can resolve an interned prompt body and ordered tool definitions. An updated tool registry can affect later eligibility even while a turn retains a pinned description.
- `agent/context_engine.py:60 ContextEngine` is the extension contract for context selection, pruning, compaction, and lifecycle notification.
- The default `agent/context_compressor.py:2055 ContextCompressor` handles context pressure and summarization. The turn works from a projected context. The transcript and lineage remain available to storage consumers.
- The final response object can differ from a raw assistant row when a display transform applies. The surface uses the result metadata to settle presentation and delivery.

## 4. Subsystems

### 4.1 Tools and toolsets

**Purpose.** Give the model a session-specific set of typed operations.
Keep availability, presentation, authorization, and execution at distinct seams.

**Key implementation.**

- `tools/registry.py:121 discover_builtin_tools` finds modules that self-register. Package entry is `tool.py` in a package with `__init__.py`.
- `tools/registry.py:843 register` records the name, toolset, schema, handler, availability check, and execution metadata. `:1019 get_definitions` produces model definitions.
- `toolsets.py` expands named groups and supplies platform presets. `model_tools.py:225 get_tool_definitions` resolves the selected, available tools.
- `agent/tool_executor.py` runs each round. `agent/inline_tool_executors.py` serves agent-owned tools including todo and memory.
- `tools/terminal_tool.py`, `tools/file_tools.py`, `tools/browser_use_cli.py`, and `tools/delegate_tool.py` are useful examples with different lifetimes.
- `tools/process_registry.py` owns background process state, completion, and heartbeat events.

**Stored data.**

- Tool definitions are Python data. `state.db.sessions.tool_names` can pin a session's tool names and compatible snapshots through `tools/mcp_tool_agent.py:217 persist_agent_tool_names`. Call and result messages use `messages`.
- `config.yaml` has platform tool enable/disable settings and backend-specific sections.
- Background process metadata can be carried in `processes.json` and durable session/delegation state. Child PIDs and sockets are runtime resources.
- Standalone plugins and MCP servers contribute to the same definition plane. Their registration is runtime state. See 4.7–4.8 for installation records.

**Extension and decisions.**

- A native plugin calls `ctx.register_tool` with its schema and handler. Its toolset can be surfaced without a core edit.
- Provider-specific middleware and pre/post hooks act around dispatch. The in-process agent-scoped executor table is a separate seam.
- Scope tool exposure per session. A globally available module can still be excluded from a given turn.
- Freeze the useful tool surface during a session for prompt stability. Explicit refresh and policy-sanctioned updates can change it at known boundaries.
- Keep ordering and parallel eligibility explicit. Shared resources and human approvals can constrain concurrency.

Read `tools/AGENTS.md` and `website/docs/developer-guide/{tools-runtime,adding-tools,middleware,subagent-lifecycle-api}.md`.

### 4.2 Skills

**Purpose.** Make procedures discoverable and editable as files.
Give the model a compact catalog and load a procedure when it is relevant.

**Key implementation.**

- `skills/` is bundled. `optional-skills/` is an explicitly installable official tree.
- `tools/skills_sync.py` syncs bundles and records provenance. `tools/skills_tool.py:219 skill_search_dirs` resolves skill roots.
- `agent/prompt_builder.py:1242 build_skills_system_prompt` produces the catalog. `tools/skills_tool.py:634 skill_view` opens one skill or its supporting material.
- `agent/skill_commands.py` turns explicit skill selection into a user-message invocation. `agent/skill_bundles.py` handles named groups of procedures.
- `tools/skill_manager_tool.py:791 skill_manage` creates, edits, patches, or removes permitted skills. The same path serves interactive and background writes. See `:694 _apply_skill_write_gate` and `:719 apply_skill_pending`.
- `agent/skills_index_delta.py` stages changes for an existing session. `agent/curator.py:run_curator_review` manages lifecycle. `agent/curator_backup.py:snapshot_skills` preserves recoverable copies.

**Stored data.**

- A directory contains `SKILL.md` with YAML frontmatter and Markdown instructions. `name` and `description` are the core catalog fields.
- Supporting files can sit in `references/`, `templates/`, `scripts/`, and other directories under the skill root.
- Supported metadata includes `metadata.hermes` settings such as tags, related skills, and config requirements. The loader also uses platform and availability hints where declared.
- The active profile holds `skills/`, `.bundled_manifest`, `.usage.json`, `.curator_state`, and `.archive/`. See the file inventory in Section 5.
- User-authored and installed procedures can have different provenance and lifecycle policy.

**Extension and decisions.**

- Bundled, installed, plugin-provided, and configured extra roots can supply skills. Plugin skills use namespaced identities.
- The index and body have separate loading costs. A skill can reference one resource without injecting the entire directory.
- A due review can propose or apply a skill through the same manager and write gate. Policy determines the effect.
- The curator checks age, use, source, and pinning. Archive and backup retain an undo path.
- Keep human-facing slash invocation distinct from automatic skill discovery. A skill is a resource with provenance, scope, and a revision.

Read `skills/AGENTS.md`, `website/docs/developer-guide/creating-skills.md`, and [the learning walkthrough](hermes-code-walkthrough.md#4-learn-from-a-completed-task).

### 4.3 Memory

**Purpose.** Retain short facts and preferences across sessions.
Offer richer recall through optional provider integrations and transcript search.

**Key implementation.**

- `tools/memory_tool_store.py:177 MemoryStore` owns the core Markdown stores. `:223 load_from_disk` reads them. `:655 format_for_system_prompt` renders the bounded prompt section.
- `tools/memory_tool.py:84 _gate_or_stage` validates or stages edits. `:353 apply_memory_pending` applies an approved operation against current contents.
- `agent/system_prompt.py:548 _memory_parts` inserts the session snapshot.
- `agent/memory_provider.py:84 MemoryProvider` defines the provider lifecycle. `agent/memory_manager.py:387 prefetch_all` and `:486 sync_all` implement core orchestration, alongside initialization and shutdown.
- `plugins/memory/__init__.py` discovers providers. `tools/session_search_tool.py:980 session_search` is a separate entry for historical search.

**Stored data.**

- Profile-local `memories/MEMORY.md` stores operational facts. `memories/USER.md` stores information about the user.
- The store uses text entries with a delimiter and per-target size limits. The prompt uses a bounded snapshot.
- Provider settings live under the memory config and provider-specific settings. The provider owns its remote service or local state.
- Session recall reads the conversation store and FTS. Its source data remains in `state.db.messages`.
- The external `hermes-memory-store` can use `memory_store.db`. Exact external SQLite DDL is **UNVERIFIED**. See 5.9.

**Extension and decisions.**

- A provider implements the ABC and is selected by configured identity. Its setup command can be exposed when active.
- Provider discovery is bundled-first for that family. Other families can use different precedence.
- Prefetch and sync are lifecycle operations. Scope follows the profile into workers.
- Core facts, provider recall, and chat recall have different write and retention policies.
- Review may be deferred and cancelled. Short inspectable notes are a suitable first adoption for DIFM.

Read `agent/AGENTS.md` and `website/docs/developer-guide/memory-provider-plugin.md`. See [the curated facts walkthrough](hermes-code-walkthrough.md#5-curated-facts-without-bloated-prompts).

### 4.4 Sessions and persistence

**Purpose.** Keep a durable conversation, a routing identity, and recoverable execution state across process and surface changes.

**Key implementation.**

- `persistence_assembly.py:204 open_persistence` and `:227 open_persistence_reader` open the profile-scoped store behind contracts.
- `hermes_state.py` is the compatibility facade. `persistence/sqlite/` holds implementations for conversation storage, gateway state, and maintenance.
- `persistence/sqlite/_schema_ddl.py:74` declares schema version 33. The main DDL starts at line 117.
- `gateway/session.py:826 SessionStore` handles gateway session lookup. `gateway/session_persistence.py` and `gateway/session_transcript.py` handle writes and transcript access.
- `persistence/sqlite/conversation/_store/search.py:675 search_messages` queries the indexes. `tools/session_search_tool.py` and `hermes_cli/web_routers/sessions.py` expose different projections.
- `agent/turn_facade_lease.py` and gateway admission records fence competing owners.

**Stored data.**

- `state.db` stores session and message rows, prompt hashes, model usage, turn leases, route bindings, admissions, receipts, and delegated work. See 5.1–5.3.
- Parent relations distinguish compression/reset lineage from branching. A UI can project a lineage without flattening every branch into one chat.
- `messages_fts` and `messages_fts_trigram` are derived FTS5 indexes. The DDL defines external-content views and maintenance triggers.
- `sessions.json` is a legacy routing mirror. Some surfaces also emit JSONL diagnostic or compatibility records.
- WAL files are part of the open SQLite store when WAL is active. Journal fallback and recovery are handled centrally.

**Extension and decisions.**

- Use scoped reader/writer contracts for persistence consumers. Add a query or projection behind the store boundary.
- Keep the original message ID for any search snippet. Rebuild derived indexes from source rows.
- Scope FTS before projecting results. Explicit tool-output search can take a different, bounded path.
- Use leases and generation checks for writes. A session ID by itself does not prove ownership.
- The docs describe persisted prompt restoration, degraded search, and database recovery as related but distinct concerns.

Read `website/docs/developer-guide/{session-storage,state-db-recovery,gateway-session-lifecycle}.md`. See [the chat recall walkthrough](hermes-code-walkthrough.md#7-recall-and-search-over-chat-history).

### 4.5 Cron and scheduling

**Purpose.** Run periodic and one-shot work with durable ownership, results, and delivery.
Support deterministic scripts as well as model-backed jobs.

**Key implementation.**

- `cron/jobs.py:1381 load_jobs`, `:1775 create_job`, and `:2693 claim_job_for_fire` own schedule records and occurrence claims.
- `gateway/run_bootstrap.py:453 _start_gateway_start_cron_and_housekeeping` starts the owner-side loop.
- `cron/scheduler_tick.py:33 tick` scans due work, accounts for recurring occurrences, and dispatches eligible claims.
- `cron/scheduler.py:2504 run_job` prepares the execution. `:2745 run_one_job` handles an admitted fire.
- `cron/scheduler_bookkeeping.py`, `cron/executions.py`, and `cron/incidents.py` record progress and outcomes.
- `cron/scheduler_delivery.py`, `cron/delivery_queue.py`, and `cron/delivery_outcome.py` hand off and settle delivery.
- `cron/scheduler_provider.py:136 CronScheduler` and `plugins/cron_providers/` define managed scheduling integration.

**Stored data.**

- `cron/jobs.json` contains the schedule payload, run pointers, delivery targets, and summaries.
- `cron/executions.db` contains execution rows and incidents. `cron/deliveries.db` holds a delivery queue and terminal tombstones. `cron/notepad.db` stores bounded job notes.
- `cron/output/` contains per-job Markdown artifacts. Ticker heartbeat and status files support owner selection and diagnostics.
- A model-backed job can create a fresh profile-scoped session. A script-only job can finish without model history.

**Extension and decisions.**

- Jobs can supply a prompt, skills, script, monitor, provider/model, working directory, toolset, and targets.
- Treat the schedule, a claimed occurrence, the run, and delivery as separate records. Occurrence fencing prevents duplicate work across owners.
- The delivery queue can preserve an unknown send when a sender dies mid-effect. A pending item is a different recovery case.
- The default ticker and managed trigger share a fire contract. Multiple surfaces can create or inspect the same job without owning the clock.
- The ticker binds a home, credential scope, and terminal scope for each profile it serves. Its claim identity includes the home.
- A headless tick can leave an agent job due when the necessary gateway is absent. A gateway already owning a profile has precedence over fallback ticking.
- Suppress background reviews for unattended cron when configured by the runtime.

Read `cron/AGENTS.md` and `website/docs/developer-guide/{cron-internals,chronos-managed-cron-contract}.md`. See [model-free scheduling](hermes-code-walkthrough.md#2-scheduled-model-free-job-discovery) and [delivery settlement](hermes-code-walkthrough.md#6-retry-delivery-without-rerunning-the-task).

### 4.6 Gateway and messaging platforms

**Purpose.** Host long-lived sessions and turn admissions for local clients and messaging platforms.
Translate each platform's identity, threads, attachments, and outbound behavior.

**Key implementation.**

- `gateway/run.py:3283 GatewayRunner` composes the runtime. `gateway/run_bootstrap.py:853 start_gateway` owns startup.
- `gateway/run_inbound.py:1373 _handle_message` handles ingress. `gateway/run.py:3675 _is_user_authorized_for_source` checks sender policy.
- `gateway/platform_registry.py:47 PlatformEntry` and `:222 PlatformRegistry` describe adapters and their traits. `gateway/platforms/base.py:1779 BasePlatformAdapter` defines shared adapter machinery.
- `gateway/session.py:SessionStore` resolves conversation keys. `gateway/run_turn.py:189 _handle_message_with_agent` continues admitted work.
- `gateway/pairing.py:336 PairingStore`, `:505 generate_code`, and `:530 approve_code` handle DM pairing.
- `gateway/delivery.py` and the platform adapter handle outbound sends. `gateway/run_api.py:252 start_gateway_api` opens the runtime API.

**Stored data.**

- Profile configuration, `.env` credentials, and profile pairing records define adapter setup.
- Pending and approved pairing JSON, rate state, and decline markers live under the pairing directory. Pending grants store a salted hash, timestamp, and user metadata.
- Route/generation records, durable admissions, delivery obligations, and some hosted-room state live in `state.db`.
- Discord has a separate reconnect ledger. The HTTP API has response and run-idempotency stores. See Section 5.

**Extension and decisions.**

- `ctx.register_platform` adds a platform entry/factory. Core ingress includes API and webhook paths. Messaging adapters also live under `plugins/platforms/`.
- Apply sender/channel rules before normal dispatch. Pairing is one grant path. Static allowlists, role or channel policy, and platform-specific rules still matter.
- `gateway/authz_mixin.py:855 _is_user_authorized` evaluates the scoped grants. It can consult platform allowlists, group rules, `GATEWAY_ALLOWED_USERS`, and explicit allow-all settings. Pairing is honored alongside the allowlist.
- `gateway/session_identity.py:resolve_identity` pins the receiving transport and runtime profile before a conversation key is derived. Restore carries transport provenance forward for delivery.
- Distinguish managed bot identity from a person or room. A profile scope is required in a multiplexed process.
- Use owner and token locks to avoid two processes consuming one bot identity. Treat busy and delivery guards as separate state.
- Keep control messages such as approval responses reachable during an active turn. They settle existing work.
- Adapters can publish progressive output or edit a streamed message under a common delivery contract.

Read `gateway/AGENTS.md` and `website/docs/developer-guide/{gateway-internals,adding-platform-adapters,multiplexing-gateway,gateway-local-sessions}.md`.

### 4.7 Plugins

**Purpose.** Extend tool, provider, configuration, platform, and UI surfaces with explicit identity and lifecycle.
Make installation and enablement inspectable.

**Key implementation and kinds.**

- `hermes_cli/plugins.py:272 PluginManager` discovers and gates general plugins. `hermes_cli/plugins_manifest.py:362 PluginManifest` holds parsed native metadata.
- `hermes_cli/plugins_loader.py:591 _load_plugin_scoped` selects the loader, opens a context, and stages or publishes registration. Load timeout and compatibility errors are tracked.
- Native manifest kinds include `standalone`, `backend`, `exclusive`, `platform`, and the model-provider special case. Their auto-load and enablement conditions differ.
- Native metadata covers `name, version, description, author, kind, requires_env, optional_env, provides_tools, provides_hooks, requires_hermes, capabilities`, and locale declarations. Manifest v2 adds fields such as `api_version, requires_plugins, python_dependencies, config_schema, emits, listens`.
- A native `plugin.yaml` often pairs with `__init__.py:register(ctx)`. A locale-only package can register from its manifest.
- The portable `plugin.json` path processes declarations at `hermes_cli/plugins_loader.py:768 _load_portable_plugin`. It registers validated skills and namespaced MCP servers. Desktop and dashboard contracts are described in Section 6.
- `hermes_cli/agent_plugins.py:230 _validate_manifest` expects the Agent Plugins v1 `$schema` and a valid `name`. Optional metadata includes `version, description, author, homepage, repository, license, keywords, extensions`. Skills and MCP files are loaded from the same scoped package.
- General discovery considers bundled, home, opt-in project, and package entry-point sources. The manager resolves winners and dependency order. Families with their own registry can bypass generic import.
- Safe mode skips general discovery. A forced pass can dispose stale registrations. The loader reports advisory native package dependencies without installing them.
- `hermes_cli/plugin_host.py`, `plugin_host_child.py`, and `plugin_host_wire.py` implement the optional per-profile hosted boundary. Remote registration is limited to supported surfaces.

**ABCs and provider seams.**

| Family | Contract or registry | Typical selection |
|---|---|---|
| Memory | `agent/memory_provider.py:MemoryProvider` | `memory.provider` and `plugins/memory/` discovery |
| Context | `agent/context_engine.py:ContextEngine` | Context engine selection and registered implementation |
| Model | `providers/__init__.py:ProviderProfile` and registry | Provider ID and route resolver |
| Terminal | `agent/terminal_env_provider.py:TerminalEnvironmentProvider` | Terminal backend selection |
| Browser | `agent/browser_provider.py:BrowserProvider`, `agent/browser_page_backend.py:BrowserPageBackend` | Browser/provider policy and page backend |
| Web search | `agent/web_search_provider.py:WebSearchProvider` | Search provider policy |
| Media | `agent/{image_gen,video_gen,tts,transcription}_provider.py` | Media-specific provider registries |
| Delegation | `agent/delegation_provider.py:DelegationProvider` | Named delegation backend and task route |
| Secret source | `agent/secret_sources/base.py:SecretSource` | Configured secret source |
| Config | `hermes_cli/config_backend.py:ConfigBackend` | File backend or remote-config integration |
| Gateway | `gateway/platform_registry.py:PlatformEntry` | Registered adapter and profile settings |
| Scheduler | `cron/scheduler_provider.py:136 CronScheduler` | Scheduler provider integration |
| Dashboard auth | `plugins/dashboard_auth/` and `ctx.register_dashboard_auth_provider` | Dashboard sign-in policy |

**Context surface.**

- `hermes_cli/plugins_context.py:282 register_tool`, `:496 register_cli_command`, and `:510 register_command` contribute runtime commands.
- `:808 register_hook` subscribes to lifecycle notifications. Examples include session start/end, pre/post tool, pre/post LLM, auxiliary calls, and other documented events.
- `:812 register_middleware` wraps supported execution seams. Hook payloads and mutation/veto rules are per hook.
- `:838 register_system_prompt_section`, `:718 register_auxiliary_task`, and `:765 register_locale` extend the prompt, auxiliary routing, and translation layers.
- `:75 get_config`, `:87 set_config`, `:92 state`, and `:186 llm` provide scoped host services.
- Messaging, MCP calls, subagents, current-turn metadata, redaction, custom events, and unload handlers have explicit context methods. See `:235 on_unload`, `:327 call_mcp`, and `:865 emit`.
- Capability declarations describe intent. Effective grants come from the host's policy and profile state. A loader exposing a service does not imply all operations are admitted.

**Stored data and catalog.**

- Installed packages live in `plugins/` under a home. Config maps include `plugins.enabled`, `plugins.disabled`, and `plugins.entries.<id>.{settings,granted_capabilities}`.
- `plugins/plugin_storage.py:27 plugin_data_dir` and `:37 plugin_db` give the plugin a durable namespace, typically `plugin-data/<name>/data.db`. Each plugin owns its table schema.
- `hermes_cli/plugins_state.py:134 PluginState` stores `ctx.state` values in a quota-bounded, atomic JSON file within the plugin's namespace.
- `hermes_cli/plugin_catalog.py:116 PluginCatalogEntry` describes catalog identity, repo, full commit SHA, maintainer, and presentation or capability metadata.
- `:646 load_catalog_live` integrates a published feed and local fallback. `plugin-catalog/removed.yaml` records removals when present in the catalog.
- Install provenance lives with the installed package. The install metadata records the resolved pin. Display version is human metadata.
- Native API compatibility is governed by the published allowlist in `hermes_cli/data/plugin_api.json`. Internal imports can move.

**Design.** Separate discovery, installation, enabling, registration, and admission. Track ownership on every contribution so disabling or failing to load can retract it. Keep the catalog, runtime contexts, and renderer extensions independently reviewable.

Read `plugins/AGENTS.md`, `website/docs/developer-guide/plugins/{index,public-api,catalog-submission,application-declarations}.md`, and [the plugin walkthrough](hermes-code-walkthrough.md#8-a-plugin-declares-what-it-can-do).

### 4.8 MCP client and serving

**Purpose.** Consume external tools and resources over MCP.
Also expose Hermes capabilities to outside MCP clients through a distinct server interface.

**Key implementation.**

- `tools/mcp_tool.py:397 MCPServerTask` and `tools/mcp_tool_transport.py:166 MCPServerTransportMixin` manage connections.
- `tools/mcp_tool_discovery.py:550 register_mcp_servers` and `:615 discover_mcp_tools` import tool definitions into the registry.
- `tools/mcp_tool_registration.py:532 register_connected_into_current_scope` publishes scoped tools.
- `tools/mcp_tool_handlers.py:190 _trust_gate_check` applies profile/server policy. `:859 _make_tool_handler` builds dispatch functions.
- `tools/mcp_tool_events.py`, `mcp_tool_sampling.py`, and `mcp_oauth_provider.py` handle refresh, server requests, and OAuth.
- `plugin-catalog/mcp-serve.yaml` points to the official user-facing server. `hermes_cli/left_core_migration/rows.py:186` maps the old command to `hermes mcp-serve`. Server internals beyond published docs are **UNVERIFIED** in this checkout.
- `agent/transports/hermes_tools_mcp_server.py:70 _build_server` implements a separate internal stdio bridge for the Codex runtime integration.

**Stored data.**

- `config.yaml:mcp_servers.<name>` holds transport declarations, allow/deny settings, optional auth, and policy. Entries can carry `command/args/env` or a URL for HTTP.
- OAuth token files live under `mcp-tokens/`. Credentials and grants are profile-sensitive.
- Runtime sessions and generated tool definitions are in-process state. Calls and results can be retained in the ordinary conversation.
- `optional-mcps/` contains installable templates. A session can be configured with an allowed subset of discovered servers.

**Extension and decisions.**

- Stdio subprocess and HTTP transports feed one runtime registry. Tools are namespaced by server/operation.
- Support list-changed refresh and explicit reload. Track current scope even when transport resources are shared.
- Preserve distinctions among trust approval, cost policy, sampling, and elicitation. An unattended session can decline an elicitation.
- Retry policy distinguishes failures proven to happen before an effect from ambiguous failures.
- The public server and Codex helper have different tool exposure and lifecycle contracts.

Read `website/docs/user-guide/features/mcp.md` and `tools/AGENTS.md`.

### 4.9 Model providers

**Purpose.** Resolve credentials, model, endpoint, and transport behind a shared runtime contract.
Allow main and auxiliary requests to choose different routes.

**Key implementation.**

- `providers/__init__.py:936 _discover_providers` lazily finds provider profiles. `plugins/model-providers/` holds bundled profiles.
- `hermes_cli/runtime_provider.py:1236 resolve_runtime_provider` walks explicit and configured candidates. `:1352 resolve_runtime_with_fallback` handles setup fallback.
- `hermes_cli/auth.py` and its siblings own authentication flows, OAuth persistence, and credential lookups.
- `agent/transports/` contains chat-completions, Anthropic, Bedrock, Codex Responses, and Codex app-server transport code.
- `agent/model_metadata.py` resolves capability/context metadata. `agent/auxiliary_client.py` picks routes for side tasks.

**Stored data.**

- `config.yaml` holds the active model/provider, custom endpoints, fallbacks, and auxiliary task choices.
- `.env` and `auth.json` carry credentials or references. Secret providers can source values without copying them into model config.
- `state.db.sessions` records the session model/context and current provider metadata. `session_model_usage` records per-route totals.
- Some model catalog/cache files are derived. They can be refreshed independently of transcript data.

**Extension and decisions.**

- A provider registers a `ProviderProfile`. User model provider entries can override bundled profiles through that registry.
- A profile supplies credentials/URL/model metadata and a supported transport mode. Transport request encoding is a separate boundary.
- Surface and model capability checks can narrow what is advertised.
- Credential retry and provider fallback have separate semantics. Preserve the route used for an attempt when explaining a failure.
- DIFM can copy this boundary discipline at its engine adapter seam. Hermes provider aliases and interactive agent loop stay in the reference implementation.

Read `website/docs/developer-guide/{provider-runtime,adding-providers,model-provider-plugin}.md`.

### 4.10 Desktop app

**Purpose.** Provide a native multi-session workspace over the gateway.
Keep machine authority in Electron and make chrome extensible through typed contributions.

**Key implementation.**

- `apps/desktop/electron/` owns gateway startup/attachment, install/update, native filesystem/window operations, and preload contracts.
- `apps/desktop/src/` owns React, nanostores, and assistant-ui. `apps/shared/` carries the JSON-RPC client and common contracts.
- `apps/desktop/src/sdk/index.ts` exports `@hermes/plugin-sdk`. `src/contrib/plugin.ts:195 HermesPlugin` defines the module shape.
- `src/contrib/registry.ts` stores area contributions. `src/contrib/runtime-loader.ts:393 loadRuntimePlugin` loads disk modules. `src/contrib/plugins.ts:29 discoverBundledPlugins` handles bundled modules.
- `src/app/routes.ts:88 ROUTES_AREA` and `:128 SIDEBAR_NAV_AREA` define full page and nav contribution areas.
- `src/app/chat/route-tile.tsx`, `src/components/pane-shell/`, and `src/components/assistant-ui/transcript-directive.tsx` show route tiles, pane/tab layout, and inline transcript components. Paths in this list are relative to `apps/desktop/` where abbreviated.

**Stored data.**

- App-root disk plugins live in `desktop-plugins/<id>/plugin.js`. Unified installs get a package sync marker and source provenance.
- Desktop plugin state is renderer key/value data scoped under `hermes.plugin.<id>.<key>` through `ctx.storage`. App preferences and layout are client-side.
- Gateway transcript and workflow state remain in the backend's profile stores. A native file or auth operation goes through main/preload or the gateway.
- Preview script grants are app-owned and scoped by plugin and page origin. See `apps/desktop/src/store/plugin-preview-grants.ts`.

**Extension and decisions.**

- The SDK can contribute pages, sidebar rows, panes, status items, palette commands, composer slots, themes, transcript directives, and tool media renderers.
- Panes can share an area as tabs. Full-route tiles use the route registry. Inline widgets have renderer-specific data contracts.
- Track contributions by owner ID and disposal callback. Route rendering subscribes to additions and removals.
- Prefer typed verbs and read-only projections for host state. Route requests to the owning gateway/profile.
- Renderer error boundaries and restricted module specifiers are useful containment. See the SDK security model for same-realm plugin JavaScript.

Read `apps/desktop/{AGENTS,ENGINEERING}.md`, `apps/desktop/src/AGENTS.md`, and `website/docs/developer-guide/desktop-plugin-sdk.md`.

### 4.11 Web dashboard

**Purpose.** Offer browser access to chat, sessions, configuration, plugins, and operations through the FastAPI surface.
Let plugins add pages and insert components into named slots.

**Key implementation.**

- `hermes_cli/web_server.py` mounts routers and runtime middleware. `hermes_cli/web_server_surface.py` distinguishes surface capabilities.
- `hermes_cli/web_routers/` owns endpoint families. `hermes_cli/pty_bridge.py` and `web/src/pages/ChatPage.tsx` bridge terminal chat.
- `hermes_cli/web_server_dashboard.py:751 _discover_dashboard_plugins` scans manifests. `:1235 _mount_plugin_api_routes` mounts supported plugin routes.
- `hermes_cli/web_routers/dashboard_ui.py:112 get_dashboard_plugins` and `:409 serve_plugin_asset` publish enabled manifests/assets.
- `web/src/plugins/usePlugins.ts:112 usePlugins`, `web/src/plugins/registry.ts:141 exposePluginSDK`, `web/src/plugins/slots.ts:125 registerSlot`, and `web/src/App.tsx` project plugins into the SPA.

**Stored data.**

- The SPA reads backend profile stores through APIs. Manifest lists can be cached in browser storage per profile.
- `dashboard/manifest.json` selects UI assets, tab placement, slots, and optional API file.
- The host persists enablement and dashboard appearance/visibility policy through profile configuration. A dashboard plugin's data store is plugin-defined.
- Auth/session tickets and WebSocket connections have scoped lifetimes. Browser plugin records are not the transcript authority.

**Extension and decisions.**

- A bundle registers a component and optional slots with the browser SDK. It can add a tab, contribute an off-nav page, or override a supported built-in route.
- The FastAPI router contract is shared with Desktop REST consumers but the frontend contracts are independent.
- Discovery checks profile, identity ownership, disable state, and allowed paths. Runtime API requests have their own gate.
- A dashboard bundle runs with the dashboard's JavaScript trust. Use the same enablement discipline for assets and backend routes.

Read `web/AGENTS.md` and `website/docs/user-guide/features/{web-dashboard,extending-the-dashboard}.md`.

### 4.12 Security, approvals, and execution backends

**Purpose.** Restrict who can admit work, which tools a session can see, and which effects a specific request can perform.

**Key implementation.**

- `tools/approval.py:1355 check_dangerous_command`, `:1391 request_tool_approval`, and `:1421 check_all_command_guards` are effect-side gates.
- `agent/tool_executor.py:687 _dispatch_authorized_once` coordinates a call's authorization. `tools/approval.py:208 resolve_gateway_approval_card` binds the response.
- `tools/skill_manager_scan.py`, `hermes_cli/plugins_install_scan.py:455 scan_plugin`, and `hermes_cli/security_audit.py` cover content/install scanning and dependency audit.
- `agent/secret_scope.py:249 get_secret` resolves profile secrets. `agent/secret_sources/` supplies provider integrations. Redaction is applied at logging and output seams.
- `tools/environments/base.py:275 BaseEnvironment` defines backend operations. `tools/terminal_tool_backends.py:299 _create_environment` selects an implementation.
- `tools/environments/` includes local, Docker, SSH, Modal, Daytona, and Vercel Sandbox backends. A terminal environment plugin can add another implementation.
- `tools/environments/local.py:build_subprocess_env` assembles child environment. `tools/env_passthrough.py` and `tools/credential_files.py` own scoped forwarding.

**Stored data.**

- `config.yaml` stores approval policy, `command_allowlist`, environment backend choices, and plugin grants.
- `.env`, `auth.json`, configured secret sources, and vault files handle distinct classes of credentials. Pairing files handle messaging admission.
- Pending approval state is carried by the running scope and request IDs. Durable permanent patterns have configuration backing.
- Session storage and logs can contain diagnostic outcomes. `verification_evidence.db` records command/workspace verification evidence.
- Scans and metadata are inputs to policy. An admitted operation still passes its execution-time checks.

**Extension and decisions.**

- Surfaces present the same decision through different transports. User intent is linked to a specific pending call.
- Separate command guard, filesystem scope, secret access, and remote sandbox/egress controls.
- A local terminal backend runs with local user rights. Each backend has different isolation and resource ownership.
- A multiplexed process binds secrets and context by profile and can reject unscoped resolution.
- Native plugin host isolation and renderer capability checks cover different boundaries. Read the relevant surface contract before inheriting a trust assumption.

Read `SECURITY.md`, `tools/AGENTS.md`, and `website/docs/developer-guide/{terminal-environment-plugin,secret-source-plugin,egress-internals}.md`.

### 4.13 Config and profiles

**Purpose.** Give each profile identity, settings, credentials, and storage.
Provide common resolution for CLI, gateway, Desktop, and background work.

**Key implementation.**

- `hermes_constants.py:get_hermes_home` and `hermes_scope.py` resolve paths and context.
- `hermes_cli/config.py:1866 load_config` and `:1873 load_config_readonly` assemble configuration. Defaults live in `hermes_cli/config_defaults.py`.
- `hermes_cli/config_backend.py` owns the user config access seam. `plugins/config_backends/remote/` provides a remote backend.
- `hermes_cli/profiles.py:660 ProfileInfo` and `:997 list_profiles` expose profiles. `gateway/AGENTS.md` and `tui_gateway/AGENTS.md` describe scoped runtime use.

**Stored data.**

- The root home and named `profiles/<slug>/` use profile-local `config.yaml`, `.env`, `auth.json`, `SOUL.md`, and state as applicable.
- Defaults, managed policy, user configuration, environment, and a session's resolved snapshot have distinct authority.
- `profile.yaml` can serve as profile metadata/identity marker. Profile-owned contents remain under that profile root.
- Machine-level caches, shared Kanban boards, and app-level Desktop extensions have different scope from profile settings.

**Extension and decisions.**

- Put new config at its owning subsystem and expose it through the config backend. Dot-key updates and schema validation should share the same read/write path.
- Pin effective policy for admitted work where owner changes or reconfiguration would create ambiguity.
- Make managed and user layers explicit. The remote backend has its own config/lock authority per the developer docs.
- The launch profile is a concrete profile. Code running under a secondary must use the secondary's resolved paths and secret scope.

Read `hermes_cli/AGENTS.md` and `website/docs/developer-guide/{config-backend,hosted-profile-owners,multiplexing-gateway}.md`.

### 4.14 Kanban and goals

**Purpose.** Make tasks durable and dispatchable across profiles.
Let a conversation retain a bounded goal and decide when it can continue.

**Key implementation.**

- `hermes_cli/kanban_db.py:1116 create_task`, `:2130 claim_task`, `:2250 heartbeat_claim`, and `:2599 complete_task` implement task transitions.
- `hermes_cli/kanban_db_connect.py:1240 write_txn` scopes writes. `hermes_cli/kanban_db_graph.py` handles dependency and graph invariants.
- `hermes_cli/kanban_db_dispatch.py:1981 dispatch_once` drives worker selection and dispatch. `hermes_cli/kanban_worker_client.py:49 run` is a worker-side gateway client seam.
- `hermes_cli/kanban.py`, `plugins/kanban/`, and the Desktop Kanban contribution are different interfaces to boards.
- `hermes_cli/goals.py:287 GoalContract`, `:420 GoalState`, and `:1077 GoalManager` implement persistent per-session goals.
- `hermes_cli/goals.py:396 run_gate` checks a configured command. `gateway/run_goals.py:346 _post_turn_goal_continuation` evaluates after-turn continuation off the main event loop.

**Stored data.**

- Kanban uses a shared default `kanban.db` and optional named board DBs. Tasks, links, comments, events, runs, attachments, and notification cursors have durable rows.
- Workspaces, worker logs, and attachments live beside board state as files.
- Goals serialize to `state_meta` at `goal:<session_id>`. A contract, budget, last verdict, wait reason, and checks survive a process boundary when persisted.
- Goal state has an owner session. A task can outlive and span multiple conversations or worker attempts.

**Extension and decisions.**

- Claim a task and open its attempt transactionally. Release/heartbeat with ownership parameters.
- Use task commands, tool registrations, lifecycle hooks, and dashboard/desktop views over the same board.
- Gate completion on evidence where possible. Goal continuation is a new turn with its own admission.
- Distinguish wait, block, completion, and exhausted budget. Preserve a reason and a stable task ID when the engine changes.

Read `cron/AGENTS.md` and `website/docs/user-guide/features/{kanban,goals}.md`. See [task state](hermes-code-walkthrough.md#1-durable-task-state-and-dependencies) and [goal continuation](hermes-code-walkthrough.md#9-bounded-goals-and-recoverable-follow-through).

### 4.15 Evals and trajectories

**Purpose.** Measure real behavior, performance, regressions, and compatibility on focused scenarios.
Keep eval artifacts usable for offline inspection.

**Key implementation.**

- `evals/` contains independent probes and campaigns. Examples include `provider_wire/`, `compaction/`, `session_search_schema/`, `plugin_isolation/`, `gateway_failure_ownership/`, and `desktop_bug_campaign/`.
- `batch_runner.py:235 _process_single_prompt` and `:317 _process_batch_worker` run independent inputs. `:431 BatchRunner` owns batch orchestration and totals.
- `agent/trajectory.py` emits agent traces. `trajectory_compressor.py` processes retained trajectories offline.
- `tests/` and `tests-js/` cover contracts. The scoped `tests/AGENTS.md` favors behavior tests over source-text assertions.

**Stored data.**

- Trajectory output is JSONL. The documented training projection and diagnostic projections have their own fields.
- Batch records include prompt identity, messages/trajectory, result, and tool/reasoning statistics where the writer emits them.
- Probes may write reports and isolated fixture data. Their paths and result schemas are per harness. A common eval database is **UNVERIFIED**.
- Live wire and performance results depend on an actual execution environment. This outline only verifies the harness definitions.

**Extension and decisions.**

- Build narrow scenario harnesses around a public boundary such as the RPC wire, read store, or provider transport.
- Cover ownership and recovery with failure cases as well as successful turns.
- Keep deterministic fixtures alongside live probes. Use the same result shape when comparing engines.
- Keep redacted reproducible trace fixtures for DIFM. Choose assertions about user-visible behavior and effects.

Read `website/docs/developer-guide/trajectory-format.md`, `evals/compaction/`, and `tests/AGENTS.md`.

## 5. Data model

`$HERMES_HOME` below means the effective profile home.
The default is normally `~/.hermes`. Named profiles normally live under `~/.hermes/profiles/<slug>/`.
A shared or app-wide path is identified where its ownership differs.
The inventory lists application tables and their declared column types.
SQLite internal bookkeeping, migration scratch tables, indexes, defaults, and foreign-key clauses remain in the cited DDL.
Conditional and extension-owned stores appear only when the relevant feature uses them.

### 5.1 Profile conversation and runtime database

`$HERMES_HOME/state.db`. The current main DDL is version 33. Conversation tables store history, while admissions, leases, and receipts store runtime ownership. Session IDs are the common link. Message rows use numeric IDs. Prompt bodies are interned by hash.

| Table | Column groups in declaration order |
|---|---|
| `schema_version` · `persistence/sqlite/_schema_ddl.py:117` | `version` INTEGER |
| `system_prompts` · `persistence/sqlite/_schema_ddl.py:121` | `hash` TEXT, `prompt` TEXT |
| `sessions` · `persistence/sqlite/_schema_ddl.py:126` | `id` TEXT, `runtime_revision` INTEGER, `runtime_generation` INTEGER, `source` TEXT, `created_source` TEXT |
| ↳ | `user_id` TEXT, `session_key` TEXT, `chat_id` TEXT, `chat_type` TEXT, `thread_id` TEXT |
| ↳ | `display_name` TEXT, `origin_json` TEXT, `expiry_finalized` INTEGER, `model` TEXT, `model_config` TEXT |
| ↳ | `system_prompt` TEXT, `system_prompt_hash` TEXT, `parent_session_id` TEXT, `started_at` REAL, `ended_at` REAL |
| ↳ | `end_reason` TEXT, `message_count` INTEGER, `tool_call_count` INTEGER, `input_tokens` INTEGER, `output_tokens` INTEGER |
| ↳ | `cache_read_tokens` INTEGER, `cache_write_tokens` INTEGER, `reasoning_tokens` INTEGER, `cwd` TEXT, `git_branch` TEXT |
| ↳ | `git_repo_root` TEXT, `git_metadata_generation` INTEGER, `billing_provider` TEXT, `billing_base_url` TEXT, `billing_mode` TEXT |
| ↳ | `estimated_cost_usd` REAL, `actual_cost_usd` REAL, `cost_status` TEXT, `cost_source` TEXT, `pricing_version` TEXT |
| ↳ | `title` TEXT, `title_source` TEXT, `last_activity_at` REAL, `last_activity_description` TEXT, `last_activity_provenance` TEXT |
| ↳ | `api_call_count` INTEGER, `handoff_state` TEXT, `handoff_platform` TEXT, `handoff_error` TEXT, `compression_failure_cooldown_until` REAL |
| ↳ | `compression_failure_error` TEXT, `compression_fallback_streak` INTEGER, `compression_ineffective_count` INTEGER, `compression_recovery_deadline` REAL, `compression_overload_streak` INTEGER |
| ↳ | `profile_name` TEXT, `transport_profile` TEXT, `rewind_count` INTEGER, `archived` INTEGER, `auto_archived` INTEGER |
| ↳ | `pinned` INTEGER, `hidden` INTEGER, `last_read_at` REAL, `tool_names` TEXT, `transcript_revision` INTEGER |
| ↳ | `prompt_cache_clock` TEXT |
| `messages` · `persistence/sqlite/_schema_ddl.py:197` | `id` INTEGER, `session_id` TEXT, `role` TEXT, `content` TEXT, `tool_call_id` TEXT |
| ↳ | `tool_calls` TEXT, `tool_name` TEXT, `effect_disposition` TEXT, `timestamp` REAL, `token_count` INTEGER |
| ↳ | `finish_reason` TEXT, `reasoning` TEXT, `reasoning_content` TEXT, `reasoning_details` TEXT, `codex_reasoning_items` TEXT |
| ↳ | `codex_message_items` TEXT, `platform_message_id` TEXT, `observed` INTEGER, `_compressed_summary` INTEGER, `active` INTEGER |
| ↳ | `compacted` INTEGER, `api_content` TEXT, `display_kind` TEXT, `display_metadata` TEXT, `display_identity` BLOB |
| ↳ | `display_order` INTEGER, `message_uid` TEXT, `absorbed_message_uids` TEXT, `tool_call_uids` TEXT, `tool_call_uid` TEXT |
| `session_model_usage` · `persistence/sqlite/_schema_ddl.py:230` | `session_id` TEXT, `model` TEXT, `billing_provider` TEXT, `billing_base_url` TEXT, `billing_mode` TEXT |
| ↳ | `task` TEXT, `api_call_count` INTEGER, `input_tokens` INTEGER, `output_tokens` INTEGER, `cache_read_tokens` INTEGER |
| ↳ | `cache_write_tokens` INTEGER, `reasoning_tokens` INTEGER, `estimated_cost_usd` REAL, `actual_cost_usd` REAL, `cost_status` TEXT |
| ↳ | `cost_source` TEXT, `first_seen` REAL, `last_seen` REAL |
| `runtime_epoch` · `persistence/sqlite/_schema_ddl.py:252` | `singleton` INTEGER, `epoch` INTEGER, `instance_id` TEXT |
| `session_admissions` · `persistence/sqlite/_schema_ddl.py:257` | `seq` INTEGER, `admission_id` TEXT, `request_id` TEXT, `principal_id` TEXT, `target_session_id` TEXT |
| ↳ | `lineage_json` TEXT, `payload_json` TEXT, `payload_digest` TEXT, `intent` TEXT, `status` TEXT |
| ↳ | `outcome` TEXT, `owner_epoch` INTEGER, `generation` INTEGER |
| `worker_executions` · `persistence/sqlite/_schema_ddl.py:284` | `execution_id` TEXT, `session_id` TEXT, `kind` TEXT, `owner_epoch` INTEGER, `generation` INTEGER |
| ↳ | `status` TEXT, `adoption_digest` TEXT, `last_sequence` INTEGER |
| `worker_receipts` · `persistence/sqlite/_schema_ddl.py:298` | `execution_id` TEXT, `sequence` INTEGER, `payload_digest` TEXT, `result_json` TEXT |
| `state_meta` · `persistence/sqlite/_schema_ddl.py:306` | `key` TEXT, `value` TEXT |
| `gateway_routing` · `persistence/sqlite/_schema_ddl.py:311` | `scope` TEXT, `session_key` TEXT, `entry_json` TEXT, `updated_at` REAL |
| `gateway_hygiene_state` · `persistence/sqlite/_schema_ddl.py:319` | `session_key` TEXT, `failure_streak` INTEGER |
| `conversation_generations` · `persistence/sqlite/_schema_ddl.py:346` | `source` TEXT, `session_key` TEXT, `generation` INTEGER |
| `gateway_heartbeats` · `persistence/sqlite/_schema_ddl.py:361` | `backend_id` TEXT, `pid` INTEGER, `started_at` REAL, `last_heartbeat` REAL, `profile` TEXT |
| ↳ | `host` TEXT |
| `compression_locks` · `persistence/sqlite/_schema_ddl.py:370` | `session_id` TEXT, `holder` TEXT, `acquired_at` REAL, `expires_at` REAL |
| `session_turn_leases` · `persistence/sqlite/_schema_ddl.py:377` | `conversation_id` TEXT, `holder` TEXT, `acquired_at` REAL, `expires_at` REAL |
| `async_delegations` · `persistence/sqlite/_schema_ddl.py:384` | `delegation_id` TEXT, `origin_session` TEXT, `origin_ui_session_id` TEXT, `parent_session_id` TEXT, `state` TEXT |
| ↳ | `dispatched_at` REAL, `completed_at` REAL, `updated_at` REAL, `event_json` TEXT, `result_json` TEXT |
| ↳ | `delivery_state` TEXT, `delivery_attempts` INTEGER, `delivered_at` REAL, `owner_pid` INTEGER, `owner_started_at` INTEGER |
| ↳ | `task_json` TEXT, `owner_execution_id` TEXT, `delivery_claim` TEXT, `delivery_claimed_at` REAL, `origin_session_id` TEXT |
| `resumable_subagents` · `persistence/sqlite/_schema_ddl.py:418` | `subagent_id` TEXT, `state` TEXT, `pinned` INTEGER, `stop_cause` TEXT, `owner_pid` INTEGER |
| ↳ | `owner_started_at` INTEGER, `record_json` TEXT, `created_at` REAL, `updated_at` REAL, `expires_at` REAL |

#### Search projections and optional routing tables

- `messages_fts_src` projects `id, content, tool_name, tool_calls`. `messages_fts` indexes `content, tool_name, tool_calls` and takes row IDs from `id`. See `persistence/sqlite/_schema_ddl.py:635` and `:643`.
- `messages_fts_trigram_src` projects `id, role, content, tool_name` for eligible sessions and excludes tool-role rows. `messages_fts_trigram` indexes `content, tool_name` with the trigram tokenizer. See `persistence/sqlite/_schema_ddl.py:757` and `:763`.
- Insert/delete/update triggers maintain both indexes. Search queries join back to source message rows. A database can defer a rebuild and continue to offer bounded fallback search.
- FTS5 can create shadow tables for its own storage. These are index internals. The application owns the original message rows.
- `telegram_dm_topic_mode` has `profile_name TEXT, chat_id TEXT, user_id TEXT, enabled INTEGER, activated_at REAL, updated_at REAL, has_topics_enabled INTEGER, allows_users_to_create_topics INTEGER, capability_checked_at REAL, intro_message_id TEXT, pinned_message_id TEXT`.
- `telegram_dm_topic_bindings` has `profile_name TEXT, chat_id TEXT, thread_id TEXT, user_id TEXT, session_key TEXT, session_id TEXT, managed_mode TEXT, linked_at REAL, updated_at REAL`.
- The Telegram topic tables are created on explicit opt-in or compatible migration. See `persistence/sqlite/gateway/_routes.py:279`.
- `delivery_obligations` is the gateway delivery ledger. Its schema is created through its owning store seam.

### 5.2 Canonical delivery and hosted-room schemas

The local gateway delivery ledger lives in `state.db`.
Hosted-room repositories initialize their own tables at their feature boundaries in either profile or shared placement.
Room, event, authority, producer, and generation IDs carry ownership.
See `persistence/sqlite/gateway/_hosted_store.py:143` and Section 5.3 for placement.

| Table | Column groups in declaration order |
|---|---|
| `delivery_obligations` · `persistence/sqlite/gateway/_delivery_ledger.py:35` | `obligation_id` TEXT, `session_key` TEXT, `platform` TEXT, `chat_id` TEXT, `thread_id` TEXT |
| ↳ | `content` TEXT, `state` TEXT, `attempts` INTEGER, `created_at` REAL, `updated_at` REAL |
| ↳ | `owner_pid` INTEGER, `owner_started_at` INTEGER, `last_error` TEXT, `adapter_profile` TEXT |
| `hosted_rooms` · `persistence/sqlite/gateway/_hosted_rooms_schema.py:50` | `room_id` TEXT, `name` TEXT, `members_json` TEXT, `authority_gateway_id` TEXT, `authority_epoch` INTEGER |
| ↳ | `next_seq` INTEGER, `event_bytes` INTEGER, `revision` INTEGER, `created_at` REAL, `updated_at` REAL |
| ↳ | `disbanded_at` REAL |
| `hosted_room_events` · `persistence/sqlite/gateway/_hosted_rooms_schema.py:63` | `room_id` TEXT, `seq` INTEGER, `event_id` TEXT, `kind` TEXT, `actor_json` TEXT |
| ↳ | `authority_epoch` INTEGER, `payload_json` TEXT, `created_at` REAL |
| `hosted_room_retired_ids` · `persistence/sqlite/gateway/_hosted_rooms_schema.py:76` | `room_id` TEXT, `retired_at` REAL |
| `hosted_room_links` · `persistence/sqlite/gateway/_hosted_rooms_schema.py:80` | `room_id` TEXT, `member_id` TEXT, `target_url` TEXT, `target_profile` TEXT, `grant` TEXT |
| ↳ | `catalog_json` TEXT, `cancellation_scope_id` TEXT, `trace_id` TEXT, `transport_security` TEXT, `status` TEXT |
| ↳ | `updated_at` REAL |
| `hosted_room_remote_runs` · `persistence/sqlite/gateway/_hosted_rooms_schema.py:93` | `room_id` TEXT, `home_install_id` TEXT, `authority_gateway_id` TEXT, `authority_epoch` INTEGER, `member_id` TEXT |
| ↳ | `task_id` TEXT, `execution_generation` INTEGER, `target_install_id` TEXT, `target_profile` TEXT, `run_id` TEXT |
| ↳ | `session_id` TEXT, `created_at` REAL, `updated_at` REAL |
| `hosted_room_revoked_grants` · `persistence/sqlite/gateway/_hosted_rooms_schema.py:94` | `scope_key` TEXT, `expires_at` REAL, `revoked_before` REAL |
| `hosted_room_peer_reservations` · `persistence/sqlite/gateway/_hosted_rooms_schema.py:99` | `room_id` TEXT, `member_id` TEXT, `target_profile` TEXT, `authority_gateway_id` TEXT, `authority_epoch` INTEGER |
| ↳ | `expires_at` REAL, `revoked_at` REAL, `created_at` REAL, `updated_at` REAL |
| `hosted_room_owed_revokes` · `persistence/sqlite/gateway/_hosted_rooms_schema.py:114` | `room_id` TEXT, `member_id` TEXT, `grant_digest` TEXT, `target_url` TEXT, `grant` TEXT |
| ↳ | `expires_at` REAL, `attempts` INTEGER, `next_attempt_at` REAL, `created_at` REAL, `held` INTEGER |
| `hosted_room_router_claims` · `persistence/sqlite/gateway/hosted_rooms.py:68` | `room_id` TEXT, `discussion_event_id` TEXT, `owner` TEXT, `expires_at` REAL |
| `{HANDOFF_TABLE}` · `persistence/sqlite/gateway/hosted_rooms.py:472` | `room_id` TEXT, `handed_at` REAL |
| `hosted_room_attachment_blobs` · `persistence/sqlite/gateway/hosted_room_attachments.py:64` | `blob_id` TEXT, `sha256` TEXT, `size` INTEGER, `ref_count` INTEGER, `created_at` REAL |
| `hosted_room_attachments` · `persistence/sqlite/gateway/hosted_room_attachments.py:73` | `attachment_id` TEXT, `upload_id` TEXT, `room_id` TEXT, `event_id` TEXT, `kind` TEXT |
| ↳ | `name` TEXT, `size` INTEGER, `mime` TEXT, `sha256` TEXT, `blob_id` TEXT |
| ↳ | `recipient_member_ids_json` TEXT, `viewer_access` INTEGER, `state` TEXT, `created_at` REAL, `updated_at` REAL |
| ↳ | `expires_at` REAL |
| `hosted_room_replicas` · `persistence/sqlite/gateway/hosted_room_replicas.py:37` | `room_id` TEXT, `name` TEXT, `members_json` TEXT, `authority_gateway_id` TEXT, `authority_epoch` INTEGER |
| ↳ | `last_seq` INTEGER, `latest_seq` INTEGER, `event_bytes` INTEGER, `created_at` REAL, `updated_at` REAL |
| `hosted_room_replica_events` · `persistence/sqlite/gateway/hosted_room_replicas.py:45` | `room_id` TEXT, `seq` INTEGER, `event_id` TEXT, `kind` TEXT, `actor_json` TEXT |
| ↳ | `authority_epoch` INTEGER, `payload_json` TEXT, `created_at` REAL |
| `hosted_room_policy_capacity` · `persistence/sqlite/gateway/hosted_room_policy.py:45` | `singleton` INTEGER, `max_active_events` INTEGER |
| `hosted_room_policy_cursors` · `persistence/sqlite/gateway/hosted_room_policy.py:47` | `room_id` TEXT, `through_seq` INTEGER, `stopped_through_seq` INTEGER, `updated_at` REAL |
| `hosted_room_policy_threads` · `persistence/sqlite/gateway/hosted_room_policy.py:50` | `room_id` TEXT, `thread_id` TEXT, `discussion_event_id` TEXT, `latest_user_seq` INTEGER, `completed` INTEGER |
| `hosted_room_policy_events` · `persistence/sqlite/gateway/hosted_room_policy.py:56` | `room_id` TEXT, `thread_id` TEXT, `discussion_event_id` TEXT, `seq` INTEGER, `event_json` TEXT |
| `hosted_room_policy_watermarks` · `persistence/sqlite/gateway/hosted_room_policy.py:61` | `room_id` TEXT, `thread_id` TEXT, `member_id` TEXT, `seen_through_seq` INTEGER |
| `hosted_room_policy_publications` · `persistence/sqlite/gateway/hosted_room_policy.py:64` | `room_id` TEXT, `task_id` TEXT, `kind` TEXT, `execution_generation` INTEGER, `seq` INTEGER |
| `hosted_room_policy_transcript` · `persistence/sqlite/gateway/hosted_room_policy.py:70` | `room_id` TEXT, `thread_id` TEXT, `seq` INTEGER, `kind` TEXT, `settled_seq` INTEGER |
| `hosted_room_policy_transcript_state` · `persistence/sqlite/gateway/hosted_room_policy.py:73` | `room_id` TEXT, `schema_version` INTEGER |
| `hosted_room_driver_tasks` · `persistence/sqlite/gateway/hosted_room_driver.py:138` | `room_id` TEXT, `task_id` TEXT, `thread_id` TEXT, `turn_id` TEXT, `source_event_seq` INTEGER |
| ↳ | `payload_json` TEXT, `payload_digest` TEXT, `status` TEXT, `execution_generation` INTEGER, `cancel_generation` INTEGER |
| ↳ | `run_gateway_id` TEXT, `run_process_generation` TEXT, `run_lease_generation` INTEGER, `cancel_id` TEXT, `settlement_id` TEXT |
| ↳ | `settlement_status` TEXT, `result_json` TEXT, `created_at` REAL, `updated_at` REAL, `started_at` REAL |
| ↳ | `terminal_at` REAL, `indeterminate_at` REAL |
| `hosted_room_driver_leases` · `persistence/sqlite/gateway/hosted_room_driver.py:155` | `room_id` TEXT, `gateway_id` TEXT, `authority_epoch` INTEGER, `process_generation` TEXT, `lease_generation` INTEGER |
| ↳ | `expires_at` REAL, `acquired_at` REAL, `updated_at` REAL, `released_at` REAL |
| `hosted_room_work_records_source` · `persistence/sqlite/gateway/_hosted_work.py:81` | `room_id` TEXT, `revision` INTEGER, `digest` TEXT, `record_json` TEXT, `producer_gateway_id` TEXT |
| ↳ | `producer_epoch` INTEGER, `disposition` TEXT |
| `hosted_room_work_records_pending` · `persistence/sqlite/gateway/_hosted_work.py:81` | `room_id` TEXT, `revision` INTEGER, `digest` TEXT, `record_json` TEXT, `producer_gateway_id` TEXT |
| ↳ | `producer_epoch` INTEGER, `disposition` TEXT, `target_install_id` TEXT, `route_generation` TEXT, `status` TEXT |
| `hosted_room_work_records_invalid` · `persistence/sqlite/gateway/_hosted_work.py:63` | `evidence_id` INTEGER, `source_table` TEXT, `room_id` TEXT, `revision` INTEGER, `digest` TEXT |
| ↳ | `record_json` TEXT, `target_install_id` TEXT, `route_generation` TEXT, `status` TEXT, `disposition` TEXT |

### 5.3 Shared and legacy room database

- `<default-root>/shared-state.db` is the standalone/shared hosted-room store. Its placement is beside `profiles/` when the caller is a named profile. See `gateway/hosted_rooms.py:295 default_db_path`.
- The shared store uses the hosted-room schemas in 5.2. The room, event, replica, driver, policy, and work-record tables are created as the corresponding features initialize.
- `persistence/sqlite/gateway/_hosted_rooms_legacy_import.py` imports pre-isolation rows from the root `state.db` to the shared store once. The shared store records that import.
- `gateway/hosted_rooms_gateway_import.py:89 import_standalone_rooms` handles a different migration. It fences standalone rooms from the shared store and transfers eligible rooms into the gateway store.
- Placement determines which copy a particular authority uses. A legacy source can still be on disk after a handoff.

| Shared-only migration record | Columns |
|---|---|
| `hosted_room_gateway_handoffs` · `persistence/sqlite/gateway/hosted_rooms.py:472` | `room_id` TEXT, `handed_at` REAL |
| `hosted_room_legacy_imports` · `persistence/sqlite/gateway/_hosted_rooms_legacy_import.py:141` | `source` TEXT, `imported_at` REAL, `rooms` INTEGER |

### 5.4 Kanban databases

`<default-root>/kanban.db` is the default board. Named boards use `kanban/boards/<slug>/kanban.db` under the root. The same schema applies. See `hermes_cli/kanban_db.py` for board resolution and `hermes_cli/kanban_db_connect.py` for compatibility migrations.

| Table | Column groups in declaration order |
|---|---|
| `tasks` · `hermes_cli/kanban_db.py:778` | `id` TEXT, `title` TEXT, `body` TEXT, `assignee` TEXT, `status` TEXT |
| ↳ | `priority` INTEGER, `created_by` TEXT, `created_at` INTEGER, `started_at` INTEGER, `completed_at` INTEGER |
| ↳ | `workspace_kind` TEXT, `workspace_path` TEXT, `branch_name` TEXT, `project_id` TEXT, `claim_lock` TEXT |
| ↳ | `claim_expires` INTEGER, `tenant` TEXT, `result` TEXT, `idempotency_key` TEXT, `consecutive_failures` INTEGER |
| ↳ | `worker_pid` INTEGER, `worker_started_at` INTEGER, `last_failure_error` TEXT, `max_runtime_seconds` INTEGER, `last_heartbeat_at` INTEGER |
| ↳ | `current_run_id` INTEGER, `workflow_template_id` TEXT, `current_step_key` TEXT, `skills` TEXT, `model_override` TEXT |
| ↳ | `provider_override` TEXT, `reasoning_effort` TEXT, `max_retries` INTEGER, `goal_mode` INTEGER, `goal_max_turns` INTEGER |
| ↳ | `session_id` TEXT, `block_kind` TEXT, `block_recurrences` INTEGER |
| `task_links` · `hermes_cli/kanban_db.py:881` | `parent_id` TEXT, `child_id` TEXT |
| `task_comments` · `hermes_cli/kanban_db.py:887` | `id` INTEGER, `task_id` TEXT, `author` TEXT, `body` TEXT, `created_at` INTEGER |
| `task_events` · `hermes_cli/kanban_db.py:895` | `id` INTEGER, `task_id` TEXT, `run_id` INTEGER, `kind` TEXT, `payload` TEXT |
| ↳ | `created_at` INTEGER |
| `task_runs` · `hermes_cli/kanban_db.py:911` | `id` INTEGER, `task_id` TEXT, `profile` TEXT, `step_key` TEXT, `status` TEXT |
| ↳ | `claim_lock` TEXT, `claim_expires` INTEGER, `worker_pid` INTEGER, `worker_started_at` INTEGER, `max_runtime_seconds` INTEGER |
| ↳ | `last_heartbeat_at` INTEGER, `started_at` INTEGER, `ended_at` INTEGER, `outcome` TEXT, `summary` TEXT |
| ↳ | `metadata` TEXT, `error` TEXT |
| `task_attachments` · `hermes_cli/kanban_db.py:943` | `id` INTEGER, `task_id` TEXT, `filename` TEXT, `stored_path` TEXT, `content_type` TEXT |
| ↳ | `size` INTEGER, `uploaded_by` TEXT, `created_at` INTEGER |
| `kanban_notify_subs` · `hermes_cli/kanban_db.py:958` | `task_id` TEXT, `platform` TEXT, `chat_id` TEXT, `thread_id` TEXT, `user_id` TEXT |
| ↳ | `user_id_alt` TEXT, `chat_type` TEXT, `notifier_profile` TEXT, `delivery_mode` TEXT, `delivery_metadata` TEXT |
| ↳ | `created_at` INTEGER, `last_event_id` INTEGER, `last_ping_event_id` INTEGER |

### 5.5 Cron databases

`cron/executions.db` owns runs and incidents. `cron/deliveries.db` owns send work and tombstones. `cron/notepad.db` owns persisted job notes. Paths are profile-local.

| Table | Column groups in declaration order |
|---|---|
| `executions` · `cron/executions.py:66` | `id` TEXT, `job_id` TEXT, `source` TEXT, `process_id` TEXT, `pid` INTEGER |
| ↳ | `process_started_at` INTEGER, `status` TEXT, `handoff_pending` INTEGER, `handoff_started_at` REAL, `claimed_at` TEXT |
| ↳ | `started_at` TEXT, `finished_at` TEXT, `error` TEXT, `delivery_outcome` TEXT, `scheduled_instant` TEXT |
| ↳ | `progress_at` TEXT |
| `cron_incidents` · `cron/incidents.py:79` | `id` TEXT, `job_id` TEXT, `error_sig` TEXT, `state` TEXT, `failure_type` TEXT |
| ↳ | `first_seen_at` TEXT, `last_seen_at` TEXT, `acked_at` TEXT, `alerted_at` TEXT, `closed_at` TEXT |
| ↳ | `error` TEXT, `output_file` TEXT |
| `deliveries` · `cron/delivery_queue.py:110` | `execution_id` TEXT, `job_json` TEXT, `content` TEXT, `for_failure` INTEGER, `status` TEXT |
| ↳ | `owner_process_id` TEXT, `owner_pid` INTEGER, `owner_started_at` INTEGER, `created_at` TEXT, `finished_at` TEXT |
| ↳ | `error` TEXT |
| `delivery_tombstones` · `cron/delivery_queue.py:126` | `execution_id` TEXT, `terminal_status` TEXT, `finished_at` TEXT |
| `cron_notepad` · `cron/notepad.py:50` | `job_id` TEXT, `key` TEXT, `value` TEXT, `updated_at` TEXT |

### 5.6 Projects, Discord recovery, and verification

`projects.db` owns the local profile project catalog. `gateway/discord_message_recovery.db` owns reconnect processing for the Discord adapter. `verification_evidence.db` owns verification command evidence in the active profile.

| Table | Column groups in declaration order |
|---|---|
| `projects` · `hermes_cli/projects_db.py:29` | `id` TEXT, `slug` TEXT, `name` TEXT, `description` TEXT, `icon` TEXT |
| ↳ | `color` TEXT, `board_slug` TEXT, `primary_path` TEXT, `created_at` INTEGER, `archived` INTEGER |
| `project_folders` · `hermes_cli/projects_db.py:42` | `project_id` TEXT, `path` TEXT, `label` TEXT, `is_primary` INTEGER, `added_at` INTEGER |
| `project_meta` · `hermes_cli/projects_db.py:54` | `key` TEXT, `value` TEXT |
| `discovered_repos` · `hermes_cli/projects_db.py:62` | `root` TEXT, `label` TEXT, `last_seen` INTEGER |
| `discord_messages` · `plugins/platforms/discord/recovery.py:57` | `message_id` TEXT, `channel_id` TEXT, `thread_id` TEXT, `parent_channel_id` TEXT, `author_id` TEXT |
| ↳ | `created_at` TEXT, `status` TEXT, `replied` INTEGER, `emoji_ack` INTEGER, `outage_response` INTEGER |
| ↳ | `response_message_id` TEXT, `attempts` INTEGER, `last_attempt_at` TEXT, `last_error` TEXT, `updated_at` TEXT |
| `discord_recovery_scans` · `plugins/platforms/discord/recovery.py:65` | `scan_id` TEXT, `started_at` TEXT, `completed_at` TEXT, `status` TEXT, `channels` TEXT |
| ↳ | `window_seconds` REAL, `limit_count` INTEGER, `scanned` INTEGER, `missed` INTEGER, `dispatched` INTEGER |
| ↳ | `error` TEXT |
| `discord_recovery_cursors` · `plugins/platforms/discord/recovery.py:71` | `channel_id` TEXT, `last_message_id` TEXT, `updated_at` TEXT |
| `meta` · `agent/verification_evidence.py:59` | `key` TEXT, `value` TEXT |
| `verification_events` · `agent/verification_evidence.py:65` | `id` INTEGER, `created_at` TEXT, `session_id` TEXT, `cwd` TEXT, `root` TEXT |
| ↳ | `command` TEXT, `canonical_command` TEXT, `kind` TEXT, `scope` TEXT, `status` TEXT |
| ↳ | `exit_code` INTEGER, `output_summary` TEXT |
| `verification_state` · `agent/verification_evidence.py:81` | `session_id` TEXT, `root` TEXT, `last_event_id` INTEGER, `last_edit_at` TEXT, `changed_paths_json` TEXT |

### 5.7 Optional API server stores

`response_store.db` retains response/conversation projections plus idempotent output metadata. `runs_idempotency.db` retains run admissions/status by caller scope and request key. These are API-facing stores, alongside the canonical session data.

| Table | Column groups in declaration order |
|---|---|
| `responses` · `gateway/platforms/api_server_response_store.py:72` | `response_id` TEXT, `data` TEXT, `accessed_at` REAL |
| `conversations` · `gateway/platforms/api_server_response_store.py:75` | `name` TEXT, `response_id` TEXT |
| `response_keys` · `gateway/platforms/api_server_response_store.py:80` | `request_key` TEXT, `fingerprint` TEXT, `created_at` INTEGER, `model_json` TEXT, `settled_at` REAL |
| ↳ | `response_id` TEXT |
| `response_admissions` · `gateway/platforms/api_server_response_store.py:82` | `request_key` TEXT, `admission_id` TEXT |
| `response_output_order` · `gateway/platforms/api_server_response_store.py:83` | `request_key` TEXT, `item_id` TEXT, `output_index` INTEGER |
| `run_idempotency` · `gateway/platforms/api_server_run_idempotency.py:92` | `scope` TEXT, `idempotency_key` TEXT, `fingerprint` TEXT, `run_id` TEXT, `status_json` TEXT |
| ↳ | `owner_pid` INTEGER, `owner_started` INTEGER, `retention_until` REAL, `acknowledged_at` REAL, `created_at` REAL |
| ↳ | `updated_at` REAL |

### 5.8 Optional shared metrics store

`telemetry/shared_metrics/metrics.sqlite3` holds consent, prepared telemetry packages, and aggregate counters. The paired `outbox/` holds packaged data. See `website/docs/developer-guide/relay-shared-metrics.md`.

| Table | Column groups in declaration order |
|---|---|
| `telemetry_state` · `hermes_cli/observability/shared_metrics.py:53` | `key` TEXT, `value` TEXT |
| `counter_aggregates` · `hermes_cli/observability/shared_metrics.py:59` | `period_start` TEXT, `metric_name` TEXT, `hermes_version` TEXT, `os_family` TEXT, `architecture` TEXT |
| ↳ | `install_method` TEXT, `dimensions_json` TEXT, `value` INTEGER, `packaged_value` INTEGER |
| `package_outbox` · `hermes_cli/observability/shared_metrics.py:76` | `package_id` TEXT, `period_start` TEXT, `period_end` TEXT, `payload_json` TEXT, `created_at` TEXT |
| ↳ | `exported_at` TEXT |
| `send_consent_windows` · `hermes_cli/observability/shared_metrics.py:91` | `opened_at` TEXT, `last_confirmed_at` TEXT, `closed_at` TEXT |
| `consent_marks` · `hermes_cli/observability/shared_metrics.py:98` | `name` TEXT, `stamp` TEXT |

### 5.9 Extension-owned SQLite, backups, and recovery

| Store | Scope and schema evidence |
|---|---|
| `memory_store.db` | Default path of the catalog-installed `hermes-memory-store` provider. Stores facts and entities. Exact tables/columns are **UNVERIFIED** in this checkout. See `website/docs/user-guide/features/memory-providers.md:580` and the catalog entry. |
| `plugin-data/<name>/data.db` | Default file from `plugins/plugin_storage.py:37 plugin_db`. The caller can choose another database filename. Application tables are defined by the consuming plugin. Arbitrary external schemas are **UNVERIFIED**. |
| `platforms/matrix/store/crypto.db` | Matrix E2EE store. Legacy directory can be `matrix/store/`. `plugins/platforms/matrix/adapter.py:1066` delegates DDL to mautrix `PgCryptoStore`. The adapter queries `crypto_olm_session`, `crypto_megolm_inbound_session`, and `crypto_megolm_outbound_session` with `account_id, session_id, session`. The full dependency schema is **UNVERIFIED**. See `:681` and `:902`. |
| Backup copies | Backups or snapshots can contain copies of `state.db`, `shared-state.db`, and other stores. Their schema follows the source copied. See `hermes_cli/backup.py`, `hermes_cli/backup_restore.py`, and `hermes_cli/backup_sqlite.py`. |
| Recovered or salvage copies | Recovery can create reconstructed state and a `lost_and_found.db` side artifact. Salvage data is diagnostic. The recovered destination uses the state schema. See `persistence/sqlite/admin/{_recovery,_lost_and_found}.py`. |
| Legacy names and isolated fixtures | Profile clone exclusions include `hermes_state.db`. Its active writer and exact legacy schema are **UNVERIFIED**. Eval DBs and temporary copies follow each harness's own schema. |

SQLite databases can have `-wal` and `-shm` sidecars. Home backups and recovery distinguish an active store from copied or staged data.
Browser-owned profile databases can also be read by some backends. Their schemas belong to the browser.

### 5.10 Config, identity, and credentials

| File or directory | Data shape and owner |
|---|---|
| `config.yaml` | Profile mapping. Common blocks include `model`, `agent`, `memory`, `context`, `terminal`, `mcp_servers`, `plugins`, `approvals`, `skills`, `cron`, `dashboard`, and platform settings. Use `hermes_cli/config_defaults.py` and `cli-config.yaml.example` as field references. |
| `.env` | Key/value environment text for credentials and explicit overrides. Parsed with scope and precedence in `agent/secret_scope.py:391` and `:435`. |
| `auth.json` | Versioned JSON with `version`, `providers` by provider ID, and optional `credential_pool` state. Provider grant/token payloads are family-specific. See `hermes_cli/auth.py:725`. |
| `profile.yaml` | Metadata such as `description`, `description_auto`, `display_name`, `previous_names`, and `ui_meta`. Bot title can be read from `ui_meta.hermes-bots.title`. See `hermes_cli/profiles.py:882 read_profile_meta`. |
| `SOUL.md` | Persona prose read near session setup and included in identity context. See `agent/prompt_builder.py:1523`. |
| `profiles/<slug>/` | Named home. Profile-resident files use the same basic shapes. Root/shared resources have explicit exceptions. |
| `vault/vault.json.enc` | Encrypted credential payload. `vault/vault.key` supplies the local key, or `vault/vault.keyref` refers to a keychain entry. See `agent/vault_store.py:209`. |
| `mcp-tokens/` | Profile-scoped OAuth token/client material for MCP. The per-server file shape follows the OAuth store. See `tools/mcp_oauth.py:228` and its storage helpers. |
| `platforms/pairing/`, legacy `pairing/` | Per-platform pending and approved JSON plus rate/decline state. Pending records are keyed by request ID and contain `hash, salt, user_id, user_name, created_at`. Approved records are keyed by user ID and contain `user_name, approved_at`. See `gateway/pairing.py:336`, `:449`, and `:505`. |

### 5.11 Skills, memory, and plugin files

| File or directory | Data shape and owner |
|---|---|
| `memories/MEMORY.md`, `memories/USER.md` | Separate bounded text stores. Entries are joined by a line containing `§`. See `tools/memory_tool_store.py` and Section 4.3. |
| `skills/<category>/<name>/SKILL.md` or `skills/<name>/SKILL.md` | YAML header plus Markdown procedure. Header may include `name, description, version, author, license, platforms, metadata.hermes`. See `skills/AGENTS.md`. |
| `skills/.bundled_manifest` | Name-to-source-hash provenance used by sync. See `tools/skills_sync.py:115 _read_manifest` and `:161 _write_manifest`. |
| `skills/.usage.json` | Skill usage and lifecycle state keyed by skill identity. Includes counts/timestamps and state such as active, stale, or archived. See `tools/skill_usage.py`. |
| `skills/.curator_state`, `skills/.archive/` | Curator state and restorable archived skills. Curator reports live under `logs/curator/`. See `agent/curator.py:52` and `:478`. |
| `plugins/<id>/` | Installed package content. May include `plugin.yaml` and native code, `plugin.json` portable declarations, skills, dashboard assets/API, and a Desktop UI half. |
| `plugins/.install-metadata.json` | Installer-owned metadata map keyed by plugin. Records source and revision/pin, with a catalog block for catalog installs. See `hermes_cli/plugins_cmd_git.py:34` and `plugins/AGENTS.md`. |
| `cache/plugin-catalog.json` | Profile-cache copy of the catalog payload. See `hermes_cli/plugin_catalog.py:389`. Built-in and fetched rows can feed the same install UI. |
| `plugin-data/<id>/` | Durable file/DB namespace. Native and portable namespace resolution follows the installed manifest type. `state.json` is a JSON key/value object for `ctx.state`. See `hermes_cli/plugins_state.py:134`. |
| `desktop-plugins/<id>/plugin.js` | App-level desktop ESM. Package copies can include `.hermes-package.json`. The Desktop reader consumes `package`, optional `linked` and `source`, and origin fields `repo, catalogName, sha, pin`. See `apps/desktop/src/contrib/runtime-loader.ts:647`. |
| `plugins/<id>/dashboard/manifest.json` | Browser tab/assets/API contract. The full field list is in Section 6. |
| `locales/<lang>.yaml` and surface variants | Profile translation overlays. Plugin packs and bundled defaults are separate sources. See `agent/AGENTS.md`. |

### 5.12 Scheduling, sessions, and operations files

- **`cron/jobs.json`.** JSON envelope with `jobs` and `updated_at`. See `cron/jobs.py:1566`.
  - Job identity and payload include `id, name, prompt, skills, skill, model, provider, base_url, script, no_agent, monitor_script, monitor_url, monitor_state, context_from`.
  - Schedule and lifecycle include `schedule, schedule_display, repeat, enabled, state, paused_at, paused_reason, created_at, next_run_at`.
  - Repeat has `times` and `completed`. Schedule has `kind` and `display`, plus `run_at` for `once`, `minutes` for `interval`, or `expr` for `cron`. See `cron/jobs.py:784`.
  - Last-run projection includes `last_run_at, last_status, last_error, last_delivery_error, last_delivery_unverified, last_failure, failure_streak`.
  - Routing and execution include `deliver, origin, enabled_toolsets, workdir`.
  - Optional created fields include `attach_to_session, reasoning_effort, failure_deliver, interpreter, timezone, grace_minutes, catch_up, wrap_response`. Firing and settlement can add ownership and occurrence fields. See `cron/jobs.py:1775 create_job` and `:2693 claim_job_for_fire`.
- **`cron/output/<job-id>/`.** Timestamped Markdown with run heading, prompt and output/error details where saved. The SQLite ledger tracks execution and delivery status.
- **`cron/ticker_heartbeat`, `cron/ticker_last_success`.** Liveness and last successful tick markers. See `cron/jobs.py:105`.
- **Kanban board directories.** Named boards use `kanban/boards/<slug>/`. Board-related files include workspaces, worker logs, attachments, and active/default board state. `task_attachments` records metadata and file references. See `hermes_cli/kanban_db.py:576`.
- **`state_meta["goal:<session_id>"]`.** Serialized `GoalState` object. Fields include `goal, status, turns_used, max_turns, created_at, last_turn_at, last_verdict, last_reason, paused_reason, consecutive_parse_failures, consecutive_transport_failures, subgoals, waiting_on_pid, waiting_on_session, waiting_until, waiting_on_delegations, waiting_reason, waiting_since, contract, gates`. The contract carries `outcome, verification, constraints, boundaries, stop_when`. See `hermes_cli/goals.py:287` and `:420`.
- **`sessions/sessions.json`.** Compatibility routing index. A key maps to a serialized session entry with routing ID, session ID, timestamps, and source details where present. See `gateway/session.py` and `gateway/session_persistence.py`.
- **Session JSONL and trajectory artifacts.** Some paths emit session/trajectory records alongside the canonical SQLite history. `agent/trajectory.py:93 save_trajectory` writes a JSONL object with `conversations, timestamp, model, completed`. Its default names are `trajectory_samples.jsonl` and `failed_trajectories.jsonl`. Writer location can depend on caller and configuration.
- **`processes.json`.** Process restart checkpoint. It contains process identity, session/task linkage, and log or handoff pointers where supported. See `tools/process_registry.py:50` and `tools/process_registry_checkpoint.py`.
- **`gateway.pid`, `gateway_state.json`, owner locks and rendezvous markers.** Coordination files bind a process to its profile and expose runtime status. Their lifetimes follow ownership. See `gateway/status.py` and `gateway/run_bootstrap.py`.
- **`logs/`, media and attachment directories.** Logs and artifacts are file-backed. Database rows can refer to retained file paths. Use the producer/adapter to identify the exact per-feature layout.
- **Backups and update snapshots.** Backup archives/snapshots can contain private user state. The backup manifest and restore logic determine which artifacts belong to a snapshot. See `hermes_cli/backup.py:989` and `hermes_cli/backup_restore.py`.

## 6. How a plugin adds a page, tab, or widget

Desktop looks for a module export. The dashboard looks for a JSON manifest and separately loads its browser script.
The Python agent manifest and catalog entry can ship alongside either representation.
Each activates at its own boundary.

### 6.1 Desktop module fields

The desktop UI contract is the default export from `plugin.js`.
Bundled modules can use `plugin.{js,ts,tsx}`. Disk modules are plain ESM.
There is no required Desktop page manifest JSON. A package-copy marker comes from the installer.

| Export field | Required | Meaning |
|---|---|---|
| `id: string` | Yes | Stable slug. Equals the disk folder name. Prefixes contribution IDs and identifies the plugin. |
| `name?: string` | No | Human-readable name. Uses the ID when omitted. |
| `description?: string` | No | One-line inventory description. |
| `defaultEnabled?: boolean` | No | Module preference before a saved choice. The interface default is true. The unified package loader makes its installed UI opt-in. |
| `capabilities?: readonly string[]` | No | Declared sensitive features. `preview.executeJavaScript` requires a matching user grant for the page origin. |
| `register(ctx): void` | Yes | Registers contributions and optional cleanup at activation. |

A contribution has the local `id` and `area`. Optional fields are `title`, `order`, `when`, `enabled`, `render`, and `data`.
The area determines which data fields and renderer it consumes.
The registry adds `source: "plugin:<id>"` and changes the identity to `<id>:<localId>`.

| UI contribution | Exact registration fields |
|---|---|
| Full page | `area: ROUTES_AREA` (`"routes"`), `data: { path }`, `render`. |
| Sidebar navigation | `area: SIDEBAR_NAV_AREA` (`"sidebar.nav"`), `data: { path, label, codicon, tier? }`. Use the page path. |
| Docked pane or tab | `area: PANES_AREA` (`"panes"`), `title`, `render`, `data: { placement, dock?, width?, height? }`. Panes of a placement can be stacked as tabs. |
| Status widget | `area: STATUSBAR_AREAS.left` or `.right` plus `render` or typed status item data. |
| Inline transcript widget | `area: TRANSCRIPT_DIRECTIVE_AREA` (`"transcript.directives"`), `data: { name, render }`. The directive supplies string attributes, source, streaming state, and session ID. |
| Tool media widget | `area: TOOL_MEDIA_RENDERER_AREA` (`"transcript.toolMedia"`), `data: { tools, render }`. It is scoped to the package's eligible tool output. |
| Settings page | `ctx.registerSettingsPage({ id, title, render, icon?, order?, children? })`. The SDK mounts entries in the plugin settings area. |

Source for the export is `apps/desktop/src/contrib/plugin.ts:195`.
Source for the common contribution shape is `apps/desktop/src/contrib/types.ts`.
Source for areas is `apps/desktop/src/sdk/index.ts`, `src/sdk/areas.ts`, and `src/app/routes.ts:88` and `:128` under `apps/desktop/`.
Read `website/docs/developer-guide/desktop-plugin-sdk.md` for area-specific payloads.

### 6.2 Desktop registration to rendering

1. Choose a stable plugin ID and module path.
   - For standalone code the loader looks under `$HERMES_HOME/desktop-plugins/<id>/plugin.js`.
   - For a combined package Electron reconciles a source under `plugins/<id>/desktop/plugin.js`. A root `plugin.js` can take precedence.
   - The app-root copy makes the UI inventory independent of the selected gateway profile.
2. Enable the UI half.
   - Catalog/unified UI can inventory while disabled. Standalone disk behavior respects saved choice and its own defaults.
   - The Python portion has its own per-profile enable switch.
3. Load the default export.
   - `apps/desktop/src/contrib/runtime-loader.ts:393 loadRuntimePlugin` imports and validates the module with its allowed specifiers.
   - `:913 scanDiskPlugins` manages discovery. The runtime loader can dispose and reload a contribution set.
   - `apps/desktop/src/contrib/plugins.ts:29 discoverBundledPlugins` is the Vite-load path for in-tree modules.
4. Register the full route and optional nav item.
   - Use the same stable path in both data payloads.
   - The route resolver can mount the page alone or in a route tile. See `apps/desktop/src/app/contrib/surfaces.tsx:135` and `apps/desktop/src/app/chat/route-tile.tsx:63`.
   - The sidebar uses a live subscription. See `apps/desktop/src/app/chat/sidebar/index.tsx:420`.
5. Register a pane, status item, or widget with its own ID.
   - A pane carries placement and size. The layout manages tab stacking and drag position.
   - A transcript directive matches a full directive paragraph and invokes a component with string attributes. Check attribute types and use the supplied session ID for addressed actions.
   - A tool media renderer projects a tool result. A page-header control can be mount-scoped to the visible page.
6. Use scoped host operations and storage.
   - `ctx.storage` is plugin-local key/value.
   - `ctx.rest` and `ctx.socket` use `/api/plugins/<id>/` on the active scoped backend.
   - A Python router can be exposed via `dashboard/manifest.json` with `name` and `api`, even for a package that only needs a Desktop frontend.
7. Disable or reload.
   - The registry disposes plugin-owned contributions and registered callbacks.
   - Durable data remains available to the owner until its own cleanup path removes it.

The bundled Kanban plugin shows a page, nav, status widget, and palette actions over one backend.
Read `apps/desktop/src/plugins/kanban/plugin.tsx:107` and `plugins/kanban/dashboard/plugin_api.py`.

### 6.3 Dashboard manifest fields

Place the JSON at `plugins/<directory>/dashboard/manifest.json`, relative to the active profile or a recognized bundled root.
The table shows accepted fields. The authoring guide recommends explicitly supplying name, label, tab path, and entry.
The runtime fills defaults for omitted presentation fields.

| Field | Type | Runtime use |
|---|---|---|
| `name` | string | Plugin name in registration and URLs. Defaults to the plugin directory name. It must own the identity and pass name validation. |
| `label` | string | Tab label. Defaults to `name`. |
| `description` | string | Admin/inventory copy. Defaults to empty. |
| `icon` | string | Key in the dashboard's Lucide icon map. Defaults/falls back to `Puzzle`. |
| `version` | string | Presentation version. Defaults to `0.0.0`. |
| `tab` | object | Route and navigation configuration. |
| `tab.path` | string | Route path. Defaults to `/<name>`. |
| `tab.position` | string | `end`, `after:<segment>`, or `before:<segment>`. Defaults to `end`. |
| `tab.override` | string | Built-in path to replace, beginning with `/`. |
| `tab.hidden` | boolean | Omits the nav item. Slot registration and an eligible off-nav route can still work. |
| `slots` | string array | Advertises intended slots. The script also registers each component. |
| `entry` | string | Script path relative to `dashboard/`. Defaults to `dist/index.js`. |
| `css` | string | Optional stylesheet path relative to `dashboard/`. |
| `api` | string | Optional relative module path under `dashboard/`. The module exports `router` as a FastAPI `APIRouter`. |

The scanner constructs metadata such as `source` and `has_api`.
The checkout's defaulting and API-path validation are at `hermes_cli/web_server_dashboard.py:529` and `:597`.
An API-only manifest can provide just its identity and API path.
The browser type also accepts `integrity` and the loader can set it on the script tag.
The scanned backend manifest projection does not forward that field at this snapshot.
See `web/src/plugins/types.ts:30`, `web/src/plugins/usePlugins.ts`, and `hermes_cli/web_server_dashboard.py:597`.

### 6.4 Dashboard discovery to rendering

1. Install the package or use a recognized bundled plugin.
   - `hermes_cli/web_server_dashboard.py:554 _dashboard_plugin_search_dirs` supplies search roots. `:751 _discover_dashboard_plugins` resolves manifests.
   - User, bundled, and opt-in project candidates have source rules. Unique ownership checks reject borrowed identities.
   - A user extension needs the relevant enable state. A disabled row is excluded. Per-profile handling is in `hermes_cli/web_server_plugin_profiles.py`.
2. Publish assets and manifest data.
   - The SPA reads `GET /api/dashboard/plugins`. The server strips internal filesystem details.
   - Assets use `/dashboard-plugins/<name>/<file>` or the profile-qualified equivalent. See `hermes_cli/web_routers/dashboard_ui.py:401` and `:409`.
3. Load the browser bundle and optional CSS.
   - `web/src/plugins/usePlugins.ts:112 usePlugins` handles asset load and profile switching.
   - Consume React and host components from `window.__HERMES_PLUGIN_SDK__`. A small IIFE can use the SDK without bundling React.
4. Register a page.
   - Call `window.__HERMES_PLUGINS__.register(manifestName, Component)`.
   - `web/src/App.tsx:263` builds nav entries and position. Its route handling starts around line 319.
   - `web/src/plugins/PluginPage.tsx` mounts resolved components.
5. Register a widget.
   - Call `window.__HERMES_PLUGINS__.registerSlot(manifestName, slot, Component)`.
   - Use a mounted slot such as `header-right`, `pre-main`, `sessions:top`, or `cron:bottom`. The cockpit layout supplies `sidebar`.
   - `web/src/plugins/slots.ts:125 registerSlot` keeps entries by plugin and slot. `PluginSlot` renders them. `tab.hidden` is useful for a slot-only extension.
6. Mount optional backend endpoints.
   - Export `router` from the declared Python module. The namespace is `/api/plugins/<name>/`.
   - Use `SDK.fetchJSON` for custom browser calls or Desktop's scoped `ctx.rest` for native UI.
   - Runtime enablement, request scope, and selected security mode still gate the request. See `hermes_cli/web_server.py:419` and `hermes_cli/web_server_dashboard.py:1235`.
7. Check teardown and selection.
   - Manifest, component, stylesheet, and slot ownership follow the selected profile.
   - A profile switch clears the old component/slot maps. See `web/src/plugins/registry.ts:71`.

A concrete manifest is `plugins/kanban/dashboard/manifest.json`.
Read `website/docs/user-guide/features/extending-the-dashboard.md` and the unified-package section of the Desktop SDK.

## 7. Copy map for DIFM

This is a proposed adoption order based on the current DIFM plan and Jini checkout.
**Copy** means adopt the architectural boundary with Jini implementations.
**Adapt** means change it for the desktop host and its supported engine adapters.
**Skip** means leave the Hermes subsystem outside the DIFM product scope.
P0 supports foundation and first-release workflows. P1 follows those foundations. P2 is optional or later. A dash means skipped.

`Jini/packages/…` paths identify local seams. A path alone does not establish that the existing package implements the full DIFM behavior.
See [DIFM's plan](../PLAN.md), [DIFM decisions](../DECISIONS.md), and [the prior code walkthrough](hermes-code-walkthrough.md).

| Hermes subsystem or pattern | Decision | DIFM or Jini equivalent | Priority |
|---|---|---|---|
| Gateway-owned runtime with thin clients | Adapt | `DIFM/apps/desktop/src/main/desktop-chat-main.ts` and `Jini/packages/daemon/`. Main owns the local lifetime. Build a sidecar only if later needs warrant it. | P0 |
| Canonical turn/attempt admission | Adapt | `DIFM/apps/desktop/src/main/desktop-agent-turn-policy.ts` and `Jini/packages/daemon/src/store/event-log/`. Build new durable task attempt state in `app.db`. | P0 |
| Hermes interactive agent loop | Skip | Use `Jini/packages/agent-runtime/src/defs/{claude,codex,opencode-acp}/`. Keep the three DIFM interactive engines. | — |
| Provider routing and fallback | Adapt | `Jini/packages/agent-runtime/src/defs/`. Record requested engine, resolved engine session, and attempt outcome. Keep provider fallback policy with the owner of a model-backed background job. | P0 |
| Shared transcript store and replay | Copy | `Jini/packages/chat/src/store/sqlite/schema.ts` and `Jini/packages/daemon/src/store/{agent-sessions,event-log}/` over `chats.db`. Preserve durable IDs at the host boundary. | P0 |
| FTS-backed session recall | Adapt | `Jini/packages/chat/src/store/sql/` and `Jini/packages/search/`. Build a bounded host search view over `chats.db`. Make source IDs available to UI and engine tools. | P1 |
| Conversation and tool context snapshots | Adapt | `DIFM/apps/desktop/src/main/desktop-agent-runtime.ts` and `Jini/packages/daemon/src/`. Freeze admitted guidance and visible tools at supported engine boundaries. | P0 |
| Scoped tool registry and execution | Copy | `Jini/packages/mcp/src/federation/` and `Jini/packages/daemon/src/tool-executor-approval.ts`. Expose a scoped MCP bridge to each supported engine. | P0 |
| Approval tickets and effect receipts | Adapt | `Jini/packages/core/src/approval.ts`, `Jini/packages/daemon/src/tool-executor-approval.ts`, and build new redacted receipts in `app.db`. Bind actions to their exact intent and scope. | P0 |
| Terminal execution substrates | Adapt | `Jini/packages/platform/src/child-environment.ts` and `Jini/packages/sandbox/src/`. Keep engine permissions and restricted host tool effects explicit. Skip the remote terminal backend matrix for the first release. | P0 |
| Secret routing and redaction | Adapt | `Jini/packages/platform/src/secrets/`, `Jini/packages/oauth/src/`, and `Jini/packages/diagnostics/src/redaction/`. Use OS-backed credentials and store references in app state. | P0 |
| Skill format and progressive loading | Copy | `Jini/packages/agentic/src/skills/{install,tools}/` and `Jini/packages/ui/src/features/skills/`. Pin installed revisions and pass compatible inputs to each engine. | P0 |
| User-approved skill learning | Adapt | `Jini/packages/agentic/src/skills/` and build new proposal/revision history. Inspect a diff before committing a learned procedure. | P1 |
| Skill curator | Adapt | Build new lifecycle checks on skill usage and dependencies. Manual archive and restore are the first useful parts. | P2 |
| Bounded memory digest and scanner | Adapt | `Jini/packages/memory/src/extract-facts.ts` and validation helpers. Build new `app.db` memory tables/FTS and derive the prompt digest. | P1 |
| External memory providers | Skip | Keep DIFM memory app-owned at first. If added later, an opt-in provider would use a new port over `Jini/packages/memory/`. | — |
| Cron clock and durable occurrence claim | Adapt | `Jini/packages/daemon/src/routines/durable-scheduler.ts` and build new schedule/attempt records in `app.db`. Add explicit time, cost, and target bounds. | P1 |
| Script-only scheduled work | Copy | `Jini/packages/daemon/src/routines/` and a typed deterministic Jobs operation. Keep the job's business data in the Jobs store. | P1 |
| Delivery outbox and uncertain outcomes | Copy | Build new `app.db` outbox over `Jini/packages/db/src/kernel/sqlite/` and a Jini scheduler wakeup. Deliver after recording the run outcome. | P1 |
| Messaging gateway and platform adapters | Skip | DIFM stays desktop-first. A future approved notification adapter can integrate through the outbox. | — |
| Pairing and scope principles | Adapt | `DIFM/apps/chrome-extension/` and `DIFM/apps/chrome-native-host/`. Build new per-profile pairing and per-tab grants using the existing Chrome design. | P1 |
| Plugin catalog with immutable pins and provenance | Copy | `Jini/packages/plugin-catalog/catalog.json` and build new install/enable/grant state in `app.db`. Keep update and removal semantics visible. | P0 |
| Python plugin context and loader | Adapt | `Jini/packages/agent-plugins/src/{manifest.ts,lifecycle/}` for agent plugins and `Jini/packages/plugins/src/host/` for regular plugins. Keep lifecycle cleanup and ability checks. | P0 |
| Per-plugin durable storage | Copy | `Jini/packages/db/src/kernel/sqlite/` plus a build-new typed migration and access bridge. Jobs data belongs in `plugins/jobs/jobs.db` under the current plan. | P0 |
| MCP external client and discovery | Adapt | `Jini/packages/mcp/src/{external,federation}/` and `Jini/packages/oauth/src/`. Keep connection, sign-in, and tool grants separately visible. | P0 |
| Internal MCP tool export to engines | Adapt | `Jini/packages/mcp/src/server/` and the host bridge under `Jini/packages/daemon/`. Verify scoping and revocation with all default adapters. | P0 |
| User-facing public MCP server | Adapt | `Jini/packages/mcp/src/server/` plus build-new caller identity and separate tool exposure. A later feature under the current plan. | P2 |
| Electron main/preload authority | Copy | `DIFM/apps/desktop/src/{main,preload,contracts}/` and `Jini/packages/desktop-host/src/electron/`. Keep a small bridge and validate sender identity. | P0 |
| Desktop routes and sidebar contributions | Adapt | `DIFM/apps/desktop/src/renderer/nav/`, `Jini/packages/admin/src/core/`, and `Jini/packages/plugins/src/host/contributions.ts`. Build new page/nav integration over stable IDs. | P0 |
| User-created navigation and pages | Adapt | Build new `app.db` page definitions, nav order, visibility, and stable route IDs. Use the existing DIFM nav projection plus Jini interactive UI registration. | P0 |
| Renderer widgets and inline tool cards | Adapt | `Jini/packages/ui/src/features/{mcp-ui,interactive-ui}/`. Use validated data and typed actions. Start with document/table and approved chart or status widgets. | P0 |
| Arbitrary disk JavaScript plugins | Skip | Reviewed bundled regular plugins and Jini portable agent plugins are the initial trust model. | — |
| Web dashboard and PTY chat | Skip | `DIFM/apps/desktop/src/renderer/` and Jini chat/UI serve the initial product. The contribution/slot pattern is useful in the native shell. | — |
| Config layering and profile scope | Adapt | Build new `app.db` profile/settings layer around the current host. Use `Jini/packages/platform/src/secrets/` for credentials and Jini session/run context for grants. | P0 |
| Kanban-style task, attempt, and evidence records | Adapt | `Jini/packages/db/src/kernel/sqlite/` and `Jini/packages/artifacts/src/store.ts`. Build new task views and stable state transitions. Jobs business objects remain plugin-owned. | P0 |
| Goal budgets and deterministic completion checks | Adapt | Build new task/check state over `Jini/packages/daemon/src/routines/` and `Jini/packages/db/src/kernel/`. Add bounded background follow-through after the first task flow is stable. | P1 |
| Verification probes and trajectory evidence | Copy | `Jini/packages/diagnostics/src/` plus build-new DIFM adapter/approval/recovery scenarios using redacted fixtures. | P0 |

The proposed split keeps task-level coordination, grants, settings, and saved page definitions in `app.db`.
It keeps transcripts, run events, and native engine session links in `chats.db`.
Business state owned by the Jobs plugin follows the plugin-owned SQLite design in the plan.
The current Desktop scaffold wires a JSON conversation store and in-memory events at `DIFM/apps/desktop/src/main/desktop-chat-main.ts:36` and `:61`.
The source package at Jini commit `2c2961d56e7de567c6c8f90136fb65fd7c6ae8b9` lacks the `./host` export used by DIFM's pinned dependency.
The published dependency's runtime compatibility is **UNVERIFIED** here. See `Jini/packages/daemon/package.json` and `DIFM/apps/desktop/package.json`.

The checked Jini Codex definition uses `exec --json` and `exec resume --json` at `Jini/packages/agent-runtime/src/defs/codex/index.ts:192`.
The plan selects Codex app-server. A suitable shipped bridge for that plan is **UNVERIFIED** here.
Jini's regular manifest claims routes and widgets, but its comments say that some declared surfaces are currently unwired.
Confirm the new DIFM renderer mounting seam before promising manifest-driven pages. See `Jini/packages/plugins/src/host/manifest-types.ts:58`.

## 8. Reading order

Use two workweeks. Keep a short trace on each day.
Trace source and contracts before reading surface-specific variants.
The walkthrough is the companion when a day needs a concrete feature example.

### Week 1 — Run, persist, and recover a turn

#### Day 1 · Draw the process model

- Read the root `AGENTS.md` and `website/docs/developer-guide/architecture.md`.
- Open `pyproject.toml:589`, `hermes_cli/main.py`, and `cli.py:883 HermesCLI`.
- Compare `tui_gateway/AGENTS.md`, `web/AGENTS.md`, and `apps/desktop/src/AGENTS.md`.
- Mark which process owns Python execution for classic CLI, the TUI, web chat, and Desktop.

#### Day 2 · Follow one user message

- Read `agent/AGENTS.md` and `website/docs/developer-guide/agent-loop.md`.
- Follow `run_agent.py:215 AIAgent` to `agent/agent_init.py:2042 init_agent`.
- Follow `agent/turn_facade.py:41 run_conversation` to `agent/conversation_loop.py:1657 _run_conversation_turn`.
- Draw the path for a text response and then add one tool round.

#### Day 3 · Account for every item in the request

- Read `website/docs/developer-guide/prompt-assembly.md` and `context-compression-and-caching.md` there.
- Open `agent/system_prompt.py:770`, `agent/prompt_builder.py:1770`, and `agent/turn_context.py:1205`.
- Trace one persisted user message and one API-only note. Identify the prompt snapshot and tool-schema snapshot.
- Find the policy seam that applies when history approaches the context limit.

#### Day 4 · Trace dispatch and approval

- Read `tools/AGENTS.md` and `website/docs/developer-guide/tools-runtime.md`.
- Follow `agent/turn_tool_round.py:50`, `agent/tool_executor.py:687`, `model_tools.py:918`, and `tools/approval.py:208`.
- Compare an in-process tool, a terminal tool, and an MCP tool. Locate the actual effect in each path.
- Read [the approval example](hermes-code-walkthrough.md#3-approval-for-an-external-action).

#### Day 5 · Read transcripts, generations, and FTS

- Read `website/docs/developer-guide/{session-storage,state-db-recovery,gateway-session-lifecycle}.md`.
- Open `persistence_assembly.py`, `persistence/sqlite/_schema_ddl.py`, and `gateway/session.py`.
- Trace a search hit back to its message ID. Then trace a compression successor through lineage.
- Pair the read with Jini's chat and daemon event-store schema. Sketch the split between `chats.db` and `app.db`.

### Week 2 — Extend the product and move patterns into DIFM

#### Day 6 · Read skills and memory as lifecycle systems

- Read `skills/AGENTS.md`, `tools/skills_tool.py:634`, and `tools/memory_tool_store.py:177`.
- Open `agent/turn_finalizer.py:621` and `agent/background_review.py:1212` and `:1460`.
- Identify which work enters a prompt snapshot, which lands as a file update, and which requires an approved proposal.
- Read [the memory and learning examples](hermes-code-walkthrough.md#4-learn-from-a-completed-task).

#### Day 7 · Learn the plugin registry and MCP boundary

- Read `plugins/AGENTS.md`, `website/docs/developer-guide/plugins/index.md`, and `website/docs/user-guide/features/mcp.md`.
- Trace `hermes_cli/plugins.py` into `hermes_cli/plugins_manifest.py`, `hermes_cli/plugins_loader.py:591`, and `hermes_cli/plugins_context.py`.
- Compare a native plugin, a family-specific provider, and an MCP server.
- Locate the provenance, grant, and unload state for each. Read the Jini regular and agent manifest types beside them.

#### Day 8 · Learn pages, tabs, and widgets

- Read both `apps/desktop/` instruction files and `website/docs/developer-guide/desktop-plugin-sdk.md`.
- Follow `apps/desktop/src/contrib/runtime-loader.ts:393` through the route registry and Kanban plugin.
- Read `web/AGENTS.md` and trace the Kanban dashboard manifest through scan, assets, registry, tab, and API.
- Sketch the same Jobs page as a bundled DIFM contribution and as a rendered user page definition. Preserve stable IDs across both.

#### Day 9 · Follow clock, claims, and follow-through

- Read `cron/AGENTS.md` and `website/docs/developer-guide/cron-internals.md`.
- Follow `cron/scheduler_tick.py:33`, `cron/jobs.py:2693`, and `cron/scheduler.py:2745`.
- Read `hermes_cli/kanban_db.py:2130` and `hermes_cli/goals.py:1077`.
- Draw the durable outcome when a run completes but a delivery is uncertain. Read [the delivery example](hermes-code-walkthrough.md#6-retry-delivery-without-rerunning-the-task).

#### Day 10 · Check boundary parity and select a DIFM slice

- Read `website/docs/developer-guide/{provider-runtime,config-backend,codebase-ownership}.md` and `hermes_cli/AGENTS.md`.
- Read `pm/AGENTS.md` and `hermes_platform/AGENTS.md` for environment ownership and host facts.
- Read `tests/AGENTS.md`, one provider-wire fixture, and one gateway ownership probe in `evals/`.
- Review the Section 7 map. Sketch a reviewed Jobs operation with one stable task, one scoped tool action, a transcript receipt, and a restart outcome.
- Use the earlier [product evidence](hermes-what-people-love.md) to judge which user-visible behavior that slice should demonstrate.
