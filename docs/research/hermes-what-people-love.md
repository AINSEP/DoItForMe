# What people love about Hermes Agent

**2026-11-29** · Research for DoItForMe (DIFM) · Hermes source at [Nous Research commit `64a0dbb`][snapshot]

## TL;DR

- **Users notice what carries over into the next run.** Switchers who prefer Hermes point to memory that is useful without a lot of setup. Hermes keeps short, editable notes separate from full conversations. Some users found its recall worse, so leave important facts visible and correctable. [Switcher thread][switch] · [Memory design][memory] · [Counterexample][memreg]
- **The clearest reason to try Hermes is the repeat-task loop.** A successful workflow can become a readable, reusable skill, and a later correction can improve it. That is product behavior, not model training. OpenClaw now has its own [Skill Workshop][ocwork] and [Dreaming][ocdream]. The meaningful comparison is the daily experience and control over writes. [First impressions][first] · [Hands-on comparison][dream] · [Hermes skills][skills]
- **Some switchers got useful work done with less setup or hand-holding, including on local or smaller models.** This is not a model-quality benchmark. Setup, toolsets, prompt and model choice all matter. Other users found setup confusing or saw heavy token use. [r/LocalLLaMA][localredd] · [r/openclaw test][auton] · [Setup report][setupfr] · [Token thread][tok]
- **Recurring work feels less like babysitting a chat.** Users run scheduled jobs and get the result in a familiar app. Hermes can run a deterministic script without a model call, and its current scheduler records delivery separately. OpenClaw also has schedules and heartbeats. [Deployment review][van] · [Cron internals][crondev] · [OpenClaw automation][ocskills]
- **Self-hosting and surface choice make the assistant easier to live with.** Users choose their provider or local model, use Telegram on the move, and keep a desktop or terminal interface for deeper work. Which product is better depends in part on the specific app or channel needed. [Self-hoster][self] · [Phone workflows][phone] · [Comparison with channel caveats][dream]
- **For DIFM, put durable tasks ahead of autonomous chat.** For Apply to Jobs, the first slice should find and deduplicate listings, let the user accept a match, create reviewable drafts, and require approval before submission. Preserve the task, attempts, outputs and approval in `app.db` and keep transcripts in `chats.db`. Use Jini and the existing Claude Code, Codex and opencode adapters. Hermes is a reference, not a fourth engine. [Kanban patterns][kan] · [Cron internals][crondev] · [Hermes approval design][security]

## Ranked feature map

This is a qualitative map of **103 distinct product behaviors**, not a vote total or a claim that every behavior attracted separate praise. I looked for switcher reports, mixed or negative side-by-sides, user workflows, and official descriptions. The strongest ranks favor independent first-person reports and hands-on comparisons. Vendor descriptions, Reddit roundup posts and indexed video titles get less weight. **Frequently mentioned** and **Recurring** describe the sampled evidence only. **Reported** means there was limited user/reviewer evidence. **Announced/covered** is weaker than firsthand praise. **Documented only** means the feature is real but its popularity is **UNVERIFIED**. Rank numbers are global and jump between category tables. Independent first-person threads and tests carry twice the weight of review or community roundups. Announcements or video metadata are weaker still, and docs-only and context-only citations do not add popularity weight. The rank within a similarly supported tier is approximate.

Code links point to the exact checkout and definitions or entry points, not to a live test. For moved-out features I link the in-repo integration and specify what is **not found in repo**. For Jini, `packages/…` means under the local [Jini checkout][jiniroot] at `2c2961d56e7de567c6c8f90136fb65fd7c6ae8b9`. A related package is not evidence that DIFM already exposes the feature or that all three engines support it.

Coverage limits. Searches for r/selfhosted did not yield a substantial first-hand thread I could use. First-hand self-hosting reports came from [r/hermesagent][self] and [r/AiAutomations][vps]. [GitHub Discussions][ghdisc] could not be confirmed from the web response (404), so GitHub issues and releases are the evidence there. [The original X post][x] was inaccessible directly, so the learning-loop discussion uses [the Reddit mirror][xmirror] as one source, not two. YouTube evidence is limited to indexed titles or descriptions, not viewed transcripts. VantaSoft sells Hermes-based services and discloses use of its own maintained fork. DreamHost sells hosting. Their observations are useful but carry those limits. [VantaSoft disclosure][van] · [DreamHost test setup][dream]

### Memory and continuity

| # | What people like | Evidence and how often seen | Where in Hermes | How it works | DIFM decision |
|---:|---|---|---|---|---|
| 1 | Editable facts and preferences across sessions | Frequently mentioned · [Reddit switcher thread][switch] · [r/LocalLLaMA users][localredd] · [HN user report][hn] · [Reddit OpenClaw-to-Hermes users][toswitch] · [Reddit long-term user check-in][longterm] · [r/openclaw switcher discussion][ocswitch] · [Hongkiat hands-on comparison][hk] · [Hermes memory][memory] | [`tools/memory_tool_store.py`][code-1] · `MemoryStore`<br>[`agent/system_prompt.py`][code-2] · `_memory_parts` | Two profile-scoped Markdown stores separate user preferences from operational facts. Prompt assembly takes a bounded snapshot at session start. | **ADOPT** — Use Jini [`packages/memory/src/note-store.ts`][jini-1] and make job preferences inspectable and editable. |
| 15 | Automatic capture of useful facts after a turn | Recurring · [HN user report][hn] · [Reddit OpenClaw-to-Hermes users][toswitch] · [Reddit mirror of learning-loop X post][xmirror] · [Hermes memory][memory] | [`agent/turn_context.py`][code-3] · `_tick_memory_nudge`<br>[`agent/background_review.py`][code-4] · `spawn_background_review_thread` | A turn counter makes memory review due. A background fork gets a constrained tool surface and can propose changes or write according to policy. | **BORROW-DESIGN** — Use Jini [`packages/memory/src/extract-facts.ts`][jini-2] and `note-upsert.ts`. Capture only confirmed, non-sensitive facts from job runs. |
| 17 | External memory providers including Honcho | Recurring · [HN Honcho thread][honhn] · [r/openclaw switcher discussion][ocswitch] · [Hermes Honcho][honcho] · [Hermes memory providers][memproviders] | [`agent/memory_provider.py`][code-5] · `MemoryProvider`<br>[`agent/memory_manager.py`][code-6] · `MemoryManager.prefetch_all`<br>[`plugin-catalog/honcho.yaml`][code-7] · `name` | The core calls provider hooks for recall and lifecycle events. Honcho is a catalog-installed provider. Its actual provider internals are not found in repo. | **BORROW-DESIGN** — Keep third-party recall optional behind a Jini [`packages/memory`][jini-3] port. Don't transmit candidate history by default. |
| 18 | Store learned notes in Obsidian | Recurring · [HN user report][hn] · [Reddit self-hoster][self] · [Hermes bundled skills catalog][skillcat] | [`skills/note-taking/obsidian/SKILL.md`][code-8] · `name` | This is a bundled procedure for working with an Obsidian vault, separate from Hermes' internal memory store. Users report writing durable notes into vaults. | **BORROW-DESIGN** — Offer export or an opt-in connector. Keep app.db authoritative for DIFM state. |
| 33 | Short, bounded always-on memory | Reported · [VantaSoft deployment review][van] · [Hermes memory][memory] · [Hermes prompt assembly][prompt] | [`tools/memory_tool_store.py`][code-9] · `MemoryStore._char_limit`<br>[`tools/memory_tool_store.py`][code-10] · `MemoryStore.format_for_system_prompt` | Each target has a character budget. The store rejects writes that exceed it and formats a compact block for the prompt. | **BORROW-DESIGN** — Use a per-engine budget over Jini [`packages/memory`][jini-3]. Keep full notes outside prompts. |
| 51 | Recall a past conversation without stuffing it into every prompt | Reported · [Reddit memory and recall megathread][memround] · [Hermes memory][memory] · [Hermes session storage][sessdb] | [`tools/session_search_tool.py`][code-11] · `session_search`<br>[`persistence/sqlite/conversation/_store/search.py`][code-12] · `search_messages` | The tool finds prior messages through SQLite full-text indexes and returns scoped hits or portions of the thread. Search stays out of the prompt unless requested. | **ADOPT** — Expose indexed history over chats.db. Jini [`packages/chat/src/store/sql/store-queries.ts`][jini-4] is the store seam and [`packages/search`][jini-5] has generic search primitives, not a verified equivalent to agent-callable recall. |
| 52 | Resume named conversations | Reported · [Reddit mobile workflow synthesis][phone] · [Hermes sessions][ses] | [`hermes_state.py`][code-13] · `_SessionDB`<br>[`persistence/sqlite/_schema_ddl.py`][code-14] · `SCHEMA_SQL` | Sessions and messages have distinct durable records, with metadata such as title and lineage separate from message content. Resume reuses stored history rather than starting with a blank chat. | **ADOPT** — Jini [`packages/chat/src/store/sql/store.ts`][jini-6] already stores chats. Preserve DIFM task identity when an engine session changes. |
| 53 | Review or reject proposed memory edits | Reported · [Reddit mirror of learning-loop X post][xmirror] · [Hermes memory][memory] | [`tools/memory_tool.py`][code-15] · `_gate_or_stage`<br>[`tools/memory_tool.py`][code-16] · `apply_memory_pending` | Configured write approval stages validated edit operations instead of updating the store immediately. Approval applies the saved operation against the current store. | **ADOPT** — Show old and new values in a DIFM activity card and require approval for sensitive or destructive edits. |

### Skills and self-improvement

| # | What people like | Evidence and how often seen | Where in Hermes | How it works | DIFM decision |
|---:|---|---|---|---|---|
| 2 | Turn a successful workflow into a reusable skill | Frequently mentioned · [HN user report][hn] · [Reddit first-impressions report][first] · [Reddit same-prompt test][day] · [DreamHost side-by-side][dream] · [VantaSoft deployment review][van] · [Hongkiat hands-on comparison][hk] · [Hermes skills][skills] | [`agent/turn_finalizer.py`][code-17] · `finalize_turn`<br>[`agent/background_review.py`][code-18] · `_review_tool_whitelist`<br>[`tools/skill_manager_tool.py`][code-19] · `skill_manage` | When a skill review is due, a restricted after-turn fork looks for a repeatable procedure and can call the skill writer. The result is a reusable file, not updated model weights. | **ADOPT** — Add a reviewed “save as playbook” flow for Apply to Jobs. Jini [`packages/agentic/src/skills`][jini-7] and [`packages/ui/src/features/skills`][jini-8] cover installation and management, not the verified learning loop. |
| 16 | Improve an existing skill after a correction | Recurring · [Reddit first-impressions report][first] · [Reddit mirror of learning-loop X post][xmirror] · [VantaSoft deployment review][van] · [Hermes skills][skills] | [`tools/skill_manager_tool.py`][code-20] · `_patch_skill`<br>[`tools/skill_manager_tool.py`][code-21] · `_record_success` | The manager patches the existing file and records successful mutations. Background review can use the same tool rather than cloning the entire skill. | **BORROW-DESIGN** — Propose a versioned diff against the user's playbook and keep shipped defaults read-only. |
| 34 | Bundled starter skills solve common jobs | Reported · [Tom’s Guide first-person local setup][toms] · [Hermes bundled skills catalog][skillcat] | [`tools/skills_sync.py`][code-22] · `sync_skills`<br>[`skills/productivity/document-to-action-items/SKILL.md`][code-23] · `name` | The bundled tree is synced into the profile's skill set. The document-to-actions skill is a concrete example of a reusable recipe rather than executable engine code. | **ADOPT** — Ship starter job skills with the agent plugin. Jini [`packages/agentic/src/skills/install/install-service.ts`][jini-9] handles installs. |
| 54 | One slash command for a bundle of skills | Reported · [Reddit skill-bundle thread][bundle] · [Hermes skills][skills] | [`agent/skill_bundles.py`][code-24] · `scan_bundles`<br>[`agent/skill_bundles.py`][code-25] · `build_bundle_invocation_message` | The loader discovers bundle definitions and the invocation builds one message from the selected skill instructions. This avoids manually selecting several skills each time. | **BORROW-DESIGN** — Build a single playbook action on a DIFM page, with the exact included steps listed before a run. |
| 55 | Approve skill edits before they land | Reported · [Reddit mirror of learning-loop X post][xmirror] · [Hermes skills][skills] | [`tools/skill_manager_tool.py`][code-26] · `_apply_skill_write_gate`<br>[`tools/skill_manager_tool.py`][code-27] · `apply_skill_pending` | The edit gate can stage operations for review. Approved operations go back through the skill manager's mutation path. | **ADOPT** — Treat playbook edits as proposed changes. Jini [`packages/ui/src/features/skills`][jini-8] can host the UI. |
| 56 | A curator that archives old skills and reviews overlaps | Reported · [Hermes curator][curator] · [Reddit mirror of learning-loop X post][xmirror] | [`agent/curator.py`][code-28] · `run_curator_review`<br>[`tools/skill_usage.py`][code-29] · `is_curation_eligible` | The curator uses age and usage records for lifecycle transitions and can run a separate consolidation pass. Eligibility protects some source-owned skills from curation. | **BORROW-DESIGN** — Suggest cleanup with undo. Do not auto-archive playbooks that an active job routine still calls. |
| 78 | Readable, portable SKILL.md playbooks | Documented only (praise **UNVERIFIED**) · [HN user report (context)][hn] · [Hermes authoring skills][creating] | [`tools/skills_tool.py`][code-30] · `skill_view`<br>[`tools/skill_manager_tool.py`][code-31] · `_validate_frontmatter` | A skill has a short Markdown frontmatter description and a body with instructions. Supporting files can be fetched separately from the main playbook. | **ADOPT** — Use Jini [`packages/agentic/src/skills/install/validation.ts`][jini-10] rather than design a new file format. |
| 79 | Progressive skill loading | Documented only (praise **UNVERIFIED**) · [Hermes skills][skills] · [Hermes prompt assembly][prompt] | [`agent/prompt_builder.py`][code-32] · `build_skills_system_prompt`<br>[`tools/skills_tool.py`][code-30] · `skill_view` | The prompt contains a catalog of names and descriptions. The model loads only a matching procedure and can request its related files as needed. | **BORROW-DESIGN** — Use Jini [`packages/agentic/src/skills/tools/installed-skill-tools.ts`][jini-11] as the seam and check which engines already discover skills natively. |
| 80 | Curator report and backups | Documented only (praise **UNVERIFIED**) · [Hermes curator][curator] | [`agent/curator.py`][code-33] · `_write_run_report`<br>[`agent/curator_backup.py`][code-34] · `snapshot_skills` | The curator records detected changes in a report and maintains a pre-change backup mechanism. A change is inspectable outside the chat that caused it. | **ADOPT** — Store a short change record in app.db and retain previous versions with one-click restore. |
| 81 | Install skills from more than one registry | Documented only (praise **UNVERIFIED**) · [Hermes skills][skills] · [Hermes optional skills catalog][optional] | [`tools/skills_hub_search.py`][code-35] · `unified_search`<br>[`tools/skills_hub_install.py`][code-36] · `install_from_quarantine` | The skill hub separates source search from a staging and install path. Third-party content passes through quarantine before being copied into the active skill tree. | **BORROW-DESIGN** — Jini [`packages/agentic/src/skills/install`][jini-12] already supports GitHub/archive installation. Add source trust and provenance before more registries. |
| 82 | New skills can appear in active chats without rebuilding the full prompt | Documented only (praise **UNVERIFIED**) · [Hermes prompt assembly][prompt] | [`agent/skills_index_delta.py`][code-37] · `stage_skills_index_note` | The turn path stages a delta about catalog changes rather than replacing the original system prompt. This makes a newly available procedure discoverable without a full prompt reset. | **BORROW-DESIGN** — Show a per-run skill revision and let the engine apply it at a supported boundary. |

### Setup, customization and community

