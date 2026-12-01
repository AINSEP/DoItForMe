# Agent plugin extraction · 2026-12-01

Branch `codex/extract-plugins` starts at `codex/merge-day2` (`66ef4178`).

## Moved features

| Feature | Previous ownership | Plugin |
| --- | --- | --- |
| US forecast | `main/adapters/weather.ts`, web-tool roster, chat guidance, and forecast-specific A2UI contracts and rendering | [Weather](../plugins/agent/weather). The stdio server supplies NWS forecast data. The skill specifies generic table, chart and source-link blocks and edits the existing surface for Celsius. The manifest maps older saved surfaces onto those blocks when chat history is read. |
| Job-feed watch and tracker import | `main/scheduler/job-board.ts`, the vendor-specific schedule editor, and `main/tasks/tracker-parser.ts` | [Apply to Jobs](../plugins/agent/apply-to-jobs). Its stdio server reads or parses public job feeds and parses markdown trackers. Its manifest supplies the task type, artifact labels, feed reader, deduplication fields and legacy schedule mapping. |
| Scheduled draft | `main/scheduler/ollama.ts` and `task-template.ts` | Desktop schedules now dispatch a prompt to the chosen installed engine. A prompt can watch a public URL or plugin feed and save the result to its run log or to a text artifact on a task copied from a template. |
| Media generation | `main/plugins/higgsfield-oauth.ts`, `higgsfield-package.ts`, `higgsfield-confirmation.ts`, and hardcoded catalog, guidance and wiring | [Higgsfield](../plugins/agent/higgsfield). The bundled stdio proxy forwards authenticated MCP requests. The established package ID remains `higgsfield-media`. |
| Channel API and setup copy | `packages/messaging/src/adapters/telegram*.ts`, desktop messaging/vault wiring and the settings panel | [Telegram](../plugins/agent/telegram). The plugin owns its Bot API transport, setup text, and pairing command. The desktop renders settings for enabled channel plugins. |
| Cover-letter editing | `main/tasks/activity.ts`, `main/tasks/service.ts`, `TaskArtifactDraft.tsx` and `task-links.tsx` | The kind and label come from the task type. Any pending text draft can be edited with the same optimistic content check. |

Each of the four plugins supplies `plugin.json`, `mcp.json`, `skills/`, and a Node stdio entry point. The desktop discovers bundled packages from their manifests. The upstream package roster lives in [catalog.json](../plugins/agent/catalog.json).

## Host interfaces and data

- `assistant_render_ui` takes one generic data root and reuses a chat-owned `surfaceId` for edits. The renderer supports cards, lists, tables, line/bar/pie charts, links, images and forms. Chart units and table column labels are ordinary display data.
- `invoke_plugin_tool` exposes manifest-allowlisted read tools from enabled bundled plugins. Channel, feed parser, tracker and OAuth proxy methods have separate host entry points and are outside the chat tool allowlist.
- Schedules use `run-prompt`, `watch-url` and the existing chat retention handler. URL watches use public-address-only GET and deduplicate plugin feed entries by source and entry ID. Old schedule JSON and next-run timestamps are copied to `scheduler_input_upgrades`. Existing run histories stay linked to the same IDs. The one-time migration copies prior seen entries into the new feed ledger. It pauses old local-engine schedules for explicit engine selection before anything can run through a hosted CLI. CLI token limits are enforced against reported usage as it arrives.
- OAuth discovery, browser sign-in, key material, transport and native approval remain host-owned. A bundled manifest supplies its allowed origins and read tools. The host uses its existing encrypted OAuth vault and sends one scoped bearer to the stdio proxy per request. The original package ID, server name and URL preserve connection and grant identities.
- The generic channel contract supplies inspect, receive and deliver operations. The host checks the paired sender, restricts approval replies to recorded messages, and keeps uncertain delivery distinct from confirmed non-delivery. The first channel startup checks the existing scoped vault row and enables the packaged channel if it already has an account. Existing pairing, cursor, reply, notification and encrypted credential IDs are reused. Disabling the plugin preserves that state.
- The tracker parser returns data to a reviewed import. DIFM validates task inputs, detects duplicates, and creates approved rows atomically. The known prior bundled package revision upgrades by its archive digest and keeps enablement, task types, overlays and records.

## Core audit

The production source scan covered `apps/desktop/src` and `packages/*` for the named integrations and for engines, other vendors, job sites, and workflow-specific labels. The production scan found no remaining implementation references for the four extracted vendors. The remaining integration and workflow references are listed here.

| Remaining in core | Reason |
| --- | --- |
| Claude Code, Codex, and Antigravity CLI inventory, launch flags, attachment capabilities, and sign-in labels | These are the app's chosen execution engines. The engine inventory and Jini launch bindings remain the desktop host boundary. Schedule contracts and UI consume engine IDs and labels dynamically. |
| Action Items workflow and To-do review | The existing plugin owns skill guidance. The local review queue, note links, To-do binding and review page still use dedicated host contracts. Extracting the whole workflow requires a generic plugin inbox and artifact/reference contributions with a migration for those records. |
| Chat retention schedule | This is host maintenance for the chat database. It applies the same scheduler to the host’s pinned and active-chat protection. |
| Task lifecycle IDs such as `screening`, `ready-to-submit` and `submitted` | These are persisted workflow states shared by task records, inbox filtering and review guards. Task types can override their labels. |
| PDF, word-processing and spreadsheet formats, optional FFmpeg and Sharp, and chart/SQLite libraries | These are file formats and implementation dependencies behind generic Library, document and rendering interfaces. |
| Public web user-agent repository URL | The project contact URL identifies DIFM to public web servers. It is never used as an integration endpoint. |

