# DIFM owner decisions

Dates are Pacific. The Nov 27 decisions in DIFM's source docs take precedence over conflicting recommendations in the Nov 29 draft. Sequencing and new implementation choices in [PLAN.md](PLAN.md) are still for confirmation.

## 2026-11-27

- **Engines.** Keep multiple engines. Ship native Claude Code, native Codex app-server, and opencode over ACP by default. Opencode remains the any-model option. Other compatible ACP engines are advanced, best-effort options. Pi is out. Hermes is excluded completely, even as an optional engine. The explicit owner note overrides older suggestions to offer it. Jini's own loop is for host background work, not the interactive any-model engine. [Engine comparison](agent-engine-comparison.md)
- **No split brain.** Borrow only Hermes's designs for bounded memory with write scanning, schedule tools on Jini routines, and deny-by-default messaging pairing. DIFM owns those capabilities, not the driving engine. [Engine comparison, owner note](agent-engine-comparison.md)
- **All-CLIs rule.** Exercise browser safety and prompt-injection checks on all supported CLI paths. The owner baseline names Claude, Codex, and `agy`. Include opencode as a shipping default without making `agy` another default. [Browser design, §6.5](browser-extension-design.md#65-prompt-injection-defenses-layered), [engine comparison](agent-engine-comparison.md)
- **No unbounded runs.** Bound scheduled runs by time, tokens and cost. [Engine comparison, §4.2](agent-engine-comparison.md#42-scheduled-and-background-tasks-borrow-hermes-cron-plus-ironclaw-routines)

## 2026-11-29

- **Product and stack.** DIFM is a desktop general task manager that does work using the user's AI agent. Reuse Jini end to end through `@jini-ai/*` 0.x and keep Jini on 0.x. Use the Tovu desktop stack without website-making, with assistant chat at the center and picture/file drops.
- **Pages.** Sidebar starts with Chat, a Playground/visualizer using A2UI for documents and data, Plugins, and Settings. Plugins can add pages such as Jobs. The owner adds more pages as the product grows.
- **Two plugin systems.** Agentic plugins provide guidance and tools, with Higgsfield as an example. Regular plugins extend the app. The job-search plugin defines and uses its own SQLite database and tracks jobs and applications.
- **MCP.** Support user-added External MCP servers with OAuth, per-server tool grants, and readiness. Render MCP-UI cards in Chat. DIFM's own endpoint for outside agents is later and optional. Auth and permissions are open. The coordinator places External MCP alongside plugin installation, cards early, and the endpoint after browser work.
- **First workflows.** Fill PDF forms, track jobs and applications, and deliver AINSEP in Chrome. The Chrome companion is a Manifest V3 extension plus a native-messaging helper. Any DIFM-driven agent can use the same tools with a compatible adapter, scoped to the selected tab.
- **Storage.** Use `chats.db` for app chats, a general app database for configuration, plugins and marketplace, and plugin-owned SQLite databases beside them.
- **Memory.** SQLite is authoritative. Use FTS5 search, recency and pins. Write a short Markdown digest into each run's context, reuse Jini memory pieces where available, and defer embeddings to an opt-in `sqlite-vec` plugin.
- **Engineering and handoff.** Vendor code only in plugins and adapters. Inject dependencies. Functions are at most 50 lines and complexity at most 10, with one required object and an optional object. Start every bug fix with a failing test. Codex writes the code and tests, Opus runs cloud checks, and the coordinator commits.
- **This delivery.** Write the skeleton, plan, and decision log for owner confirmation. Do not implement features, add dependencies, install, build, test or commit at this stage.

The [browser design](browser-extension-design.md) also proposes the shared debugger-backed engine and pane, native pairing and the deterministic safety model. The plan preserves that design baseline without treating every proposed browser feature or release phase as a separate owner decision.