| # | What people like | Evidence and how often seen | Where in Hermes | How it works | DIFM decision |
|---:|---|---|---|---|---|
| 3 | Guided quick setup makes the first useful run easier | Frequently mentioned · [Reddit Codex switcher][jump] · [r/LocalLLaMA users][localredd] · [Tom’s Guide first-person local setup][toms] · [Creative Bloq Blender test][creative] · [Reddit first-impressions report][first] · [Hermes quickstart][quick] | [`hermes_cli/setup.py`][code-38] · `run_setup_wizard`<br>[`apps/desktop/src/components/onboarding/index.tsx`][code-39] · `DesktopOnboardingOverlay` | CLI and Desktop collect provider and capability settings in a guided flow. They can leave advanced configuration until later. | **ADOPT** — DIFM should detect installed supported engines and guide one sign-in and one safe task. Jini [`packages/desktop-host/src/node-toolchain/boot-setup.ts`][jini-13] handles host boot setup. |
| 6 | Self-host on a small server or container | Frequently mentioned · [HN user report][hn] · [Reddit self-hoster][self] · [Reddit VPS write-up][vps] · [DreamHost side-by-side][dream] · [Hermes Docker][docker] | [`Dockerfile`][code-40] · `FROM`<br>[`docker-compose.yml`][code-41] · `services`<br>[`gateway/run.py`][code-42] · `GatewayRunner` | The published setup packages a gateway process and mounts durable Hermes data outside the container. Hardware and sustained memory needs vary with the setup. | **SKIP** — DIFM is desktop-first. Avoid making a VPS or always-on container a prerequisite. |
| 13 | Fewer restarts in some switchers’ setups | Recurring · [Reddit first-impressions report][first] · [Reddit same-prompt test][day] · [r/openclaw switcher discussion][ocswitch] · [HN container report (context)][hnrough] · [Hermes gateway internals][gateway] | [`gateway/run.py`][code-42] · `GatewayRunner`<br>[`gateway/restart_loop_guard.py`][code-43] · `check_and_record` | Some users report less babysitting. The runner and restart guard are relevant lifecycle code, not proof that Hermes is more stable in general. Comparative reliability is UNVERIFIED. | **BORROW-DESIGN** — Make recovery and run state visible, and test across OS and engine versions instead of claiming universal stability. |
| 22 | Import persona and state from OpenClaw | Recurring · [DreamHost side-by-side][dream] · [Reddit migration megathread][migr] · [Reddit 21-session migration report][migr21] · [Hermes migrate from OpenClaw][migration] | [`hermes_cli/migrate.py`][code-44] · `cmd_migrate_agent`<br>[`plugin-catalog/agent-importers.yaml`][code-45] · `name` | The release and catalog point to a separately installed importer. The importer implementation is not found in repo at this checkout. Imported data and completeness depend on the migration path. | **BORROW-DESIGN** — Borrow dry-run previews, duplicate detection and skipped-item reports for user exports. Do not build an OpenClaw-specific importer now. |
| 23 | Backups let users move or recover their assistant | Recurring · [Reddit self-hoster][self] · [Reddit browser recovery report][browserwow] · [Hermes backup and transfer][backup] | [`hermes_cli/backup.py`][code-46] · `run_backup`<br>[`hermes_cli/backup.py`][code-47] · `create_quick_snapshot`<br>[`hermes_cli/backup.py`][code-48] · `run_import` | Backup creates a supported archive or a smaller snapshot, and restoration applies it through a separate path. Users need to distinguish application state from secrets. | **ADOPT** — Provide consistent backups of app.db and chats.db with a manifest, a version, and no credentials in exports by default. Jini [`packages/sqlite`][jini-14] is the storage seam. |
| 69 | Customize a persona with an editable SOUL.md | Reported · [Reddit Kanban megathread][kanreddit] · [Hermes personality][person] | [`agent/prompt_builder.py`][code-49] · `load_soul_md`<br>[`agent/system_prompt.py`][code-50] · `_identity_parts` | Prompt assembly reads the selected profile's personality text and makes it part of the session identity. Work instructions and safety policy have separate roles. | **BORROW-DESIGN** — Expose a per-agent voice or preferences field. Keep submission policy separate from persona text. |
| 70 | Read public source and learn from a visible release history | Announced/covered · [Nous team Reddit AMA announcement][ama] · [Nous GitHub releases][release] · [Official Hermes repository][repo] | [`LICENSE`][code-51] · `MIT License`<br>[`.github/workflows/stable-release.yml`][code-52] · `name` | The core license grants reuse under its terms, and public releases and community posts provide a record to inspect. Community responsiveness is not a behavior implemented by a function. | **BORROW-DESIGN** — Publish stable release notes and example plugin recipes. Keep support channels and response expectations explicit. |
| 71 | Community builders can ship opt-in extensions | Reported · [Reddit plugin hackathon winners][hack] · [Official Hermes repository][repo] · [Hermes plugin catalog][catalog] | [`hermes_cli/plugin_catalog.py`][code-53] · `load_catalog`<br>[`hermes_cli/plugins.py`][code-54] · `PluginManager` | External developers can publish a catalog entry or independent plugin. The host installs and discovers extensions through the same contract as other plugins. | **BORROW-DESIGN** — Make an example scaffold and a contribution path with a vetted first-party default. Jini [`packages/plugin-catalog`][jini-15] already defines the list. |

### Scheduling and recurring work

| # | What people like | Evidence and how often seen | Where in Hermes | How it works | DIFM decision |
|---:|---|---|---|---|---|
| 4 | Ask in plain English for a recurring job | Frequently mentioned · [VantaSoft deployment review][van] · [Reddit cron and Kanban workflow report][autodev] · [Reddit phone and low-cost model workflow][blown] · [Reddit self-hoster][self] · [TechRadar workflow testing][tech] · [Hermes scheduling][cron] | [`tools/cronjob_tools.py`][code-55] · `_action_create`<br>[`cron/scheduler.py`][code-56] · `create_job_with_scheduler_registration`<br>[`cron/jobs.py`][code-57] · `create_job` | The model supplies a schedule, prompt and delivery target to a typed tool. The scheduler validates and persists the normalized job so it can run without the chat open. | **ADOPT** — Build over Jini [`packages/daemon/src/routines/durable-scheduler.ts`][jini-16]. Show a confirmation with the next run, task scope and recipient. |
| 7 | Send scheduled output where the user will see it | Recurring · [VantaSoft deployment review][van] · [Reddit cron and Kanban workflow report][autodev] · [Reddit mobile workflow synthesis][phone] · [Reddit self-hoster][self] · [Hermes scheduling][cron] | [`cron/scheduler_delivery.py`][code-58] · `_resolve_delivery_targets`<br>[`cron/scheduler_delivery.py`][code-59] · `_deliver_result` | A job resolves origin, explicit destination or other supported targets, then routes the result through a live adapter or the available delivery path. | **ADOPT** — Use the DIFM task inbox and optional notifications first. Return “run succeeded, delivery failed” as two separate states. |
| 10 | Run a script without paying for a model call | Recurring · [Reddit deterministic cron tip][cronsave] · [Reddit cron and Kanban workflow report][autodev] · [DreamHost side-by-side][dream] · [Hermes model-free cron guide][crononly] | [`cron/scheduler.py`][code-60] · `_run_no_agent_job`<br>[`cron/scheduler_script.py`][code-61] · `_run_job_script` | The no-agent branch runs the configured script and interprets its result without starting an agent conversation. | **ADOPT** — Use typed Jini daemon routines for deterministic polling and deduplication in Apply to Jobs. |
| 57 | Run an agent only when script output warrants it | Reported · [Reddit proactive workflow guide][proactive] · [Hermes script output guide][cronpipe] · [Hermes cron internals][crondev] | [`cron/scheduler.py`][code-62] · `run_job`<br>[`cron/scheduler_script.py`][code-61] · `_run_job_script`<br>[`cron/scheduler_prompt.py`][code-63] · `_build_job_prompt` | A preparatory script can supply fresh input to the prompt. Script-output gating can avoid calling the model when there is nothing to process. | **ADOPT** — Find new listings deterministically, then dispatch only new candidate matches to Claude Code, Codex or opencode. |
| 58 | Proactive heartbeat checks | Reported · [Reddit proactive workflow guide][proactive] · [Hermes heartbeat][heart] | [`gateway/run_heartbeat_restore.py`][code-64] · `restore_heartbeat_watches`<br>[`hermes_cli/heartbeat.py`][code-65] · `HeartbeatManager.due_prompt` | The manager checks whether the current session has a due recurring prompt. The gateway restores active watches after restart. | **BORROW-DESIGN** — Start with explicit user-owned schedules. Only add proactive checks with quiet hours, budgets and a visible off switch. |
| 83 | One-shot reminders, intervals and cron schedules | Documented only (praise **UNVERIFIED**) · [Hermes scheduling][cron] · [Hermes cron internals][crondev] | [`cron/jobs.py`][code-66] · `parse_schedule`<br>[`cron/jobs.py`][code-67] · `compute_next_run` | Different time expressions normalize to a stored schedule. The next timestamp is calculated from that definition and timezone settings. | **ADOPT** — Reuse Jini [`packages/daemon/src/routines/schedule.ts`][jini-17]. Show timezone and daylight-saving behavior in previews. |
| 84 | See missed and reclaimed runs after sleep or restart | Documented only (praise **UNVERIFIED**) · [Hermes cron internals][crondev] | [`cron/jobs.py`][code-68] · `_evaluate_due_job`<br>[`cron/occurrences.py`][code-69] · `unclaimed_pending_slot` | The due scan evaluates lateness and can recover an eligible unclaimed occurrence instead of treating an old timestamp as a new job. | **ADOPT** — DIFM laptops sleep. Decide catch-up per routine and use durable occurrence IDs in app.db. |
| 85 | Retry notification delivery independently of task execution | Documented only (praise **UNVERIFIED**) · [Hermes cron internals][crondev] | [`cron/delivery_queue.py`][code-70] · `enqueue`<br>[`cron/delivery_queue.py`][code-71] · `claim_next`<br>[`cron/delivery_outcome.py`][code-72] · `settle_queued_delivery` | A durable queue records delivery work and claims it separately. The result updates job delivery status without having to regenerate it. | **ADOPT** — Do not rerun an application submission when the status notification fails. Jini [`packages/infra/src/events/outbox/node-scheduler.ts`][jini-18] is related outbox infrastructure. |
| 86 | Start from a ready-made automation blueprint | Documented only (praise **UNVERIFIED**) · [Hermes automation blueprints][blue] · [Hermes scheduling][cron] | [`cron/blueprint_catalog.py`][code-73] · `AutomationBlueprint`<br>[`cron/skill_blueprints.py`][code-74] · `blueprint_to_job_spec` | Blueprint definitions collect parameters and render a schedule and job prompt. The resulting job can be reviewed like any other job. | **ADOPT** — Ship a “find new matches each morning” preset with editable time, criteria and output page. |
| 87 | Recurring instructions invoked manually on demand | Documented only (praise **UNVERIFIED**) · [Hermes scheduling][cron] · [Hermes slash commands][slash] | [`tools/cronjob_tools.py`][code-75] · `_action_run`<br>[`cron/jobs.py`][code-76] · `claim_job_for_fire` | Run-now claims the saved job and dispatches it through the usual run path. It does not need the user to rewrite the prompt or schedule. | **ADOPT** — Put “Run now” and last outcome on the DIFM routine card. Keep the scheduled occurrence distinct. |

### Messaging and remote access

| # | What people like | Evidence and how often seen | Where in Hermes | How it works | DIFM decision |
|---:|---|---|---|---|---|
| 5 | Telegram for quick chat, updates and approvals | Frequently mentioned · [Reddit mobile workflow synthesis][phone] · [Reddit phone and low-cost model workflow][blown] · [Reddit cron and Kanban workflow report][autodev] · [Reddit self-hoster][self] · [Reddit VPS write-up][vps] · [Hermes Telegram][tele] | [`plugins/platforms/telegram/adapter.py`][code-77] · `TelegramAdapter` | The adapter handles Bot API events and maps them to gateway messages. It also renders platform-specific replies and interactive approval controls. | **BORROW-DESIGN** — Consider approval notifications only if mobile demand is clear. Require bound task identity and sign-in. |
| 8 | Use the same assistant from a phone | Recurring · [Reddit mobile workflow synthesis][phone] · [Reddit phone and low-cost model workflow][blown] · [Reddit self-hoster][self] · [Reddit VPS write-up][vps] · [Hermes messaging][msg] | [`gateway/session.py`][code-78] · `SessionStore`<br>[`gateway/platform_registry.py`][code-79] · `PlatformRegistry` | Adapters normalize incoming messages, then the gateway looks up session state from the source. A shared agent installation does not imply one transcript across every unrelated channel. | **BORROW-DESIGN** — Make a remote task inbox optional. Keep desktop as the source of task truth. |
| 25 | Voice input without typing | Reported · [Reddit weekly workflow thread][weekly] · [Reddit phone and low-cost model workflow][blown] · [Hermes voice mode][speech] | [`tools/transcription_tools.py`][code-80] · `transcribe_audio`<br>[`tools/voice_mode.py`][code-81] · `AudioRecorder` | Audio recording or an incoming clip goes through a configured speech-to-text provider and is presented to the agent as text. | **BORROW-DESIGN** — Prefer OS dictation or a Jini capability, then consider hands-free task notes with clear mic state. |
| 35 | Slack as a teammate surface | Reported · [VantaSoft deployment review][van] · [Hermes Slack][slack] | [`plugins/platforms/slack/adapter.py`][code-82] · `SlackAdapter` | The Slack adapter consumes workspace events and returns results in Slack, including threaded context. It mediates chat between the same core and Slack's event model. | **BORROW-DESIGN** — Use opt-in Slack digests via a connector if there is demand, not a core gateway. Jini [`packages/integrations`][jini-19] is the package seam. |
| 36 | Works in WhatsApp | Reported · [Reddit same-prompt test][day] · [Hermes WhatsApp][wa] | [`plugins/platforms/whatsapp/adapter.py`][code-83] · `WhatsAppAdapter` | The Python adapter communicates with a separate local bridge and translates WhatsApp messages into gateway events. | **SKIP** — Pairing, support and a long-lived bridge do not help the first agent plugin. |
| 59 | Discord threads keep different work separate | Reported · [Reddit mobile workflow synthesis][phone] · [Hermes Discord][discord] | [`plugins/platforms/discord/adapter.py`][code-84] · `DiscordAdapter`<br>[`gateway/session.py`][code-85] · `SessionSource` | Discord events preserve channel and thread identity. Session routing uses that metadata so independent threads need not share history. | **SKIP** — Use existing DIFM tasks and user-created pages for isolation. No need for a first-party Discord bot. |
| 60 | A private Matrix option | Reported · [Reddit mobile workflow synthesis][phone] · [Hermes Matrix][matrix] | [`plugins/platforms/matrix/adapter.py`][code-86] · `MatrixAdapter`<br>[`plugins/platforms/matrix/adapter.py`][code-87] · `_create_matrix_session` | The adapter establishes a Matrix session, maps room events, and supports the configured encryption path. This lets users choose their own homeserver. | **SKIP** — Private home-server messaging is outside desktop MVP. |
| 72 | Teams for work conversations | Announced/covered · [Nous Microsoft announcement][enterprise] · [Hermes messaging][msg] | [`plugins/platforms/teams/adapter.py`][code-88] · `TeamsAdapter` | The Teams adapter translates Teams messages into Hermes events and emits responses using the platform transport. Managed enterprise features are separate from the adapter. | **SKIP** — No enterprise chat surface in the first desktop release. |
| 88 | Replies read aloud | Documented only (praise **UNVERIFIED**) · [Hermes voice mode][speech] · [Hermes text-to-speech][tts] | [`tools/tts_tool.py`][code-89] · `text_to_speech_tool` | The text-to-speech tool renders text through the selected provider into a media result, which a supported surface can play or send. | **SKIP** — Desktop accessibility starts with native controls and screen readers. Do not add a second speech stack now. |
| 89 | Run a task from an incoming web event | Documented only (praise **UNVERIFIED**) · [Hermes incoming webhooks][wh] | [`gateway/platforms/webhook.py`][code-90] · `WebhookAdapter`<br>[`gateway/platforms/webhook_delivery.py`][code-91] · `validate_destination` | A configured webhook route receives an event and maps it into a gateway dispatch, with an optional delivery destination. | **BORROW-DESIGN** — Only build authenticated, idempotent integration triggers if Apply to Jobs needs notifications from a supported source. |

### Models, portability and cost