## Jini follow-ups

- Expose package-relative stdio launch from an installed revision, opaque per-call credential grants, and host-scoped service contributions for channels, feed parsers, and offline schema upgrades. DIFM currently binds these locally for bundled packages.
- Generalize per-run configurable CLI isolation and a text-only engine output and usage port. The desktop currently composes those features from the existing host lifecycle, stream and CLI bindings.
- Provide a generic reviewed-record contribution for a plugin-owned queue, links and typed artifacts if Action Items is to move out of the host.

## Initial verification

The walkthrough used a copy of the built Electron app under `/private/tmp/difm-extract-handcheck.zax81l`, with new application data and a separate, file-only Codex profile. The DevTools port was `9347` and the assistant bridge selected `59952`. Codex attempted both submitted turns. The walkthrough used one UI interaction at a time through DevTools.

| Check | Result | Observation |
| --- | --- | --- |
| `npm run gates` | Pass | Exit 0. Both the typecheck and build stages passed. |
| `npm run typecheck` | Pass | Exit 0. |
| `npm run build` | Pass | Exit 0. Vite reported its large-chunk warning. |
| Agent Plugins roster | Pass | Weather, Higgsfield, Telegram and Apply to Jobs appeared as bundled agent plugins. Weather switched on. [Screenshot](extract-plugins-2026-12-01/01-agent-plugins.png) |
| “5-day LA forecast” | Blocked | The prompt ran through Codex with Weather enabled. The isolated Codex profile requested sign-in before any forecast could render. [Screenshot](extract-plugins-2026-12-01/04-forecast-sign-in.png) |
| “make it Celsius” | Blocked | The follow-up also reached Codex and requested sign-in. The initial run could not verify the live surface edit. [Screenshot](extract-plugins-2026-12-01/04-forecast-sign-in.png) |
| Schedules editor | Pass | The job picker showed Chat retention, Run a prompt and Watch a URL or feed. Run a prompt exposed generic engine, prompt, template and URL fields. [Screenshot](extract-plugins-2026-12-01/02-schedules.png) |
| Telegram settings | Pass | Messaging initially asked for a channel plugin. After enabling Telegram, Messaging rendered its manifest-provided description, BotFather instructions and empty credential field. [Screenshot](extract-plugins-2026-12-01/03-telegram-settings.png) |
| Live Telegram pairing and Higgsfield OAuth | Outside walkthrough | Existing credential and pairing compatibility was reviewed from the migrations. No live bot or media account was connected to the isolated profile. |
| Shutdown | Pass | Sent SIGTERM, then SIGKILL, to Electron PID `45090` after the window closed and the process remained. Tracked helpers `45371`, `45372`, `45586` and CLI/bridge children `46715`, `46716`, `47526`, `47527` exited. The two isolated ports cleared. |

The isolation profile had no engine credentials. The walkthrough did not use the owner’s DIFM profile or port `5176`. No automated test suites ran.

## Weather-only recheck

Claude Code with Opus completed the walkthrough using its existing sign-in. The two Electron copies used separate application profiles under `/private/tmp/difm-weather-recheck.ia4V79`. The first used DevTools port `9357` and assistant port `63052`. The rebuilt copy used DevTools port `9358` and assistant port `63921`. No fallback engine was needed. The temporary Codex sign-in copy prepared for the fallback was removed unused.

The first run rendered and edited the card, but its tool result had a masked digit in the NWS source URL. The bundled MCP launcher passed `ELECTRON_RUN_AS_NODE=1` as connection environment data, which the transport scrubs as literal secrets. The launcher now puts the Electron flag and module path in the resolver's `launchEnv`. The Weather skill in version 1.0.1 also tells the assistant to use the returned source URL verbatim and omit it if it is unavailable.

| Weather check | Result | Observation |
| --- | --- | --- |
| Enable Weather and ask “5-day LA forecast” | Pass | Version 1.0.1 returned the live NWS forecast. One `difm.data-view` surface rendered five rows, a high/low line chart in Fahrenheit, and the source link. The link matched the complete URL in the plugin result. [Fahrenheit screenshot](extract-plugins-2026-12-01/05-weather-fahrenheit.png) |
| Ask “make it Celsius” | Pass | The chat recorded one create event and two updates for surface `e55e4863-f326-4b57-8036-154eb46ccacf`. The first high and low converted from 64°F/53°F to 18°C/12°C. Conditions, precipitation chances and source URL carried through the edit. [Celsius screenshot](extract-plugins-2026-12-01/06-weather-celsius.png) |
| Reload the renderer | Pass | The same conversation reopened with one Celsius surface, five rows, the Celsius chart and the NWS link. [Reload screenshot](extract-plugins-2026-12-01/07-weather-after-reload.png) |
| `npm run build` | Pass | Exit 0. Vite reported its existing large-chunk warning. |
| `npm run typecheck` | Pass | Exit 0. |
| `npm run gates` | Pass | Exit 0. Typecheck and build passed. |
| Shutdown | Pass | Stopped Electron PIDs `57806` and `61138` by exact PID. Their tracked helpers and Claude processes exited, and all four isolated ports cleared. |

The recheck covered only the weather flow. No automated test suites ran.
