# Auto agent-plugin loading: handoff (2026-12-02)

Branch `claude/auto-plugins` (worktree `/Users/la/Programming/DoItForMe-autoplug`). Stopped at the context limit. Update (later on 2026-12-02): the Remaining steps are done. Gates pass, and the hand-check results are in `auto-plugins-2026-12-02.md`. The Jini gaps are in `jini-requests-auto-plugins.md`.

## Done (code written, not yet typechecked)
- `plugins/agent/{ui-design,presentation-design,image-prompting}`: new guidance-only plugins (original SKILL.md, `keywords`, `extensions.difm.provides`, `enabledByDefault`).
- All other `plugins/agent/*/plugin.json`: added top-level `keywords` and `extensions.difm.provides`.
- `contracts/plugin-contributions.ts` + `plugins/bundled-catalog.ts`: `enabledByDefault` enables a serverless bundled plugin on first install only.
- `plugins/auto-candidates.ts`: Jini search candidates from DIFM's registry; DIFM resolver port (`<<AGENT_PLUGIN>>` wrapper, entry skill = skill named like the plugin, else first); pointer = `invoke plugin.load {...}`.
- `plugins/auto-plugin-runs.ts`: `createScopedAutomaticPluginRuns` over DIFM ports; per-chat `chat_agent_plugin_state` table; mode from display setting `agentPlugins` (auto/ask/off); `guidanceForTurn` = offer → pick full (≤32 KB) / catalog / pointer → commit.
- `plugins/auto-plugin-tools.ts`: `load_agent_plugin` (Jini loadRegistration, run id remapped to the turn id in scope) and `search_agent_plugin_local` (Jini ranker + `projectAgentPluginSearchPage`); capability backstop; Activity row per auto-load.
- `plugins/auto-plugin-report.ts`: score + matched words for display.
- `commands/aliases.ts`: `plugin.load`, `plugin.searchLocal`. `commands/mcp.ts`: `invoke` appends `agentPluginGuidance` for commands with `guidanceCapabilities`. `packages/commands`: new `guidanceCapabilities` field. `design.screen.add` → ui-design; `deck.create`/`deck.add_slide` → presentation-design. Image: image-prompting matches picture/image words directly (no per-tool backstop; image-gen is an MCP tool).
- `desktop-agent-turn-policy.ts`: `agentPlugins` scope field; chat plan appends guidance (`withAgentPlugins`). `desktop-chat-main.ts`, `local-services.ts`, `chat-ipc.ts`, `chat-agent-plugins.ts`: wiring, Ask mode via the existing chat approval card, live `agent_plugin.auto` tool row, `forget` at turn end.
- Settings › How the AI can act: Automatic / Ask first / Off (`Settings.tsx`, `use-interface-preferences.ts`, `contracts/app-data.ts`), es strings in `settings-i18n.ts`, `chat-i18n.ts`.

## Remaining
1. Typecheck: run `npm run gates` from the repo root (the `apps/desktop` tsconfig path I tried does not exist). Expect a few type fixes: `surfaces: {} as ChatDeleteSurfaceDeps` cast, `record.files ?? []` (files is required), `emitSurface`/`publish` param types vs `AutomaticPluginRun`, `PrepareToolGuidance` tool descriptor shape, `rankAgentPlugins` signature, Activity port types.
2. Parity: add `plugin.load` and `plugin.searchLocal` to `development/parity/route-tool-parity.json` (check how command-only entries are listed there).
3. Lint size/complexity: extract helpers if `chat-ipc.ts`/`desktop-chat-main.ts` exceed limits.
4. Hand-check per the brief (port 5217, throwaway data dir, bundled Chromium): ui-design / image / presentation-design / weather / "hi"; no re-injection on a second design message (state table `decision.delivered`); Ask card; Off; measure the bytes (shown in the tool row input `bytes`).
5. Write `development/auto-plugins-2026-12-02.md` (pass/fail table) and `development/jini-requests-auto-plugins.md`.

## Decisions / Jini gaps (for jini-requests)
- `TurnPlan` is built before the daemon assigns a run id, so DIFM keys Jini's runs by a per-turn id kept in the scope and remaps `run.id` in tool handlers and `prepareGuidance`. Request: pass runId to `turn.plan` or allow re-keying.
- Jini's resolver and `buildAgentPluginSearchRegistrations` read Jini `activations.json` and only the eponymous skill; DIFM enablement lives in its registry, so DIFM supplies its own resolver and search tool over Jini's ranker/projection.
- `createScopedAutomaticPluginRuns` needs `ChatDeleteSurfaceDeps` only to pass to the host's ask port; DIFM passes an empty object.
- DIFM commands run through `invoke`, so the daemon's descriptor-based `prepareGuidance` never sees command metadata; DIFM adds a command-level backstop.
- Ask mode is yes/no (the existing approval card); "switch to auto" is in Settings.

## Warnings
- Weather and others still name skills by task (e.g. `us-forecast`); the resolver uses the first skill when none matches the plugin id.
- Changing bundled `plugin.json` changes digests; existing bundled installs are replaced on next seed (same version is not a downgrade).