| # | What people like | Evidence and how often seen | Where in Hermes | How it works | DIFM decision |
|---:|---|---|---|---|---|
| 9 | Use local models and keep inference under your control | Recurring · [Reddit switcher thread][switch] · [r/LocalLLaMA users][localredd] · [Tom’s Guide first-person local setup][toms] · [Reddit local-model megathread][localmodels] · [Hermes local models][local] | [`hermes_cli/runtime_provider.py`][code-92] · `_auto_detect_local_model`<br>[`hermes_cli/runtime_provider.py`][code-93] · `resolve_runtime_provider` | Configured compatible endpoints can provide the model and API transport, and Hermes has a path to detect a local model at a local endpoint. Tool quality still depends on the model. | **BORROW-DESIGN** — Use supported local options exposed by opencode and Jini [`packages/agent-runtime`][jini-20]. Do not add Hermes or promise offline agents. |
| 11 | Cheap model for commodity work | Recurring · [HN DeepSeek user][cheap] · [Reddit phone and low-cost model workflow][blown] · [Reddit same-prompt test][day] · [Hermes providers][prov] | [`hermes_cli/models.py`][code-94] · `provider_model_ids`<br>[`hermes_cli/model_switch.py`][code-95] · `switch_model` | The provider catalog and selector permit a user to choose a cheaper model. The reported price is a model/provider observation, not an inherent Hermes saving. | **ADOPT** — Offer a cheap triage option via Jini [`packages/agent-runtime`][jini-20] and require stronger/manual review for submissions. |
| 26 | Choose among API providers instead of locking to one vendor | Reported · [Hongkiat hands-on comparison][hk] · [Reddit same-prompt test][day] · [Composio comparison (context)][composio] · [Hermes providers][prov] | [`hermes_cli/runtime_provider.py`][code-93] · `resolve_runtime_provider`<br>[`hermes_cli/models.py`][code-96] · `list_available_providers` | A resolver selects the provider entry, endpoint, credentials and wire mode. The picker exposes provider entries separately from individual models. | **ADOPT** — Jini [`packages/agent-runtime`][jini-20] and [`packages/provider-plugins`][jini-21] are the right seams. Keep the three supported engines distinct from model providers. |
| 27 | Different model for auxiliary jobs | Reported · [VantaSoft deployment review][van] · [Reddit Kanban megathread][kanreddit] · [Hermes compression and caching][compression] | [`agent/auxiliary_client.py`][code-97] · `get_text_auxiliary_client` | Supporting tasks such as summarization can resolve a separate completion route from the main conversation. Auxiliary usage can therefore have different latency and price. | **BORROW-DESIGN** — Isolate low-cost extraction via Jini [`packages/memory/src/llm-provider.ts`][jini-22]. Do not silently use a different vendor for applicant data. |
| 37 | Reuse a Codex sign-in for agent work | Reported · [Reddit Codex switcher][jump] · [Hermes providers][prov] | [`hermes_cli/runtime_provider.py`][code-98] · `_resolve_oauth_runtime`<br>[`hermes_cli/runtime_provider.py`][code-99] · `_maybe_apply_codex_app_server_runtime` | The resolver can use a provider sign-in and route supported Codex traffic onto its configured runtime. OAuth is not a guarantee that every subscription authorizes every use. | **ADOPT** — Use Jini's native Codex adapter in [`packages/agent-runtime/src/defs`][jini-23] and surface auth failures. Do not handle an engine password in DIFM. |
| 38 | Change model midstream or choose a session model | Reported · [Reddit same-prompt test][day] · [Hermes model configuration][models] | [`hermes_cli/model_switch.py`][code-95] · `switch_model`<br>[`hermes_cli/model_switch.py`][code-100] · `persist_model_selection` | The request is parsed into provider and model choices, resolved to credentials and transport, and can be persisted if the user asks for a default change. | **BORROW-DESIGN** — Offer an explicit engine/model selector per task. Start a new session when a provider change cannot preserve native session state. |
| 39 | Fallback providers for unavailable primary routes | Reported · [Reddit phone and low-cost model workflow][blown] · [Hermes fallback providers][fallback] · [Hermes providers][prov] | [`hermes_cli/runtime_provider.py`][code-101] · `resolve_runtime_with_fallback`<br>[`agent/fallback_cooldown.py`][code-102] · `_arm_rate_limit_cooldown` | The resolver tries an ordered list of eligible routes when the primary is unavailable. Failure paths can cool down a bad route rather than hammering it. | **BORROW-DESIGN** — Allow a user-approved retry with a different engine only before external side effects. Do not mask outages or duplicate writes. |
| 40 | Stable prompt prefixes for cache reuse | Reported · [Reddit same-prompt test][day] · [Reddit Codex switcher (context)][jump] · [Hermes compression and caching][compression] · [Hermes prompt assembly][prompt] | [`agent/system_prompt.py`][code-103] · `build_system_prompt_parts`<br>[`agent/prompt_caching.py`][code-104] · `auto_cache_ttl_for_source` | Hermes separates stable prompt tiers from volatile turn context and can set provider-specific cache behavior. Actual savings depend on the provider and cache lifetime. | **BORROW-DESIGN** — Keep DIFM task metadata compact and stable. Leave prompt-cache manipulation to native engines unless Jini exposes a supported hook. |
| 41 | Lower idle memory in one side-by-side test | Reported · [DreamHost side-by-side][dream] | **not found in repo** | UNVERIFIED as a general advantage. The reviewer measured one configured VM. Multiple processes, model hosts, tools and workloads make this a deployment outcome rather than a single feature. | **BORROW-DESIGN** — Measure DIFM idle and long-run RSS with its real engine mix. Do not turn a third-party result into a product promise. |
| 90 | Credential pooling for quotas | Documented only (praise **UNVERIFIED**) · [Hermes credential pools][pools] | [`agent/credential_pool.py`][code-105] · `CredentialPool`<br>[`agent/credential_pool_selection.py`][code-106] · `CredentialPoolSelectionMixin.select` | The pool tracks selectable credentials and cooldown or exhaustion state. Selection can advance to another eligible entry under the configured policy. | **SKIP** — Let each engine manage its own login and quota. Avoid pooling user credentials in DIFM. |
| 91 | Keep working when a chat gets long | Documented only (praise **UNVERIFIED**) · [Hermes compression and caching][compression] · [Hermes agent loop][loop] | [`agent/context_compressor.py`][code-107] · `ContextCompressor.compress`<br>[`agent/compression_facade.py`][code-108] · `_compress_context` | The default compressor summarizes a middle portion of conversation history and preserves selected early and recent turns. Durable history is separate from the compressed model view. | **BORROW-DESIGN** — Keep accepted criteria, unfinished steps and evidence in app.db. Do not rely only on an engine's compressed chat. |
| 92 | Usage and estimated cost surfaced to the user | Documented only (praise **UNVERIFIED**) · [Hermes model configuration][models] · [Hermes compression and caching][compression] | [`agent/usage_pricing.py`][code-109] · `estimate_usage_cost`<br>[`hermes_cli/commands.py`][code-110] · `COMMAND_REGISTRY` | Provider usage informs token accounting, while status/usage commands expose current or aggregate totals. Costs can be estimates and do not represent a subscription invoice. | **ADOPT** — Reuse Jini [`packages/chat/src/core/turn-usage.ts`][jini-24] for cost aggregation and label whether a value is known, estimated or unreported. |

### Tools and getting work done

| # | What people like | Evidence and how often seen | Where in Hermes | How it works | DIFM decision |
|---:|---|---|---|---|---|
| 12 | Follows through on a well-specified task with less hand-holding | Recurring · [r/openclaw tester][auton] · [r/LocalLLaMA users][localredd] · [Creative Bloq Blender test][creative] · [Hermes agent loop][loop] | [`agent/conversation_loop.py`][code-111] · `run_conversation`<br>[`agent/tool_executor.py`][code-112] · `execute_tool_calls_segmented` | The conversation loop sends tool results back to the model until the turn ends, with checks between phases. Better follow-through is a user impression, not an isolated effect of this loop. | **BORROW-DESIGN** — Build explicit completion conditions, milestones and resume controls around Jini [`packages/agent-runtime`][jini-20]. Never infer approval to submit an application. |
| 19 | Use a screenshot or photo as task input | Recurring · [Reddit phone and low-cost model workflow][blown] · [Reddit workflows and integrations thread][workflow] · [Hermes vision][vision] | [`plugins/platforms/telegram/adapter.py`][code-113] · `TelegramAdapter._route_photo_event`<br>[`tools/vision_tools.py`][code-114] · `vision_analyze_tool` | The Telegram adapter routes photo events and Hermes can attach an image to a supported model path or run a separate vision tool. Tool analysis does not require the user to transcribe the image. | **ADOPT** — Use user-selected attachments through Jini [`packages/artifacts`][jini-25] and engine media support. Avoid sending sensitive screenshots to a surprise provider. |
| 42 | MCP lets users connect their own services | Reported · [Reddit fresh-context MCP report and replies (context)][toolbloat] · [Reddit integration megathread][integrations] · [Composio comparison][composio] · [Hermes MCP][mcp] | [`tools/mcp_tool_discovery.py`][code-115] · `discover_mcp_tools`<br>[`tools/mcp_tool_registration.py`][code-116] · `_register_server_tools` | MCP clients discover remote tool schemas and register them into the agent tool surface, scoped by server and runtime context. | **ADOPT** — Use Jini [`packages/mcp/src/federation`][jini-26] and [`packages/agent-plugins/src/connect/federate-mcp.ts`][jini-27]. Surface connection health and requested permissions. |
| 43 | Search the public web with pluggable providers | Reported · [VantaSoft deployment review][van] · [Hermes web search][web] | [`tools/web_tools.py`][code-117] · `web_search_tool`<br>[`tools/web_tools.py`][code-118] · `_get_search_backend` | One model tool resolves a configured search backend and returns normalized results. A user does not have to change the prompt when switching providers. | **BORROW-DESIGN** — Use Jini [`packages/search`][jini-5] for common models where applicable and a separately authorized search connector for live job sources. |
| 44 | Browser state can survive a model request failure | Reported · [Reddit browser recovery report][browserwow] · [Hermes browser][browser] | [`tools/browser_session.py`][code-119] · `get_session_info`<br>[`tools/browser_session.py`][code-120] · `_create_session_for_key` | The session layer reuses a browser session keyed to a task independently of an individual model request. A user reported continuing precisely where a browser run had stopped after a model API error. | **BORROW-DESIGN** — Read listing pages or prepare drafts with a controlled browser. Require an explicit confirmation before submitting and respect site limits. |
| 45 | Read files and extract document text | Reported · [Creative Bloq Blender test][creative] · [Hermes tool reference][tools] | [`tools/file_tools.py`][code-121] · `read_file_tool`<br>[`tools/file_tools.py`][code-122] · `_read_extracted_document` | The file tool detects supported document types and routes them through an extractor. It clips returned content to keep it usable in a turn. | **ADOPT** — Process the user's own resume and cover letter files via user-selected paths. Jini [`packages/artifacts`][jini-25] is an artifact seam, not a verified document parser. |
| 46 | Limit the tools each task sees | Reported · [Reddit Codex switcher][jump] · [Hermes tool sets][toolsets] | [`toolsets.py`][code-123] · `TOOLSETS`<br>[`tools/registry.py`][code-124] · `ToolRegistry` | Named bundles expand into permitted tools before building the model-facing schemas. Availability checks keep unavailable tools out. | **ADOPT** — Use per-step capability policy with Jini [`packages/plugins/src/glue/capability-gate.ts`][jini-28]; discovery never grants permissions. |
| 47 | Visible checklist for multi-step work | Reported · [Reddit same-prompt test][day] · [Hermes tool reference][tools] | [`tools/todo_tool.py`][code-125] · `TodoStore`<br>[`apps/desktop/src/lib/todos.ts`][code-126] · `parseTodos` | The agent uses a todo store to record item text and state. Desktop normalizes the payload for a checklist presentation. | **ADOPT** — Expose job stages as DIFM task data in app.db. Chat checklists are useful but should not silently advance durable task state. |
| 61 | Find tools on demand when there are many connectors | Reported · [Reddit fresh-context MCP report and replies][toolbloat] · [Hermes tool search][toolsearch] | [`agent/tool_executor.py`][code-127] · `_tool_search_scoped_names`<br>[`agent/tool_executor.py`][code-128] · `_unwrap_tool_search_call` | The tool executor recognizes calls routed through search and checks that the referenced tool belongs to the permitted session scope. | **BORROW-DESIGN** — Index names and descriptions of Jini MCP tools. Load callable schemas lazily only when a supported engine needs them. |
| 93 | Small tool workflows can run without one model call per step | Documented only (praise **UNVERIFIED**) · [Hermes Python tool orchestration][code] · [Hermes tool reference][tools] | [`tools/code_execution_tool.py`][code-129] · `execute_code`<br>[`tools/code_execution_tool.py`][code-130] · `_execute_code_handler` | A bounded script can make several tool calls and return the compact result. Tool policy still applies when dispatching those calls. | **BORROW-DESIGN** — Prefer typed deterministic routines or Jini [`packages/daemon`][jini-29] plus [`packages/sandbox`][jini-30] when isolation is needed. Don't add general Python execution to the app. |
| 94 | A structured clarification instead of guessing | Documented only (praise **UNVERIFIED**) · [Hermes tool reference][tools] · [Hermes Desktop][desktop] | [`tools/clarify_tool.py`][code-131] · `CLARIFY_SCHEMA`<br>[`apps/desktop/src/components/assistant-ui/clarify/pending.tsx`][code-132] · `ClarifyToolPending` | The tool presents a question and options through the active surface and returns a structured answer to the waiting run. | **ADOPT** — Use choice cards for roles, salary ranges or eligibility questions. Preserve the unanswered state on restart. |
| 95 | Review and undo file changes | Documented only (praise **UNVERIFIED**) · [Hermes checkpoints and rollback][checks] | [`agent/checkpoints/manager.py`][code-133] · `CheckpointManager`<br>[`agent/tool_executor.py`][code-134] · `_ensure_file_checkpoint` | Before eligible file writes, Hermes can snapshot the workspace and later offer restoration. This does not undo changes made on remote websites. | **BORROW-DESIGN** — Jini [`packages/chat/src/store/runtime/checkpoint-delta.ts`][jini-31] concerns chat/run state. Add explicit versions for local drafts rather than claim real-world undo. |
| 96 | Artifacts that outlive the chat reply | Documented only (praise **UNVERIFIED**) · [Hermes deliverable mode][deliver] | [`tools/kanban_tools.py`][code-135] · `_handle_complete`<br>[`gateway/kanban_watchers_notifier.py`][code-136] · `_KanbanNotification` | A Kanban worker can attach output paths when completing a card. The notifier can upload those files back to the originating chat as attachments. | **ADOPT** — Use Jini [`packages/artifacts`][jini-25]. Store final resume, cover letter and source links as task outputs with their own version IDs. |

### Task coordination and long-running work

| # | What people like | Evidence and how often seen | Where in Hermes | How it works | DIFM decision |
|---:|---|---|---|---|---|
| 14 | Durable Kanban board for agent work | Recurring · [Reddit cron and Kanban workflow report][autodev] · [Reddit same-prompt test][day] · [Reddit Kanban megathread][kanreddit] · [Reddit Kanban friction (context)][kanfric] · [YouTube desktop widgets and SSH (indexed title)][ytwidgets] · [Hermes Kanban][kan] | [`hermes_cli/kanban_db_connect.py`][code-137] · `connect`<br>[`hermes_cli/kanban_db_dispatch.py`][code-138] · `dispatch_once`<br>[`tools/kanban_tools.py`][code-139] · `_handle_show` | The SQLite board stores tasks and state across processes. A dispatcher claims eligible ready work, and workers update their own tasks through tools. | **ADOPT** — Use app.db for durable task states, attempts and event history. Keep a board optional because DIFM already supports user-creatable pages. |
| 28 | Separate profiles for specialist agents | Reported · [Reddit switcher thread][switch] · [Reddit Kanban megathread][kanreddit] · [Hermes profiles][profiles] | [`hermes_cli/profiles.py`][code-140] · `create_profile`<br>[`hermes_constants.py`][code-141] · `get_hermes_home` | A profile gets a separate home, with its own settings, skills and state. The runtime resolves file paths within the selected home. | **BORROW-DESIGN** — Scope each agent plugin's skills, permissions and app.db records. Keep one desktop shell and the two existing databases. |
| 29 | Delegate short subtasks and get the results back | Reported · [Reddit same-prompt test][day] · [Reddit Kanban megathread][kanreddit] · [Hermes delegation][deleg] | [`tools/delegate_tool.py`][code-142] · `_run_single_child`<br>[`tools/delegate_tool.py`][code-143] · `delegate_task` | The delegation path starts child work with bounded scope and returns a result to the parent turn. It is not the same as a persistent board task. | **BORROW-DESIGN** — Use bounded Jini [`packages/agent-runtime`][jini-20] child runs for parallel matching or document review. Keep side effects with the owning DIFM task. |
| 30 | A blocked task can wait for a person | Reported · [Reddit cron and Kanban workflow report][autodev] · [Reddit Kanban megathread][kanreddit] · [Hermes Kanban][kan] | [`tools/kanban_tools.py`][code-144] · `_handle_block`<br>[`hermes_cli/kanban_db.py`][code-145] · `unblock_task` | A worker can report a blocker instead of marking the task complete. A person can resolve the blocker and return the task to the queue. | **ADOPT** — An unanswered eligibility question should pause, not burn tokens or retry. Offer a clear “what we need from you” card. |
| 48 | A goal carries explicit completion criteria | Reported · [Reddit same-prompt test][day] · [Hermes goals][goals] | [`hermes_cli/goals.py`][code-146] · `GoalContract`<br>[`hermes_cli/goals.py`][code-147] · `GoalManager`<br>[`hermes_cli/goals.py`][code-148] · `run_gate` | The goal lifecycle stores a contract and uses a gate to decide whether work is accepted, needs a follow-up, or stops under its run conditions. | **BORROW-DESIGN** — Offer user-defined acceptance checks on DIFM tasks. Use deterministic checks when possible and time/attempt caps. |
| 62 | Dependencies decide when a task is ready | Reported · [Reddit Kanban megathread][kanreddit] · [Hermes Kanban][kan] · [Hermes Kanban tutorial][kanguide] | [`hermes_cli/kanban_db.py`][code-149] · `link_tasks`<br>[`hermes_cli/kanban_db_dispatch.py`][code-138] · `dispatch_once` | Task links encode prerequisites. The dispatcher can pick ready work once dependencies are satisfied. | **ADOPT** — Draft generation depends on an accepted match, and submission depends on human approval. Keep these transitions in app.db. |
| 63 | Reclaim work after a dead worker | Reported · [Reddit Kanban megathread][kanreddit] · [Hermes Kanban][kan] · [Hermes worker lanes][lanes] | [`hermes_cli/kanban_db_dispatch.py`][code-150] · `detect_stale_running`<br>[`hermes_cli/kanban_db_dispatch.py`][code-151] · `reconcile_orphaned_running` | Dispatch checks for stale or orphaned workers and reconciles their task state. A replacement can take eligible work without losing the task row. | **ADOPT** — Use leases and attempt records. Mark uncertain submissions “needs verification” rather than blindly retrying. |
| 64 | Wait for workers asynchronously instead of blocking chat | Reported · [Reddit Kanban megathread][kanreddit] · [Hermes worker lanes][lanes] | [`hermes_cli/kanban_db_dispatch.py`][code-152] · `_dispatch_lane_task`<br>[`hermes_cli/kanban_worker_client.py`][code-153] · `run` | A worker lane gives background work its own execution context rather than holding the foreground chat open. The board remains independently visible. | **ADOPT** — Reuse Jini [`packages/daemon`][jini-29] and [`packages/chat/src/core/assistant-client/durable-run-subscription.ts`][jini-32] for visible background progress. |

### Desktop, browser app and TUI

| # | What people like | Evidence and how often seen | Where in Hermes | How it works | DIFM decision |
|---:|---|---|---|---|---|
| 20 | Native desktop app avoids the terminal for everyday work | Reported · [Tom’s Guide first-person local setup][toms] · [Reddit mobile workflow synthesis][phone] · [YouTube desktop setup (indexed title)][yt] · [YouTube positive desktop review (indexed title)][ytplus] · [Hermes Desktop][desktop] | [`apps/desktop/electron/main.ts`][code-154] · `continueFirstRunLocalBootstrap`<br>[`apps/desktop/src/components/onboarding/index.tsx`][code-39] · `DesktopOnboardingOverlay` | The Electron shell starts or attaches to the Hermes backend and the renderer walks users through the first-run flow. It is another client of the agent, not a different agent engine. | **ADOPT** — DIFM already uses Electron and Jini [`packages/desktop-host`][jini-33]. Optimize starting a real job task from the first screen. |
| 31 | Third-party clients give users more UI choices | Reported · [Reddit same-prompt test][day] · [Reddit mobile workflow synthesis][phone] | [`hermes_cli/gateway_runtime_attach.py`][code-155] · `attach_gateway`<br>[`gateway/session.py`][code-78] · `SessionStore` | Users preferred third-party interfaces such as Hermes One or Herald in some setups. Those clients’ implementations are not found in repo. Hermes’ own gateway and session routing are the closest relevant interface. | **BORROW-DESIGN** — Document stable Jini task and event interfaces for future clients. Do not build outside clients now. |
| 32 | Desktop workspace in a browser | Reported · [Reddit v0.23 release thread][rd23] · [DreamHost side-by-side][dream] · [Hermes Desktop][desktop] | [`gateway/webapp_listener.py`][code-156] · `webapp_settings`<br>[`hermes_cli/webapp.py`][code-157] · `prepare_webapp_renderer` | The gateway reads opt-in web access settings and hosts the prepared Desktop renderer bundle. The browser connects back to gateway services. | **SKIP** — Do not start a web host in DIFM by default. Keep remote approvals a smaller, separate surface. |
| 50 | One session authority across interfaces | Reported · [Reddit v0.23 release thread][rd23] · [Reddit mobile workflow synthesis][phone] · [Hermes gateway internals][gateway] | [`hermes_cli/gateway_runtime_attach.py`][code-155] · `attach_gateway`<br>[`gateway/session.py`][code-78] · `SessionStore` | Local clients attach to the gateway rather than independently writing session state. The common authority manages session routing and persistence. | **BORROW-DESIGN** — Apply the single-writer idea to DIFM via Jini [`packages/daemon`][jini-29] and [`packages/chat/src/store/sql`][jini-34], keeping engine adapters independent. |
| 66 | Search past chats from the sidebar | Reported · [Reddit mobile workflow synthesis][phone] · [Hermes Desktop][desktop] · [Hermes session storage][sessdb] | [`apps/desktop/src/app/chat/sidebar/use-server-session-search.ts`][code-158] · `useServerSessionSearch`<br>[`persistence/sqlite/conversation/_store/search.py`][code-12] · `search_messages` | Sidebar search calls the backend instead of scanning only the loaded list. SQLite indexes the stored messages for matching. | **ADOPT** — Expose task and transcript search in the same UI, keeping the app.db and chats.db ownership split. |
| 67 | Compact chat while another app is in use | Reported · [Reddit weekly workflow thread][weekly] · [Hermes Desktop][desktop] | [`apps/desktop/src/app/shell/hooks/use-compact-conversation.ts`][code-159] · `useCompactConversation` | The renderer manages a compact conversation presentation that takes up less screen space while the agent remains accessible. | **BORROW-DESIGN** — Try a small task-status or approval view before building a full floating chat window. |
| 75 | Connect Desktop to multiple backends, including remote ones | Announced/covered · [YouTube desktop widgets and SSH (indexed title)][ytwidgets] · [Hermes multi-connection Desktop][multidesk] | [`apps/desktop/electron/connection-registry.ts`][code-160] · `buildAgentRoster`<br>[`apps/desktop/electron/ssh-connection.ts`][code-161] · `SshConnection` | Desktop tracks backend connections separately from session UI and attaches the selected backend. Remote hosts need an authorized connection, not shared credentials pasted into chat. | **BORROW-DESIGN** — Design a connection selector only if users actually need remote engine workers. |
| 76 | Rewind and branch from an earlier message | Announced/covered · [Reddit v0.23 release thread][rd23] · [Hermes Desktop][desktop] | [`apps/desktop/src/app/session/hooks/use-prompt-actions/rewind.ts`][code-162] · `runRewindSubmit`<br>[`persistence/sqlite/conversation/_store/rewind.py`][code-163] · `rewind_user_turn` | The renderer hands the selected point to the backend, where session history can be branched or edited according to the chosen action. It cannot undo a confirmed submission. | **BORROW-DESIGN** — Offer “branch draft” with transcript lineage. Explicitly exclude real-world side effects from undo. |
| 77 | A rich TUI for terminal users | Announced/covered · [Reddit v0.23 release thread][rd23] · [Hermes CLI][cli] | [`ui-tui/src/app.tsx`][code-164] · `App`<br>[`ui-tui/scripts/gateway_bootstrap.py`][code-165] · `bootstrap` | The TUI bootstraps a gateway connection and renders agent events interactively in a terminal client. | **SKIP** — DIFM is a desktop UI. Keep engine CLI compatibility without building another terminal client. |
| 100 | Keyboard command palette for discoverability | Documented only (praise **UNVERIFIED**) · [Hermes Desktop][desktop] · [Hermes slash commands][slash] | [`apps/desktop/src/app/command-palette/index.tsx`][code-166] · `CommandPalette` | The renderer collects available actions and lets users search and run one from the keyboard. | **ADOPT** — Let users jump to their nav pages, a pending job approval or an agent plugin action. Jini [`packages/admin/src/browser/navigation.ts`][jini-35] is related navigation infrastructure. |

### Safety and trust

| # | What people like | Evidence and how often seen | Where in Hermes | How it works | DIFM decision |
|---:|---|---|---|---|---|
| 21 | Approve sensitive tool actions in context | Recurring · [Reddit workflows and integrations thread][workflow] · [Reddit mobile workflow synthesis][phone] · [Reddit plugin hackathon winners][hack] · [Hermes security][security] | [`tools/approval.py`][code-167] · `_run_approval_gate`<br>[`apps/desktop/src/components/assistant-ui/tool/approval.tsx`][code-168] · `ApprovalQueue` | The gate can suspend execution for a decision and the renderer displays pending requests. The decision is resolved against the waiting tool action. | **ADOPT** — Use Jini [`packages/daemon/src/tool-executor-approval.ts`][jini-36] and [`packages/mcp/src/federation/tool-approvals.ts`][jini-37]. Show site, candidate data, and the exact intended action. |
| 49 | Run tools in a separate execution environment | Reported · [Reddit first-impressions report][first] · [Hermes Docker][docker] · [Hermes work machine guide][safetyguide] | [`tools/terminal_tool.py`][code-169] · `_handle_terminal`<br>[`tools/environments/docker.py`][code-170] · `DockerEnvironment` | The terminal tool routes execution to its chosen environment. A container can isolate enabled tooling from parts of the host depending on mounts and runtime settings. | **BORROW-DESIGN** — Use Jini [`packages/sandbox`][jini-30] and engine-native permission controls. Grant only user-picked files instead of mounting the home directory. |
| 68 | Restrict who can reach a chat bot | Reported · [Reddit mobile workflow synthesis][phone] · [Hermes security][security] | [`gateway/pairing.py`][code-171] · `PairingStore`<br>[`gateway/run_inbound.py`][code-172] · `GatewayInboundMixin` | The gateway checks sender access and supports persisted direct-message pairing. It applies inbound policy before treating chat as an authorized user request. | **BORROW-DESIGN** — For remote approval require a signed-in user and an expiring task-scoped token. Do not treat sender names as identity. |
| 101 | Scan skills before trusting them | Documented only (praise **UNVERIFIED**) · [Hermes skills][skills] · [Hermes security][security] | [`tools/skills_guard.py`][code-173] · `scan_skill`<br>[`tools/skills_guard.py`][code-174] · `should_allow_install`<br>[`tools/skills_hub_install.py`][code-175] · `quarantine_bundle` | A staged bundle is scanned and its findings affect the installation decision. These checks help triage risk and do not prove a bundle safe. | **ADOPT** — Add provenance and a reviewable install screen over Jini [`packages/agentic/src/skills/install/validation.ts`][jini-10]. Keep execution permissions separate. |
| 102 | Keep secrets out of displayed tool output | Documented only (praise **UNVERIFIED**) · [Hermes security][security] | [`agent/redact.py`][code-176] · `redact_approval_display`<br>[`agent/redact.py`][code-177] · `redact_sensitive_text` | Redaction helpers mask detected credential-like data before selected output is displayed or logged. Redaction is a backstop, not access control. | **ADOPT** — Keep secrets out of engine context and transcripts first. Use Jini [`packages/agent-plugins/src/connect/credential-save-tool.ts`][jini-38] as the credential-collection seam. |
| 103 | A credential vault separate from the chat | Documented only (praise **UNVERIFIED**) · [Hermes credential vault][vault] · [Hermes security][security] | [`agent/vault_store.py`][code-178] · `VaultStore`<br>[`agent/vault_store.py`][code-179] · `get_vault_store` | The vault exposes metadata and protected credential operations as distinct paths. An agent does not need an unrestricted plaintext listing to use a configured item. | **BORROW-DESIGN** — Use OS-backed secure storage and existing Jini connection flows, never chats.db for credentials. |

### Plugins and catalogs

| # | What people like | Evidence and how often seen | Where in Hermes | How it works | DIFM decision |
|---:|---|---|---|---|---|
| 24 | A catalog makes capability discovery easier | Reported · [Tom’s Guide first-person local setup][toms] · [Reddit integration megathread][integrations] · [Nous GitHub releases][release] · [Hermes plugin catalog][catalog] | [`hermes_cli/plugin_catalog.py`][code-180] · `load_catalog_live`<br>[`apps/desktop/src/app/capabilities/catalog/catalog-browser.tsx`][code-181] · `CatalogBrowser` | Catalog files describe plugins and the live loader can supplement bundled metadata. Desktop browses those entries and hands install actions off to its installer. | **ADOPT** — Use Jini [`packages/plugin-catalog/catalog.json`][jini-39] and [`packages/agent-plugins`][jini-40]; surface capabilities and provenance during install. |
| 65 | Extend the agent without changing core | Reported · [Reddit plugin hackathon winners][hack] · [Hermes plugins][plugins] · [Hermes plugin public API][plugapi] | [`hermes_cli/plugins.py`][code-54] · `PluginManager`<br>[`hermes_cli/plugins.py`][code-182] · `LoadedPlugin` | The plugin manager discovers and registers enabled packages against the runtime's extension surfaces. Different plugin kinds can contribute different capabilities. | **ADOPT** — Use Jini [`packages/plugins`][jini-41] and [`packages/agent-plugins`][jini-40]; make Apply to Jobs a reference agent plugin, not special-case core code. |
| 73 | Plugin UI can add widgets or its own views | Announced/covered · [YouTube desktop widgets and SSH (indexed title)][ytwidgets] · [Hermes Desktop plugin SDK][desksdk] | [`apps/desktop/src/contrib/plugin.ts`][code-183] · `HermesPlugin`<br>[`apps/desktop/src/contrib/plugin.ts`][code-184] · `PluginContribution` | The renderer SDK exposes host extension points so a plugin can register UI contributions without forking the app. The contribution type defines what the app can mount. | **BORROW-DESIGN** — Build on DIFM's user-creatable nav and pages. Use Jini [`packages/plugins/src/glue`][jini-42] and [`packages/agentic/src/core/page-navigation.ts`][jini-43] where appropriate. |
| 74 | Share a good workflow with teammates | Announced/covered · [Nous Microsoft announcement][enterprise] | **not found in repo** | The announcement describes managed Collective Wisdom for sharing learned skills. No matching implementation of that managed service was confirmed in the shallow checkout. | **BORROW-DESIGN** — Consider export or sharing of redacted playbooks later. Never share applicant documents or history by default. |
| 97 | Hooks at useful lifecycle points | Documented only (praise **UNVERIFIED**) · [Hermes hooks][hooks] · [Hermes plugin public API][plugapi] | [`gateway/hooks.py`][code-185] · `HookRegistry`<br>[`hermes_cli/plugins.py`][code-186] · `_dispatch_pre_tool_call_hooks` | Hooks subscribe to lifecycle events, and plugin dispatch can inspect a tool action before it runs. Event hooks are separate from the model prompt. | **ADOPT** — Use Jini [`packages/plugins/src/glue/attachment-points/events.ts`][jini-44]. Publish task started, waiting, finished and failed with stable IDs. |
| 98 | Different plugin kinds without a single kitchen-sink API | Documented only (praise **UNVERIFIED**) · [Hermes plugins][plugins] · [Hermes built-in plugins][builtins] | [`hermes_cli/plugins.py`][code-54] · `PluginManager`<br>[`agent/memory_provider.py`][code-5] · `MemoryProvider`<br>[`gateway/platform_registry.py`][code-79] · `PlatformRegistry` | Plugins are routed into capability-specific registries such as providers and platforms. The runtime can load only relevant edges of the system. | **BORROW-DESIGN** — Jini [`packages/capability-providers`][jini-45], [`packages/provider-plugins`][jini-21], and [`packages/agent-plugins`][jini-40] already supply useful boundaries. |
| 99 | A catalog can advertise what a plugin will bring | Documented only (praise **UNVERIFIED**) · [Hermes plugin catalog][catalog] · [Hermes plugin public API][plugapi] | [`hermes_cli/plugin_catalog.py`][code-187] · `CatalogCapabilities`<br>[`hermes_cli/plugin_catalog.py`][code-188] · `PluginCatalogEntry` | Typed catalog entries carry declared categories and capability metadata separately from installed runtime objects. This supports browse-before-enable. | **ADOPT** — Show tool scopes, data destinations and trust tier before granting access. Jini [`packages/plugin-catalog`][jini-15] is the catalog base. |

## Hermes vs OpenClaw

| What actually differs | What it means in practice |
|---|---|
| **The learning experience, not the existence of learning.** Hermes runs bounded after-turn reviews that can write or stage Markdown facts and skills. It has a curator for skill lifecycle and an explicit tool for transcript recall. | Switchers often describe the combination as easier to benefit from right away. One user liked Hermes’ automatic pattern recognition but preferred OpenClaw’s requirement to approve learned skills in their setup. OpenClaw also has background memory consolidation, memory search and skill drafts with review and undo. Do not reuse the older claim that OpenClaw only remembers what the user types into a file. [Hermes skills][skills] · [Reddit firsthand][first] · [Same-prompt skill comparison][day] · [Hongkiat comparison][hk] · [OpenClaw Dreaming][ocdream] · [OpenClaw Skill Workshop][ocwork] · [OpenClaw memory][ocmemory] |
| **A native desktop client and a specific model/tool fit.** Hermes has an Electron workspace as well as a CLI, TUI and messaging adapters. Some testers liked its response on the same smaller model, local setup, or Codex connection. | Pick a representative task and run both with the same model, permissions and cost accounting. The Reddit same-prompt test is one user's workload, and the report of higher autonomy came with a token-cost complaint. OpenClaw has its own UI and provider support. [Hermes Desktop][desktop] · [Same-prompt day test][day] · [r/openclaw tester][auton] · [Codex switcher][jump] · [OpenClaw comparison and docs][occompare] |
| **The exact channels and delivery workflows differ.** Both can run on a schedule and talk in common chat apps. OpenClaw documents channels such as Nextcloud Talk and Twitch. Hermes documents options such as conversational email and ntfy, and users often mention Telegram and Discord. | Compare the actual workflows and channels you need, not a platform count. For laptop automation, test scheduling through sleep, recovery and delivery on a dead destination. [OpenClaw comparison][occompare] · [Hermes messaging][msg] · [Phone users][phone] · [Cron internals][crondev] |
| **Hermes exposes two kinds of delegation.** A short child run returns to the current conversation. Work that has to wait, recover or cross profiles can live on a durable Kanban board. | Useful for task-centric products, but some Hermes users found the board hard to set up. This is a concrete Hermes design reference, not a claim that OpenClaw cannot coordinate multiple agents. [Hermes delegation][deleg] · [Board reference][kan] · [User friction][kanfric] · [OpenClaw comparison][occompare] |
| **You can switch in either direction, and neither wins on cost or reliability universally.** DreamHost tried both migrations and measured lower Hermes idle memory in its test setup. Others reported big token bills or preferred OpenClaw for their own work. The one-day tester picked Hermes largely for third-party desktop clients, not because the official UI was uniformly better. | Treat migrations as best-effort with previews and backup. Check the current importer, not an April command with old defaults. Blanket claims that Hermes is cheaper, faster, safer or more reliable are **UNVERIFIED**. [DreamHost migration and memory test][dream] · [Current Hermes migration guide][migration] · [Composio comparison][composio] · [Reddit token report][tok] · [Same-prompt day test][day] |

## Top complaints

These are reported failures or tradeoffs. Whether the bugs still reproduce at the pinned commit is **UNVERIFIED**. GitHub entries can be fixed, closed or version-specific. The **DIFM response** says whether the failure is relevant and what to avoid.

| # | Complaint and evidence | DIFM response |
|---:|---|---|
| 1 | **Token use can be surprising.** Switchers report high input-token use even for simple prompts. [High-token thread][tok] · [Same-model comparison][auton] · [Codex switcher comments][jump] | **Avoid.** Show per-run usage, tool count and limits. Keep skill and history context narrow. |
| 2 | **Memory can miss what matters.** A switcher disliked its recall, and a company running Hermes reports short notes and occasional wrong ones. [Switcher regret][memreg] · [Deployment review][van] · [Long-term user check-in][longterm] | **Avoid.** Store source links and last confirmation. Never silently infer eligibility or consent from recall. |
| 3 | **Correcting a fact that got copied into skills is tedious.** A request asks for one correction to cover memory and skills. [Issue #143221][fact] | **Avoid.** Reference shared facts by ID and display which playbooks would change. |
| 4 | **Learned edits can overwrite valued playbooks.** A reporter observed the background reviewer and curator overwriting bundled or hub content in their version. [Issue #20273][clobber] | **Avoid.** Separate immutable plugin assets from user edits and require approval to replace active versions. |
| 5 | **Setting it up can take too much trial and error.** A user reported confusing instructions, while a LocalLLaMA commenter hit an unclear setup loop. [Setup frustration][setupfr] · [LocalLLaMA thread][localredd] | **Avoid.** Detect engines, show the failing check, preserve partial setup and offer a safe first task. |
| 6 | **Container skills may need extra dependencies.** One switcher liked Hermes but moved away from their initial Docker setup because skills needed additional binaries. [First-impressions report][first] | **Avoid.** Declare prerequisites and report whether an optional tool works before advertising it. |
| 7 | **The non-terminal UI experience is uneven.** A user who tried the dashboard, Desktop, and separate Web UI found a different deal-breaker in each. [GUI comparison complaint][roughui] | **Avoid.** Make desktop the supported reference surface and test essential workflows there end to end. |
| 8 | **Kanban can feel like too much setup for a small task.** Users report multiple failed attempts or uncertainty about when to use it. [Kanban discussion][kanfric] | **Avoid.** Start from one task and promote to a board only when there is enough work to need it. |
| 9 | **A scheduled job may deliver twice.** A Windows report describes overlapping desktop and gateway tickers. [Issue #57191][double] | **Avoid.** One authority and idempotency keys for each occurrence and each side effect. |
| 10 | **A scheduled job may finish without a visible result.** A Windows Desktop user describes successful execution with no output delivery. [Issue #77361][nodlv] | **Avoid.** Store artifacts before notification. Show run and delivery status separately. |
| 11 | **A temporary notification outage can drop a result.** A feature request asks for retries after transient delivery errors. The newer code has a dedicated delivery queue, so the original behavior is not presumed current. [Issue #13566][retry] · [Cron internals][crondev] | **Avoid.** Retry delivery only, with cap and history. Never repeat the external action to make a notification appear. |
| 12 | **A scheduled run can cross a profile boundary in a reported configuration.** The reporter saw the wrong profile's jobs use another bot's delivery identity. [Issue #99028][scopen] | **Avoid.** Persist and verify owner scope all the way from enqueue to worker to notification. |
| 13 | **A model API call can stall the gateway.** An issue describes an apparent hang when a provider never returned. [Issue #89297][hung] | **Avoid.** Use cancellable calls, deadlines and separate worker health from UI health. |
| 14 | **Long-running resource growth can make the machine unresponsive.** A version-specific gateway report describes a severe RSS spike. [Issue #81625][ram] | **Avoid.** Put worker limits, cleanup and real idle/long-run checks in the release checklist. |
| 15 | **Compaction can look like a stuck chat or a misleading outage.** A reporter describes failure in auxiliary compression that surfaced as a confusing partial outage. [Issue #14722][compbug] | **Avoid.** Give compaction a distinct, recoverable state. Keep task milestone data outside the transcript. |
| 16 | **A client/backend update mismatch can break approvals.** A packaged Desktop report connects failed approvals with inconsistent protocol versions. [Issue #118070][apbug] | **Avoid.** Negotiate protocol capabilities and fail closed on external write requests if the approval channel is unavailable. |
| 17 | **Local model access is not the same as correct tool calling.** An Ollama report describes a command succeeding without the result reaching the model as expected. [Issue #63477][ollbug] | **Avoid.** Test tool-result round trips per native engine/model combination, and show what action actually happened. |
| 18 | **A single MCP timeout can take away a whole toolset.** A reporter describes needing a gateway restart to recover. [Issue #88661][mcpbug] | **Avoid.** Give connectors explicit degraded states and isolated, bounded reconnects. |
| 19 | **MCP sign-in can time out before a person finishes.** A reported interactive OAuth attempt hit a generic startup timeout. [Issue #50485][oauthbug] | **Avoid.** Separate network deadlines from the human sign-in window and allow restart without losing intent. |
| 20 | **The Windows gateway service has its own lifecycle failures.** A Windows launcher report describes a long event-loop freeze before a forced exit. [Issue #120356][winbug] | **Avoid the pattern.** Test browser login, startup, resume from sleep and shutdown on supported Windows builds. |
| 21 | **Migration is not a perfect clone.** The megathread describes manual-review cases. A separate issue asks for a clearer warning if the source is still running. [Migration megathread][migr] · [Issue #7907][migrbug] | **Avoid.** Preview imports, show skips and collisions, and avoid writing to a source app that may still be active. |
| 22 | **A large connector can consume the opening context.** A user traced repeated compaction in a fresh message thread to one MCP server advertising a large tool surface. The numbers are specific to that setup. [Fresh-context MCP report][toolbloat] | **Avoid.** Use allowlisted per-task tools or discovery on demand and diagnose context by source. |

## Top 10 to study first in the code

Hermes paths are listed in reading order. The order below is DIFM priority, not popularity.

1. **Durable task state and dependencies** — [`hermes_cli/kanban_db_connect.py`][code-137] · `connect` → [`hermes_cli/kanban_db.py`][code-149] · `link_tasks` → [`hermes_cli/kanban_db_dispatch.py`][code-138] · `dispatch_once` → [`tools/kanban_tools.py`][code-135] · `_handle_complete`. Start with the store, then follow state transitions into dispatch and completion. Put DIFM tasks, attempts and artifact IDs in app.db, not in the transcript. See [Kanban][kan].

2. **Scheduled, model-free job discovery** — [`tools/cronjob_tools.py`][code-55] · `_action_create` → [`cron/jobs.py`][code-57] · `create_job` → [`cron/scheduler_tick.py`][code-189] · `tick` → [`cron/scheduler.py`][code-60] · `_run_no_agent_job` → [`cron/scheduler_script.py`][code-61] · `_run_job_script`. Follow one scheduled occurrence from creation to execution. Use Jini [`packages/daemon/src/routines/durable-scheduler.ts`][jini-16] for a deterministic listing poll. See [Cron internals][crondev].

3. **Approval for an external action** — [`tools/approval.py`][code-167] · `_run_approval_gate` → [`apps/desktop/src/app/session/hooks/use-message-stream/gateway-event/approval-request.ts`][code-190] → [`apps/desktop/src/components/assistant-ui/tool/approval.tsx`][code-168] · `ApprovalQueue`. Follow a decision from runtime to the UI. DIFM should bind it to the exact listing, application revision, recipient and operation. Use Jini [`packages/mcp/src/federation/tool-approvals.ts`][jini-37]. See [Security][security].

4. **Learn from a completed task** — [`agent/turn_finalizer.py`][code-17] · `finalize_turn` → [`agent/background_review.py`][code-4] · `spawn_background_review_thread` → [`tools/skill_manager_tool.py`][code-19] · `skill_manage` → [`tools/skill_manager_tool.py`][code-27] · `apply_skill_pending`. Read the trigger, the restricted review, and the write gate. Start with a reviewed playbook draft, not an automatic live skill patch. See [Skills][skills].

5. **Curated facts without bloated prompts** — [`tools/memory_tool_store.py`][code-1] · `MemoryStore` → [`tools/memory_tool.py`][code-15] · `_gate_or_stage` → [`agent/system_prompt.py`][code-2] · `_memory_parts` → [`agent/turn_context.py`][code-3] · `_tick_memory_nudge`. Trace text storage through prompt injection and propose-only writes. Use Jini [`packages/memory/src/extract-facts.ts`][jini-2] and [`packages/memory/src/note-store.ts`][jini-1]. See [Memory][memory].

6. **Retry delivery without rerunning the task** — [`cron/scheduler.py`][code-191] · `_save_compose_deliver` → [`cron/scheduler_delivery.py`][code-59] · `_deliver_result` → [`cron/delivery_queue.py`][code-70] · `enqueue` → [`cron/delivery_outcome.py`][code-72] · `settle_queued_delivery`. Trace a finished result through transport and settlement. Apply the separation to notifications, not application submissions. See [Cron delivery internals][crondev].

7. **Recall and search over chat history** — [`persistence/sqlite/_schema_ddl.py`][code-14] · `SCHEMA_SQL` → [`persistence/sqlite/conversation/_store/search.py`][code-12] · `search_messages` → [`tools/session_search_tool.py`][code-11] · `session_search` → [`apps/desktop/src/app/chat/sidebar/use-server-session-search.ts`][code-158] · `useServerSessionSearch`. Follow the index to both machine and human search. Start with scoped exact references and snippets from chats.db. See [Session storage][sessdb].

8. **A plugin declares what it can do** — [`hermes_cli/plugin_catalog.py`][code-188] · `PluginCatalogEntry` → [`hermes_cli/plugins.py`][code-54] · `PluginManager` → [`apps/desktop/src/contrib/plugin.ts`][code-183] · `HermesPlugin`. Read catalog metadata, runtime registration and desktop UI contract. Use Jini [`packages/plugin-catalog`][jini-15] and [`packages/agent-plugins`][jini-40] for Apply to Jobs. See [Catalog][catalog] and [Desktop SDK][desksdk].

9. **Bounded goals and recoverable follow-through** — [`hermes_cli/goals.py`][code-146] · `GoalContract` → [`hermes_cli/goals.py`][code-147] · `GoalManager` → [`hermes_cli/goals.py`][code-148] · `run_gate` → [`gateway/run_goals.py`][code-192]. Read the durable objective, the gate and the gateway handoff. DIFM should define success per task and stop on an unmet approval rather than stretching a chat turn indefinitely. See [Goals][goals].

10. **Keep engine failures separate from task state** — [`hermes_cli/runtime_provider.py`][code-93] · `resolve_runtime_provider` → [`agent/conversation_loop.py`][code-111] · `run_conversation` → [`tools/browser_session.py`][code-119] · `get_session_info` → [`gateway/session.py`][code-78] · `SessionStore`. Study provider choice, execution and state ownership in that order. Keep Claude Code, Codex and opencode on Jini's native adapters, and keep recovery anchored to the DIFM task ID. See [Agent loop][loop] and [the user’s browser recovery report][browserwow].

## Sources

The links below include everything cited above. Line-level source links are in the pinned code index after the evidence links.

### Community reports, videos and comparisons

- [Reddit switcher thread][switch]
- [r/LocalLLaMA users][localredd]
- [Reddit same-prompt test][day]
- [Reddit Codex switcher][jump]
- [r/openclaw tester][auton]
- [HN user report][hn]
- [HN Honcho thread][honhn]
- [HN DeepSeek user][cheap]
- [HN container report][hnrough]
- [Hongkiat hands-on comparison][hk]
- [Composio comparison][composio]
- [DreamHost side-by-side][dream]
- [VantaSoft deployment review][van]
- [Reddit self-hoster][self]
- [Reddit VPS write-up][vps]
- [Reddit mobile workflow synthesis][phone]
- [Reddit Kanban megathread][kanreddit]
- [Reddit Kanban friction][kanfric]
- [Reddit weekly workflow thread][weekly]
- [Reddit skill-bundle thread][bundle]
- [Reddit mirror of learning-loop X post][xmirror]
- [witcheer on X (direct access UNVERIFIED)][x]
- [YouTube desktop setup (indexed title)][yt]
- [YouTube positive desktop review (indexed title)][ytplus]
- [YouTube desktop widgets and SSH (indexed title)][ytwidgets]
- [Tom’s Guide first-person local setup][toms]
- [Creative Bloq Blender test][creative]
- [TechRadar workflow testing][tech]
- [Reddit migration megathread][migr]
- [Reddit 21-session migration report][migr21]
- [Reddit plugin hackathon winners][hack]
- [Nous team Reddit AMA announcement][ama]
- [Reddit v0.23 release thread][rd23]
- [Hermes GitHub Discussions][ghdisc]
- [Reddit high-token report][tok]
- [Reddit memory switcher regret][memreg]
- [Reddit GUI comparison complaint][roughui]
- [Reddit setup frustration][setupfr]
- [Reddit first-impressions report][first]
- [Reddit local-model megathread][localmodels]
- [Reddit cron and Kanban workflow report][autodev]
- [Reddit phone and low-cost model workflow][blown]
- [Reddit deterministic cron tip][cronsave]
- [Reddit proactive workflow guide][proactive]
- [Reddit browser recovery report][browserwow]
- [Reddit fresh-context MCP report and replies][toolbloat]
- [Reddit workflows and integrations thread][workflow]
- [Reddit integration megathread][integrations]
- [Reddit OpenClaw-to-Hermes users][toswitch]
- [r/openclaw switcher discussion][ocswitch]
- [Reddit long-term user check-in][longterm]
- [Reddit memory and recall megathread][memround]

### Primary project documentation, releases and announcements

- [Nous Microsoft announcement][enterprise]
- [Nous GitHub releases][release]
- [Official Hermes repository][repo]
- [Hermes memory][memory]
- [Hermes sessions][ses]
- [Hermes session storage][sessdb]
- [Hermes prompt assembly][prompt]
- [Hermes compression and caching][compression]
- [Hermes Honcho][honcho]
- [Hermes memory providers][memproviders]
- [Hermes skills][skills]
- [Hermes curator][curator]
- [Hermes authoring skills][creating]
- [Hermes bundled skills catalog][skillcat]
- [Hermes optional skills catalog][optional]
- [Hermes scheduling][cron]
- [Hermes cron internals][crondev]
- [Hermes model-free cron guide][crononly]
- [Hermes script output guide][cronpipe]
- [Hermes automation blueprints][blue]
- [Hermes heartbeat][heart]
- [Hermes gateway internals][gateway]
- [Hermes messaging][msg]
- [Hermes Telegram][tele]
- [Hermes Discord][discord]
- [Hermes Slack][slack]
- [Hermes Matrix][matrix]
- [Hermes WhatsApp][wa]
- [Hermes incoming webhooks][wh]
- [Hermes voice mode][speech]
- [Hermes text-to-speech][tts]
- [Hermes vision][vision]
- [Hermes model configuration][models]
- [Hermes providers][prov]
- [Hermes local models][local]
- [Hermes fallback providers][fallback]
- [Hermes credential pools][pools]
- [Hermes profiles][profiles]
- [Hermes tool reference][tools]
- [Hermes tool sets][toolsets]
- [Hermes tool search][toolsearch]
- [Hermes agent loop][loop]
- [Hermes MCP][mcp]
- [Hermes web search][web]
- [Hermes browser][browser]
- [Hermes Python tool orchestration][code]
- [Hermes checkpoints and rollback][checks]
- [Hermes Kanban][kan]
- [Hermes Kanban tutorial][kanguide]
- [Hermes worker lanes][lanes]
- [Hermes delegation][deleg]
- [Hermes goals][goals]
- [Hermes deliverable mode][deliver]
- [Hermes plugins][plugins]
- [Hermes built-in plugins][builtins]
- [Hermes plugin public API][plugapi]
- [Hermes plugin catalog][catalog]
- [Hermes hooks][hooks]
- [Hermes Desktop plugin SDK][desksdk]
- [Hermes Desktop][desktop]
- [Hermes multi-connection Desktop][multidesk]
- [Hermes CLI][cli]
- [Hermes slash commands][slash]
- [Hermes personality][person]
- [Hermes security][security]
- [Hermes work machine guide][safetyguide]
- [Hermes credential vault][vault]
- [Hermes Docker][docker]
- [Hermes quickstart][quick]
- [Hermes backup and transfer][backup]
- [Hermes migrate from OpenClaw][migration]
- [OpenClaw's current comparison][occompare]
- [OpenClaw Dreaming][ocdream]
- [OpenClaw Skill Workshop][ocwork]
- [OpenClaw skills and automation][ocskills]
- [OpenClaw built-in memory][ocmemory]
- [Exact Hermes checkout][snapshot]

### GitHub issue reports

- [GitHub #99028][scopen]
- [GitHub #57191][double]
- [GitHub #77361][nodlv]
- [GitHub #13566][retry]
- [GitHub #89297][hung]
- [GitHub #81625][ram]
- [GitHub #14722][compbug]
- [GitHub #20273][clobber]
- [GitHub #143221][fact]
- [GitHub #118070][apbug]
- [GitHub #63477][ollbug]
- [GitHub #88661][mcpbug]
- [GitHub #50485][oauthbug]
- [GitHub #120356][winbug]
- [GitHub #7907][migrbug]

### Local Jini source

- [Local Jini package checkout][jiniroot]

<details>
<summary>Pinned Hermes code links and exact Jini counterparts</summary>

- `.github/workflows/stable-release.yml` — [`name`][code-52]
- `Dockerfile` — [`FROM`][code-40]
- `LICENSE` — [`MIT License`][code-51]
- `agent/auxiliary_client.py` — [`get_text_auxiliary_client`][code-97]
- `agent/background_review.py` — [`spawn_background_review_thread`][code-4] · [`_review_tool_whitelist`][code-18]
- `agent/checkpoints/manager.py` — [`CheckpointManager`][code-133]
- `agent/compression_facade.py` — [`_compress_context`][code-108]
- `agent/context_compressor.py` — [`ContextCompressor.compress`][code-107]
- `agent/conversation_loop.py` — [`run_conversation`][code-111]
- `agent/credential_pool.py` — [`CredentialPool`][code-105]
- `agent/credential_pool_selection.py` — [`CredentialPoolSelectionMixin.select`][code-106]
- `agent/curator.py` — [`run_curator_review`][code-28] · [`_write_run_report`][code-33]
- `agent/curator_backup.py` — [`snapshot_skills`][code-34]
- `agent/fallback_cooldown.py` — [`_arm_rate_limit_cooldown`][code-102]
- `agent/memory_manager.py` — [`MemoryManager.prefetch_all`][code-6]
- `agent/memory_provider.py` — [`MemoryProvider`][code-5]
- `agent/prompt_builder.py` — [`build_skills_system_prompt`][code-32] · [`load_soul_md`][code-49]
- `agent/prompt_caching.py` — [`auto_cache_ttl_for_source`][code-104]
- `agent/redact.py` — [`redact_approval_display`][code-176] · [`redact_sensitive_text`][code-177]
- `agent/skill_bundles.py` — [`scan_bundles`][code-24] · [`build_bundle_invocation_message`][code-25]
- `agent/skills_index_delta.py` — [`stage_skills_index_note`][code-37]
- `agent/system_prompt.py` — [`_memory_parts`][code-2] · [`_identity_parts`][code-50] · [`build_system_prompt_parts`][code-103]
- `agent/tool_executor.py` — [`execute_tool_calls_segmented`][code-112] · [`_tool_search_scoped_names`][code-127] · [`_unwrap_tool_search_call`][code-128] · [`_ensure_file_checkpoint`][code-134]
- `agent/turn_context.py` — [`_tick_memory_nudge`][code-3]
- `agent/turn_finalizer.py` — [`finalize_turn`][code-17]
- `agent/usage_pricing.py` — [`estimate_usage_cost`][code-109]
- `agent/vault_store.py` — [`VaultStore`][code-178] · [`get_vault_store`][code-179]
- `apps/desktop/electron/connection-registry.ts` — [`buildAgentRoster`][code-160]
- `apps/desktop/electron/main.ts` — [`continueFirstRunLocalBootstrap`][code-154]
- `apps/desktop/electron/ssh-connection.ts` — [`SshConnection`][code-161]
- `apps/desktop/src/app/capabilities/catalog/catalog-browser.tsx` — [`CatalogBrowser`][code-181]
- `apps/desktop/src/app/chat/sidebar/use-server-session-search.ts` — [`useServerSessionSearch`][code-158]
- `apps/desktop/src/app/command-palette/index.tsx` — [`CommandPalette`][code-166]
- `apps/desktop/src/app/session/hooks/use-message-stream/gateway-event/approval-request.ts` — [`file`][code-190]
- `apps/desktop/src/app/session/hooks/use-prompt-actions/rewind.ts` — [`runRewindSubmit`][code-162]
- `apps/desktop/src/app/shell/hooks/use-compact-conversation.ts` — [`useCompactConversation`][code-159]
- `apps/desktop/src/components/assistant-ui/clarify/pending.tsx` — [`ClarifyToolPending`][code-132]
- `apps/desktop/src/components/assistant-ui/tool/approval.tsx` — [`ApprovalQueue`][code-168]
- `apps/desktop/src/components/onboarding/index.tsx` — [`DesktopOnboardingOverlay`][code-39]
- `apps/desktop/src/contrib/plugin.ts` — [`HermesPlugin`][code-183] · [`PluginContribution`][code-184]
- `apps/desktop/src/lib/todos.ts` — [`parseTodos`][code-126]
- `cron/blueprint_catalog.py` — [`AutomationBlueprint`][code-73]
- `cron/delivery_outcome.py` — [`settle_queued_delivery`][code-72]
- `cron/delivery_queue.py` — [`enqueue`][code-70] · [`claim_next`][code-71]
- `cron/jobs.py` — [`create_job`][code-57] · [`parse_schedule`][code-66] · [`compute_next_run`][code-67] · [`_evaluate_due_job`][code-68] · [`claim_job_for_fire`][code-76]
- `cron/occurrences.py` — [`unclaimed_pending_slot`][code-69]
- `cron/scheduler.py` — [`create_job_with_scheduler_registration`][code-56] · [`_run_no_agent_job`][code-60] · [`run_job`][code-62] · [`_save_compose_deliver`][code-191]
- `cron/scheduler_delivery.py` — [`_resolve_delivery_targets`][code-58] · [`_deliver_result`][code-59]
- `cron/scheduler_prompt.py` — [`_build_job_prompt`][code-63]
- `cron/scheduler_script.py` — [`_run_job_script`][code-61]
- `cron/scheduler_tick.py` — [`tick`][code-189]
- `cron/skill_blueprints.py` — [`blueprint_to_job_spec`][code-74]
- `docker-compose.yml` — [`services`][code-41]
- `gateway/hooks.py` — [`HookRegistry`][code-185]
- `gateway/kanban_watchers_notifier.py` — [`_KanbanNotification`][code-136]
- `gateway/pairing.py` — [`PairingStore`][code-171]
- `gateway/platform_registry.py` — [`PlatformRegistry`][code-79]
- `gateway/platforms/webhook.py` — [`WebhookAdapter`][code-90]
- `gateway/platforms/webhook_delivery.py` — [`validate_destination`][code-91]
- `gateway/restart_loop_guard.py` — [`check_and_record`][code-43]
- `gateway/run.py` — [`GatewayRunner`][code-42]
- `gateway/run_goals.py` — [`file`][code-192]
- `gateway/run_heartbeat_restore.py` — [`restore_heartbeat_watches`][code-64]
- `gateway/run_inbound.py` — [`GatewayInboundMixin`][code-172]
- `gateway/session.py` — [`SessionStore`][code-78] · [`SessionSource`][code-85]
- `gateway/webapp_listener.py` — [`webapp_settings`][code-156]
- `hermes_cli/backup.py` — [`run_backup`][code-46] · [`create_quick_snapshot`][code-47] · [`run_import`][code-48]
- `hermes_cli/commands.py` — [`COMMAND_REGISTRY`][code-110]
- `hermes_cli/gateway_runtime_attach.py` — [`attach_gateway`][code-155]
- `hermes_cli/goals.py` — [`GoalContract`][code-146] · [`GoalManager`][code-147] · [`run_gate`][code-148]
- `hermes_cli/heartbeat.py` — [`HeartbeatManager.due_prompt`][code-65]
- `hermes_cli/kanban_db.py` — [`unblock_task`][code-145] · [`link_tasks`][code-149]
- `hermes_cli/kanban_db_connect.py` — [`connect`][code-137]
- `hermes_cli/kanban_db_dispatch.py` — [`dispatch_once`][code-138] · [`detect_stale_running`][code-150] · [`reconcile_orphaned_running`][code-151] · [`_dispatch_lane_task`][code-152]
- `hermes_cli/kanban_worker_client.py` — [`run`][code-153]
- `hermes_cli/migrate.py` — [`cmd_migrate_agent`][code-44]
- `hermes_cli/model_switch.py` — [`switch_model`][code-95] · [`persist_model_selection`][code-100]
- `hermes_cli/models.py` — [`provider_model_ids`][code-94] · [`list_available_providers`][code-96]
- `hermes_cli/plugin_catalog.py` — [`load_catalog`][code-53] · [`load_catalog_live`][code-180] · [`CatalogCapabilities`][code-187] · [`PluginCatalogEntry`][code-188]
- `hermes_cli/plugins.py` — [`PluginManager`][code-54] · [`LoadedPlugin`][code-182] · [`_dispatch_pre_tool_call_hooks`][code-186]
- `hermes_cli/profiles.py` — [`create_profile`][code-140]
- `hermes_cli/runtime_provider.py` — [`_auto_detect_local_model`][code-92] · [`resolve_runtime_provider`][code-93] · [`_resolve_oauth_runtime`][code-98] · [`_maybe_apply_codex_app_server_runtime`][code-99] · [`resolve_runtime_with_fallback`][code-101]
- `hermes_cli/setup.py` — [`run_setup_wizard`][code-38]
- `hermes_cli/webapp.py` — [`prepare_webapp_renderer`][code-157]
- `hermes_constants.py` — [`get_hermes_home`][code-141]
- `hermes_state.py` — [`_SessionDB`][code-13]
- `persistence/sqlite/_schema_ddl.py` — [`SCHEMA_SQL`][code-14]
- `persistence/sqlite/conversation/_store/rewind.py` — [`rewind_user_turn`][code-163]
- `persistence/sqlite/conversation/_store/search.py` — [`search_messages`][code-12]
- `plugin-catalog/agent-importers.yaml` — [`name`][code-45]
- `plugin-catalog/honcho.yaml` — [`name`][code-7]
- `plugins/platforms/discord/adapter.py` — [`DiscordAdapter`][code-84]
- `plugins/platforms/matrix/adapter.py` — [`MatrixAdapter`][code-86] · [`_create_matrix_session`][code-87]
- `plugins/platforms/slack/adapter.py` — [`SlackAdapter`][code-82]
- `plugins/platforms/teams/adapter.py` — [`TeamsAdapter`][code-88]
- `plugins/platforms/telegram/adapter.py` — [`TelegramAdapter`][code-77] · [`TelegramAdapter._route_photo_event`][code-113]
- `plugins/platforms/whatsapp/adapter.py` — [`WhatsAppAdapter`][code-83]
- `skills/note-taking/obsidian/SKILL.md` — [`name`][code-8]
- `skills/productivity/document-to-action-items/SKILL.md` — [`name`][code-23]
- `tools/approval.py` — [`_run_approval_gate`][code-167]
- `tools/browser_session.py` — [`get_session_info`][code-119] · [`_create_session_for_key`][code-120]
- `tools/clarify_tool.py` — [`CLARIFY_SCHEMA`][code-131]
- `tools/code_execution_tool.py` — [`execute_code`][code-129] · [`_execute_code_handler`][code-130]
- `tools/cronjob_tools.py` — [`_action_create`][code-55] · [`_action_run`][code-75]
- `tools/delegate_tool.py` — [`_run_single_child`][code-142] · [`delegate_task`][code-143]
- `tools/environments/docker.py` — [`DockerEnvironment`][code-170]
- `tools/file_tools.py` — [`read_file_tool`][code-121] · [`_read_extracted_document`][code-122]
- `tools/kanban_tools.py` — [`_handle_complete`][code-135] · [`_handle_show`][code-139] · [`_handle_block`][code-144]
- `tools/mcp_tool_discovery.py` — [`discover_mcp_tools`][code-115]
- `tools/mcp_tool_registration.py` — [`_register_server_tools`][code-116]
- `tools/memory_tool.py` — [`_gate_or_stage`][code-15] · [`apply_memory_pending`][code-16]
- `tools/memory_tool_store.py` — [`MemoryStore`][code-1] · [`MemoryStore._char_limit`][code-9] · [`MemoryStore.format_for_system_prompt`][code-10]
- `tools/registry.py` — [`ToolRegistry`][code-124]
- `tools/session_search_tool.py` — [`session_search`][code-11]
- `tools/skill_manager_tool.py` — [`skill_manage`][code-19] · [`_patch_skill`][code-20] · [`_record_success`][code-21] · [`_apply_skill_write_gate`][code-26] · [`apply_skill_pending`][code-27] · [`_validate_frontmatter`][code-31]
- `tools/skill_usage.py` — [`is_curation_eligible`][code-29]
- `tools/skills_guard.py` — [`scan_skill`][code-173] · [`should_allow_install`][code-174]
- `tools/skills_hub_install.py` — [`install_from_quarantine`][code-36] · [`quarantine_bundle`][code-175]
- `tools/skills_hub_search.py` — [`unified_search`][code-35]
- `tools/skills_sync.py` — [`sync_skills`][code-22]
- `tools/skills_tool.py` — [`skill_view`][code-30]
- `tools/terminal_tool.py` — [`_handle_terminal`][code-169]
- `tools/todo_tool.py` — [`TodoStore`][code-125]
- `tools/transcription_tools.py` — [`transcribe_audio`][code-80]
- `tools/tts_tool.py` — [`text_to_speech_tool`][code-89]
- `tools/vision_tools.py` — [`vision_analyze_tool`][code-114]
- `tools/voice_mode.py` — [`AudioRecorder`][code-81]
- `tools/web_tools.py` — [`web_search_tool`][code-117] · [`_get_search_backend`][code-118]
- `toolsets.py` — [`TOOLSETS`][code-123]
- `ui-tui/scripts/gateway_bootstrap.py` — [`bootstrap`][code-165]
- `ui-tui/src/app.tsx` — [`App`][code-164]

Jini paths cited above

- [`packages/admin/src/browser/navigation.ts`][jini-35]
- [`packages/agent-plugins`][jini-40]
- [`packages/agent-plugins/src/connect/credential-save-tool.ts`][jini-38]
- [`packages/agent-plugins/src/connect/federate-mcp.ts`][jini-27]
- [`packages/agent-runtime`][jini-20]
- [`packages/agent-runtime/src/defs`][jini-23]
- [`packages/agentic/src/core/page-navigation.ts`][jini-43]
- [`packages/agentic/src/skills`][jini-7]
- [`packages/agentic/src/skills/install`][jini-12]
- [`packages/agentic/src/skills/install/install-service.ts`][jini-9]
- [`packages/agentic/src/skills/install/validation.ts`][jini-10]
- [`packages/agentic/src/skills/tools/installed-skill-tools.ts`][jini-11]
- [`packages/artifacts`][jini-25]
- [`packages/capability-providers`][jini-45]
- [`packages/chat/src/core/assistant-client/durable-run-subscription.ts`][jini-32]
- [`packages/chat/src/core/turn-usage.ts`][jini-24]
- [`packages/chat/src/store/runtime/checkpoint-delta.ts`][jini-31]
- [`packages/chat/src/store/sql`][jini-34]
- [`packages/chat/src/store/sql/store-queries.ts`][jini-4]
- [`packages/chat/src/store/sql/store.ts`][jini-6]
- [`packages/daemon`][jini-29]
- [`packages/daemon/src/routines/durable-scheduler.ts`][jini-16]
- [`packages/daemon/src/routines/schedule.ts`][jini-17]
- [`packages/daemon/src/tool-executor-approval.ts`][jini-36]
- [`packages/desktop-host`][jini-33]
- [`packages/desktop-host/src/node-toolchain/boot-setup.ts`][jini-13]
- [`packages/infra/src/events/outbox/node-scheduler.ts`][jini-18]
- [`packages/integrations`][jini-19]
- [`packages/mcp/src/federation`][jini-26]
- [`packages/mcp/src/federation/tool-approvals.ts`][jini-37]
- [`packages/memory`][jini-3]
- [`packages/memory/src/extract-facts.ts`][jini-2]
- [`packages/memory/src/llm-provider.ts`][jini-22]
- [`packages/memory/src/note-store.ts`][jini-1]
- [`packages/plugin-catalog`][jini-15]
- [`packages/plugin-catalog/catalog.json`][jini-39]
- [`packages/plugins`][jini-41]
- [`packages/plugins/src/glue`][jini-42]
- [`packages/plugins/src/glue/attachment-points/events.ts`][jini-44]
- [`packages/plugins/src/glue/capability-gate.ts`][jini-28]
- [`packages/provider-plugins`][jini-21]
- [`packages/sandbox`][jini-30]
- [`packages/search`][jini-5]
- [`packages/sqlite`][jini-14]
- [`packages/ui/src/features/skills`][jini-8]

</details>

[switch]: https://www.reddit.com/r/hermesagent/comments/1s9g26a/anyone_who_has_switched_from_openclaw_to_hermes/
[localredd]: https://www.reddit.com/r/LocalLLaMA/comments/1ro9lph/anybody_who_tried_hermesagent/
[day]: https://www.reddit.com/r/hermesagent/comments/1ujucjo/hermes_vs_openclaw_a_full_day_sidebyside_test/
[jump]: https://www.reddit.com/r/hermesagent/comments/1tdkfbs/jumped_ship_from_open_claw/
[auton]: https://www.reddit.com/r/openclaw/comments/1sky2w1/openclaw_vs_hermes_agent_my_experience_after/
[hn]: https://news.ycombinator.com/item?id=47786673
[honhn]: https://news.ycombinator.com/item?id=48247828
[cheap]: https://news.ycombinator.com/item?id=48548043
[hnrough]: https://news.ycombinator.com/item?id=48586519
[hk]: https://www.hongkiat.com/blog/openclaw-vs-hermes-agent/
[composio]: https://composio.dev/content/openclaw-vs-hermes-agent
[dream]: https://www.dreamhost.com/guides/openclaw/openclaw-or-hermes-agent/
[van]: https://www.vantasoft.com/insights/hermes-agent-review
[self]: https://www.reddit.com/r/hermesagent/comments/1wavno5/looking_for_people_who_actually_selfhost_hermes/
[vps]: https://www.reddit.com/r/AiAutomations/comments/1ug84k3/i_finally_selfhosted_hermes_agent_on_a_vps_this/
[phone]: https://www.reddit.com/r/hermesagent/comments/1xcqglx/running_hermes_from_your_phone_telegram_vs/
[kanreddit]: https://www.reddit.com/r/hermesagent/comments/1ugkihk/kanban_setups_megathread_hermes_agent_june_2026/
[kanfric]: https://www.reddit.com/r/hermesagent/comments/1vfl4es/do_you_use_kanban_in_hermes_if_not_why_not/
[weekly]: https://www.reddit.com/r/hermesagent/comments/1xpa3ft/what_have_you_done_with_hermes_agent_this_week/
[bundle]: https://www.reddit.com/r/hermesagent/comments/1tixe6k/nous_research_just_dropped_skill_bundles_for/
[xmirror]: https://www.reddit.com/r/hermesagent/comments/1v92h08/how_hermes_agent_learns_inside_the_learning_loop/
[x]: https://x.com/witcheer/status/2081845276005085560
[yt]: https://www.youtube.com/watch?v=EJm8Ka-gVOc
[ytplus]: https://www.youtube.com/watch?v=plMBQwB5exs
[ytwidgets]: https://www.youtube.com/watch?v=bifDX18uyUk
[toms]: https://www.tomsguide.com/ai/ditch-the-data-center-i-fired-my-cloud-chatbot-and-built-a-free-local-ai-agent-to-run-on-my-pc-and-you-can-too
[creative]: https://www.creativebloq.com/features/i-asked-nvidia-sparks-ai-agent-to-run-blender-for-me-heres-what-happened
[tech]: https://www.techradar.com/pro/how-to-automate-workflows-using-open-source-ai-agents
[migr]: https://www.reddit.com/r/hermesagent/comments/1sfezio/megathread_migrating_from_openclaw_to_hermes_read/
[migr21]: https://www.reddit.com/r/hermesagent/comments/1up7dfi/from_openclaw_to_hermes_21_migrated_385/
[hack]: https://www.reddit.com/r/hermesagent/comments/1y1fb8y/hermes_agent_plugin_hackathon_winners_are_out/
[ama]: https://www.reddit.com/r/hermesagent/comments/1sg57v5/greetings_from_the_nous_research_team_ama/
[enterprise]: https://nousresearch.com/hermes-enterprise-in-microsoft-teams
[release]: https://github.com/NousResearch/hermes-agent/releases
[repo]: https://github.com/NousResearch/hermes-agent
[rd23]: https://www.reddit.com/r/hermesagent/comments/1xoxqfg/hermes_v0230_is_out_desktop_in_a_browser_tab_one/
[ghdisc]: https://github.com/NousResearch/hermes-agent/discussions
[memory]: https://hermes-agent.nousresearch.com/docs/user-guide/features/memory
[ses]: https://hermes-agent.nousresearch.com/docs/user-guide/sessions
[sessdb]: https://hermes-agent.nousresearch.com/docs/developer-guide/session-storage
[prompt]: https://hermes-agent.nousresearch.com/docs/developer-guide/prompt-assembly
[compression]: https://hermes-agent.nousresearch.com/docs/developer-guide/context-compression-and-caching
[honcho]: https://hermes-agent.nousresearch.com/docs/user-guide/features/honcho
[memproviders]: https://hermes-agent.nousresearch.com/docs/user-guide/features/memory-providers
[skills]: https://hermes-agent.nousresearch.com/docs/user-guide/features/skills
[curator]: https://hermes-agent.nousresearch.com/docs/user-guide/features/curator
[creating]: https://hermes-agent.nousresearch.com/docs/developer-guide/creating-skills
[skillcat]: https://hermes-agent.nousresearch.com/docs/reference/skills-catalog
[optional]: https://hermes-agent.nousresearch.com/docs/reference/optional-skills-catalog
[cron]: https://hermes-agent.nousresearch.com/docs/user-guide/features/cron
[crondev]: https://hermes-agent.nousresearch.com/docs/developer-guide/cron-internals
[crononly]: https://hermes-agent.nousresearch.com/docs/guides/cron-script-only
[cronpipe]: https://hermes-agent.nousresearch.com/docs/guides/pipe-script-output
[blue]: https://hermes-agent.nousresearch.com/docs/guides/automation-blueprints
[heart]: https://hermes-agent.nousresearch.com/docs/user-guide/features/heartbeat
[gateway]: https://hermes-agent.nousresearch.com/docs/developer-guide/gateway-internals
[msg]: https://hermes-agent.nousresearch.com/docs/user-guide/messaging
[tele]: https://hermes-agent.nousresearch.com/docs/user-guide/messaging/telegram
[discord]: https://hermes-agent.nousresearch.com/docs/user-guide/messaging/discord
[slack]: https://hermes-agent.nousresearch.com/docs/user-guide/messaging/slack
[matrix]: https://hermes-agent.nousresearch.com/docs/user-guide/messaging/matrix
[wa]: https://hermes-agent.nousresearch.com/docs/user-guide/messaging/whatsapp
[wh]: https://hermes-agent.nousresearch.com/docs/user-guide/messaging/webhooks
[speech]: https://hermes-agent.nousresearch.com/docs/user-guide/features/voice-mode
[tts]: https://hermes-agent.nousresearch.com/docs/user-guide/features/tts
[vision]: https://hermes-agent.nousresearch.com/docs/user-guide/features/vision
[models]: https://hermes-agent.nousresearch.com/docs/user-guide/configuring-models
[prov]: https://hermes-agent.nousresearch.com/docs/integrations/providers
[local]: https://hermes-agent.nousresearch.com/docs/user-guide/local-models
[fallback]: https://hermes-agent.nousresearch.com/docs/user-guide/features/fallback-providers
[pools]: https://hermes-agent.nousresearch.com/docs/user-guide/features/credential-pools
[profiles]: https://hermes-agent.nousresearch.com/docs/user-guide/profiles
[tools]: https://hermes-agent.nousresearch.com/docs/reference/tools-reference
[toolsets]: https://hermes-agent.nousresearch.com/docs/reference/toolsets-reference
[toolsearch]: https://hermes-agent.nousresearch.com/docs/user-guide/features/tool-search
[loop]: https://hermes-agent.nousresearch.com/docs/developer-guide/agent-loop
[mcp]: https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp
[web]: https://hermes-agent.nousresearch.com/docs/user-guide/features/web-search
[browser]: https://hermes-agent.nousresearch.com/docs/user-guide/features/browser
[code]: https://hermes-agent.nousresearch.com/docs/user-guide/features/code-execution
[checks]: https://hermes-agent.nousresearch.com/docs/user-guide/checkpoints-and-rollback
[kan]: https://hermes-agent.nousresearch.com/docs/user-guide/features/kanban
[kanguide]: https://hermes-agent.nousresearch.com/docs/user-guide/features/kanban-tutorial
[lanes]: https://hermes-agent.nousresearch.com/docs/user-guide/features/kanban-worker-lanes
[deleg]: https://hermes-agent.nousresearch.com/docs/user-guide/features/delegation
[goals]: https://hermes-agent.nousresearch.com/docs/user-guide/features/goals
[deliver]: https://hermes-agent.nousresearch.com/docs/user-guide/features/deliverable-mode
[plugins]: https://hermes-agent.nousresearch.com/docs/user-guide/features/plugins
[builtins]: https://hermes-agent.nousresearch.com/docs/user-guide/features/built-in-plugins
[plugapi]: https://hermes-agent.nousresearch.com/docs/developer-guide/plugins/public-api
[catalog]: https://hermes-agent.nousresearch.com/docs/user-guide/features/plugin-catalog
[hooks]: https://hermes-agent.nousresearch.com/docs/user-guide/features/hooks
[desksdk]: https://hermes-agent.nousresearch.com/docs/developer-guide/desktop-plugin-sdk
[desktop]: https://hermes-agent.nousresearch.com/docs/user-guide/desktop
[multidesk]: https://hermes-agent.nousresearch.com/docs/user-guide/multi-connection-desktop
[cli]: https://hermes-agent.nousresearch.com/docs/user-guide/cli
[slash]: https://hermes-agent.nousresearch.com/docs/reference/slash-commands
[person]: https://hermes-agent.nousresearch.com/docs/user-guide/features/personality
[security]: https://hermes-agent.nousresearch.com/docs/user-guide/security
[safetyguide]: https://hermes-agent.nousresearch.com/docs/guides/secure-hermes-on-a-work-machine
[vault]: https://hermes-agent.nousresearch.com/docs/user-guide/features/credential-vault
[docker]: https://hermes-agent.nousresearch.com/docs/user-guide/docker
[quick]: https://hermes-agent.nousresearch.com/docs/getting-started/quickstart
[backup]: https://hermes-agent.nousresearch.com/docs/user-guide/backup-and-transfer
[migration]: https://hermes-agent.nousresearch.com/docs/guides/migrate-from-openclaw
[occompare]: https://docs.openclaw.ai/start/why-openclaw/openclaw-and-hermes-agent
[ocdream]: https://docs.openclaw.ai/concepts/dreaming
[ocwork]: https://docs.openclaw.ai/tools/skill-workshop
[ocskills]: https://docs.openclaw.ai/help/faq/skills-and-automation
[ocmemory]: https://github.com/openclaw/openclaw/blob/main/docs/concepts/memory-builtin.md
[tok]: https://www.reddit.com/r/hermesagent/comments/1s8iaog/high_token_consumption_with_hermes_agent/
[memreg]: https://www.reddit.com/r/hermesagent/comments/1tnote8/moved_over_from_openclaw_and_feel_a_bit_of_regret/
[roughui]: https://www.reddit.com/r/hermesagent/comments/1x2q29o/decent_nonterminal_chat_interface_for_hermes/
[setupfr]: https://www.reddit.com/r/hermesagent/comments/1w3ilcc/struggling_to_set_up_too_much_conflicting_info/
[scopen]: https://github.com/NousResearch/hermes-agent/issues/99028
[double]: https://github.com/NousResearch/hermes-agent/issues/57191
[nodlv]: https://github.com/NousResearch/hermes-agent/issues/77361
[retry]: https://github.com/NousResearch/hermes-agent/issues/13566
[hung]: https://github.com/NousResearch/hermes-agent/issues/89297
[ram]: https://github.com/NousResearch/hermes-agent/issues/81625
[compbug]: https://github.com/NousResearch/hermes-agent/issues/14722
[clobber]: https://github.com/NousResearch/hermes-agent/issues/20273
[fact]: https://github.com/NousResearch/hermes-agent/issues/143221
[apbug]: https://github.com/NousResearch/hermes-agent/issues/118070
[ollbug]: https://github.com/NousResearch/hermes-agent/issues/63477
[mcpbug]: https://github.com/NousResearch/hermes-agent/issues/88661
[oauthbug]: https://github.com/NousResearch/hermes-agent/issues/50485
[winbug]: https://github.com/NousResearch/hermes-agent/issues/120356
[migrbug]: https://github.com/NousResearch/hermes-agent/issues/7907
[first]: https://www.reddit.com/r/hermesagent/comments/1t42w2g/new_hermes_user_first_impressions/
[localmodels]: https://www.reddit.com/r/hermesagent/comments/1tgbsuz/rhermesagent_models_megathread_may_2026/
[snapshot]: https://github.com/NousResearch/hermes-agent/commit/64a0dbbceddb39f81e54f01cc83b48d403b40274
[jiniroot]: sandbox:/Users/la/Programming/Jini/packages
[autodev]: https://www.reddit.com/r/hermesagent/comments/1tev750/cron_kanban_workflows_how_i_use_hermes_agent_now/
[blown]: https://www.reddit.com/r/hermesagent/comments/1tfrilq/genuinely_blown_away/
[cronsave]: https://www.reddit.com/r/hermesagent/comments/1vwco6d/save_tokens_on_cron_jobs/
[proactive]: https://www.reddit.com/r/hermesagent/comments/1y15mir/making_hermes_proactive_and_an_honest_comparison/
[browserwow]: https://www.reddit.com/r/hermesagent/comments/1tgc5mt/just_installed_hermes_for_the_first_time_why_did/
[toolbloat]: https://www.reddit.com/r/hermesagent/comments/1vbwt7p/is_anyone_elses_fresh_hermes_session_starting/
[workflow]: https://www.reddit.com/r/hermesagent/comments/1vhfko2/what_hermesagent_setups_and_workflows_are_you/
[integrations]: https://www.reddit.com/r/hermesagent/comments/1ui5a91/integrations_plugins_skills_ecosystem_megathread/
[toswitch]: https://www.reddit.com/r/hermesagent/comments/1swiyi8/openclaw_to_hermes/
[ocswitch]: https://www.reddit.com/r/openclaw/comments/1t5g9ne/theory_abt_why_everyones_switching_to_hermes/
[longterm]: https://www.reddit.com/r/hermesagent/comments/1udctye/are_you_still_enjoying_hermes/
[memround]: https://www.reddit.com/r/hermesagent/comments/1w301d0/megathread_how_hermes_agent_memory_actually_works/
[code-1]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/memory_tool_store.py#L177
[code-9]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/memory_tool_store.py#L317
[code-10]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/memory_tool_store.py#L655
[code-2]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/system_prompt.py#L548
[code-50]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/system_prompt.py#L576
[code-103]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/system_prompt.py#L770
[code-3]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/turn_context.py#L818
[code-4]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/background_review.py#L1460
[code-18]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/background_review.py#L1212
[code-5]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/memory_provider.py#L84
[code-6]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/memory_manager.py#L387
[code-7]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/plugin-catalog/honcho.yaml#L1
[code-8]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/skills/note-taking/obsidian/SKILL.md#L2
[code-11]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/session_search_tool.py#L980
[code-12]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/persistence/sqlite/conversation/_store/search.py#L675
[code-13]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_state.py#L196
[code-14]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/persistence/sqlite/_schema_ddl.py#L116
[code-15]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/memory_tool.py#L84
[code-16]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/memory_tool.py#L353
[code-17]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/turn_finalizer.py#L649
[code-19]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/skill_manager_tool.py#L791
[code-20]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/skill_manager_tool.py#L526
[code-21]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/skill_manager_tool.py#L754
[code-26]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/skill_manager_tool.py#L694
[code-27]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/skill_manager_tool.py#L719
[code-31]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/skill_manager_tool.py#L144
[code-22]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/skills_sync.py#L398
[code-23]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/skills/productivity/document-to-action-items/SKILL.md#L2
[code-24]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/skill_bundles.py#L86
[code-25]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/skill_bundles.py#L131
[code-28]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/curator.py#L932
[code-33]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/curator.py#L716
[code-29]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/skill_usage.py#L278
[code-30]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/skills_tool.py#L634
[code-32]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/prompt_builder.py#L1242
[code-49]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/prompt_builder.py#L1523
[code-34]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/curator_backup.py#L183
[code-35]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/skills_hub_search.py#L261
[code-36]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/skills_hub_install.py#L181
[code-175]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/skills_hub_install.py#L63
[code-37]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/skills_index_delta.py#L102
[code-38]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/setup.py#L602
[code-39]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/src/components/onboarding/index.tsx#L200
[code-40]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/Dockerfile#L8
[code-41]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/docker-compose.yml#L29
[code-42]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/run.py#L3283
[code-43]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/restart_loop_guard.py#L110
[code-44]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/migrate.py#L35
[code-45]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/plugin-catalog/agent-importers.yaml#L1
[code-46]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/backup.py#L493
[code-47]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/backup.py#L1118
[code-48]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/backup.py#L637
[code-51]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/LICENSE#L1
[code-52]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/.github/workflows/stable-release.yml#L1
[code-53]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/plugin_catalog.py#L275
[code-180]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/plugin_catalog.py#L646
[code-187]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/plugin_catalog.py#L108
[code-188]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/plugin_catalog.py#L116
[code-54]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/plugins.py#L272
[code-182]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/plugins.py#L229
[code-186]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/plugins.py#L1366
[code-55]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/cronjob_tools.py#L676
[code-75]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/cronjob_tools.py#L790
[code-56]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/scheduler.py#L3942
[code-60]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/scheduler.py#L1465
[code-62]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/scheduler.py#L2504
[code-191]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/scheduler.py#L3007
[code-57]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/jobs.py#L1775
[code-66]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/jobs.py#L791
[code-67]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/jobs.py#L1195
[code-68]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/jobs.py#L3147
[code-76]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/jobs.py#L2693
[code-58]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/scheduler_delivery.py#L967
[code-59]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/scheduler_delivery.py#L1814
[code-61]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/scheduler_script.py#L446
[code-63]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/scheduler_prompt.py#L310
[code-64]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/run_heartbeat_restore.py#L22
[code-65]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/heartbeat.py#L224
[code-69]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/occurrences.py#L78
[code-70]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/delivery_queue.py#L165
[code-71]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/delivery_queue.py#L228
[code-72]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/delivery_outcome.py#L79
[code-73]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/blueprint_catalog.py#L67
[code-74]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/skill_blueprints.py#L123
[code-77]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/plugins/platforms/telegram/adapter.py#L398
[code-113]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/plugins/platforms/telegram/adapter.py#L6032
[code-78]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/session.py#L826
[code-85]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/session.py#L69
[code-79]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/platform_registry.py#L222
[code-80]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/transcription_tools.py#L566
[code-81]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/voice_mode.py#L664
[code-82]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/plugins/platforms/slack/adapter.py#L994
[code-83]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/plugins/platforms/whatsapp/adapter.py#L639
[code-84]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/plugins/platforms/discord/adapter.py#L1185
[code-86]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/plugins/platforms/matrix/adapter.py#L659
[code-87]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/plugins/platforms/matrix/adapter.py#L410
[code-88]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/plugins/platforms/teams/adapter.py#L350
[code-89]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/tts_tool.py#L472
[code-90]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/platforms/webhook.py#L202
[code-91]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/platforms/webhook_delivery.py#L22
[code-92]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/runtime_provider.py#L519
[code-93]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/runtime_provider.py#L1236
[code-98]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/runtime_provider.py#L964
[code-99]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/runtime_provider.py#L338
[code-101]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/runtime_provider.py#L1352
[code-94]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/models.py#L1725
[code-96]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/models.py#L825
[code-95]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/model_switch.py#L1805
[code-100]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/model_switch.py#L1923
[code-97]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/auxiliary_client.py#L5309
[code-102]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/fallback_cooldown.py#L79
[code-104]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/prompt_caching.py#L164
[code-105]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/credential_pool.py#L942
[code-106]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/credential_pool_selection.py#L85
[code-107]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/context_compressor.py#L4977
[code-108]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/compression_facade.py#L227
[code-109]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/usage_pricing.py#L801
[code-110]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/commands.py#L86
[code-111]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/conversation_loop.py#L1820
[code-112]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/tool_executor.py#L1966
[code-127]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/tool_executor.py#L369
[code-128]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/tool_executor.py#L398
[code-134]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/tool_executor.py#L106
[code-114]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/vision_tools.py#L893
[code-115]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/mcp_tool_discovery.py#L615
[code-116]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/mcp_tool_registration.py#L435
[code-117]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/web_tools.py#L302
[code-118]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/web_tools.py#L177
[code-119]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/browser_session.py#L342
[code-120]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/browser_session.py#L279
[code-121]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/file_tools.py#L656
[code-122]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/file_tools.py#L424
[code-123]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/toolsets.py#L66
[code-124]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/registry.py#L599
[code-125]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/todo_tool.py#L26
[code-126]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/src/lib/todos.ts#L84
[code-129]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/code_execution_tool.py#L722
[code-130]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/code_execution_tool.py#L930
[code-131]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/clarify_tool.py#L159
[code-132]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/src/components/assistant-ui/clarify/pending.tsx#L38
[code-133]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/checkpoints/manager.py#L885
[code-135]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/kanban_tools.py#L746
[code-139]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/kanban_tools.py#L683
[code-144]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/kanban_tools.py#L831
[code-136]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/kanban_watchers_notifier.py#L510
[code-137]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/kanban_db_connect.py#L715
[code-138]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/kanban_db_dispatch.py#L1981
[code-150]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/kanban_db_dispatch.py#L752
[code-151]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/kanban_db_dispatch.py#L855
[code-152]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/kanban_db_dispatch.py#L2053
[code-140]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/profiles.py#L1340
[code-141]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_constants.py#L208
[code-142]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/delegate_tool.py#L406
[code-143]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/delegate_tool.py#L613
[code-145]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/kanban_db.py#L3516
[code-149]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/kanban_db.py#L1493
[code-146]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/goals.py#L287
[code-147]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/goals.py#L1077
[code-148]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/goals.py#L396
[code-153]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/kanban_worker_client.py#L49
[code-154]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/electron/main.ts#L2621
[code-155]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/gateway_runtime_attach.py#L92
[code-156]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/webapp_listener.py#L81
[code-157]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/hermes_cli/webapp.py#L92
[code-158]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/src/app/chat/sidebar/use-server-session-search.ts#L19
[code-159]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/src/app/shell/hooks/use-compact-conversation.ts#L50
[code-160]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/electron/connection-registry.ts#L782
[code-161]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/electron/ssh-connection.ts#L704
[code-162]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/src/app/session/hooks/use-prompt-actions/rewind.ts#L275
[code-163]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/persistence/sqlite/conversation/_store/rewind.py#L117
[code-164]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/ui-tui/src/app.tsx#L12
[code-165]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/ui-tui/scripts/gateway_bootstrap.py#L30
[code-166]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/src/app/command-palette/index.tsx#L523
[code-167]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/approval.py#L1226
[code-168]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/src/components/assistant-ui/tool/approval.tsx#L209
[code-169]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/terminal_tool.py#L1780
[code-170]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/environments/docker.py#L640
[code-171]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/pairing.py#L336
[code-172]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/run_inbound.py#L76
[code-173]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/skills_guard.py#L910
[code-174]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/tools/skills_guard.py#L988
[code-176]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/redact.py#L942
[code-177]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/redact.py#L1485
[code-178]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/vault_store.py#L208
[code-179]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/agent/vault_store.py#L670
[code-181]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/src/app/capabilities/catalog/catalog-browser.tsx#L313
[code-183]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/src/contrib/plugin.ts#L195
[code-184]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/src/contrib/plugin.ts#L51
[code-185]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/hooks.py#L66
[code-189]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/cron/scheduler_tick.py#L33
[code-190]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/apps/desktop/src/app/session/hooks/use-message-stream/gateway-event/approval-request.ts
[code-192]: https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/run_goals.py
[jini-1]: sandbox:/Users/la/Programming/Jini/packages/memory/src/note-store.ts
[jini-2]: sandbox:/Users/la/Programming/Jini/packages/memory/src/extract-facts.ts
[jini-3]: sandbox:/Users/la/Programming/Jini/packages/memory
[jini-4]: sandbox:/Users/la/Programming/Jini/packages/chat/src/store/sql/store-queries.ts
[jini-5]: sandbox:/Users/la/Programming/Jini/packages/search
[jini-6]: sandbox:/Users/la/Programming/Jini/packages/chat/src/store/sql/store.ts
[jini-7]: sandbox:/Users/la/Programming/Jini/packages/agentic/src/skills
[jini-8]: sandbox:/Users/la/Programming/Jini/packages/ui/src/features/skills
[jini-9]: sandbox:/Users/la/Programming/Jini/packages/agentic/src/skills/install/install-service.ts
[jini-10]: sandbox:/Users/la/Programming/Jini/packages/agentic/src/skills/install/validation.ts
[jini-11]: sandbox:/Users/la/Programming/Jini/packages/agentic/src/skills/tools/installed-skill-tools.ts
[jini-12]: sandbox:/Users/la/Programming/Jini/packages/agentic/src/skills/install
[jini-13]: sandbox:/Users/la/Programming/Jini/packages/desktop-host/src/node-toolchain/boot-setup.ts
[jini-14]: sandbox:/Users/la/Programming/Jini/packages/sqlite
[jini-15]: sandbox:/Users/la/Programming/Jini/packages/plugin-catalog
[jini-16]: sandbox:/Users/la/Programming/Jini/packages/daemon/src/routines/durable-scheduler.ts
[jini-17]: sandbox:/Users/la/Programming/Jini/packages/daemon/src/routines/schedule.ts
[jini-18]: sandbox:/Users/la/Programming/Jini/packages/infra/src/events/outbox/node-scheduler.ts
[jini-19]: sandbox:/Users/la/Programming/Jini/packages/integrations
[jini-20]: sandbox:/Users/la/Programming/Jini/packages/agent-runtime
[jini-21]: sandbox:/Users/la/Programming/Jini/packages/provider-plugins
[jini-22]: sandbox:/Users/la/Programming/Jini/packages/memory/src/llm-provider.ts
[jini-23]: sandbox:/Users/la/Programming/Jini/packages/agent-runtime/src/defs
[jini-24]: sandbox:/Users/la/Programming/Jini/packages/chat/src/core/turn-usage.ts
[jini-25]: sandbox:/Users/la/Programming/Jini/packages/artifacts
[jini-26]: sandbox:/Users/la/Programming/Jini/packages/mcp/src/federation
[jini-27]: sandbox:/Users/la/Programming/Jini/packages/agent-plugins/src/connect/federate-mcp.ts
[jini-28]: sandbox:/Users/la/Programming/Jini/packages/plugins/src/glue/capability-gate.ts
[jini-29]: sandbox:/Users/la/Programming/Jini/packages/daemon
[jini-30]: sandbox:/Users/la/Programming/Jini/packages/sandbox
[jini-31]: sandbox:/Users/la/Programming/Jini/packages/chat/src/store/runtime/checkpoint-delta.ts
[jini-32]: sandbox:/Users/la/Programming/Jini/packages/chat/src/core/assistant-client/durable-run-subscription.ts
[jini-33]: sandbox:/Users/la/Programming/Jini/packages/desktop-host
[jini-34]: sandbox:/Users/la/Programming/Jini/packages/chat/src/store/sql
[jini-35]: sandbox:/Users/la/Programming/Jini/packages/admin/src/browser/navigation.ts
[jini-36]: sandbox:/Users/la/Programming/Jini/packages/daemon/src/tool-executor-approval.ts
[jini-37]: sandbox:/Users/la/Programming/Jini/packages/mcp/src/federation/tool-approvals.ts
[jini-38]: sandbox:/Users/la/Programming/Jini/packages/agent-plugins/src/connect/credential-save-tool.ts
[jini-39]: sandbox:/Users/la/Programming/Jini/packages/plugin-catalog/catalog.json
[jini-40]: sandbox:/Users/la/Programming/Jini/packages/agent-plugins
[jini-41]: sandbox:/Users/la/Programming/Jini/packages/plugins
[jini-42]: sandbox:/Users/la/Programming/Jini/packages/plugins/src/glue
[jini-43]: sandbox:/Users/la/Programming/Jini/packages/agentic/src/core/page-navigation.ts
[jini-44]: sandbox:/Users/la/Programming/Jini/packages/plugins/src/glue/attachment-points/events.ts
[jini-45]: sandbox:/Users/la/Programming/Jini/packages/capability-providers
