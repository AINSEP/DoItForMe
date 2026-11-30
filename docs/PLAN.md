# Do It For Me — build plan for owner confirmation

2026-11-29 · Proposed. No implementation is authorized by this document.

## Summary

DIFM is a desktop task manager with chat at its center. Drop in a file or image, ask for an outcome, and pick an agent you already use. Start with a single local user. A chat is a task at first. The first useful outcomes are a filled PDF, a tracked job application, a saved visualization, and help with a Chrome tab the user selects.

**Reuse Jini end to end.** This is Tovu's stack without website-making, not a Tovu app or a new assistant framework. Use published `@jini-ai/*` 0.x packages and stay on 0.x. No sibling checkout imports, website servers, CMS, or Tovu site guests. DIFM owns its installer, data, page choices, and permissions.

- Keep vendor-specific code in plugins and adapters only. Product rules use small public entry points and know nothing about vendors.
- Inject everything that can vary or touch the outside world, including clocks, IDs, files, databases, secrets, agents, and UI hooks. Assemble dependencies once per app. Prefer the existing Jini seam to a new abstraction.
- Keep functions to 50 lines or fewer and cognitive complexity to 10 or less. Owned functions take one required argument object and, if needed, one optional object. For bugs, write a failing test before fixing them.
- Validate at every trust boundary, keep runs and inputs bounded, and recheck permissions before acting. An unbuilt capability stays hidden and returns an explicit unsupported result if called.

### How this reconciles the earlier draft

The Nov 27 owner decisions in the [engine comparison](agent-engine-comparison.md) and [browser design](browser-extension-design.md) take precedence over the Nov 29 draft. The reviewed browser design is the baseline for this proposal, even where its individual design choices were not recorded as owner decisions. We keep its shared debugger-backed engine, thin Chrome relay and native pairing instead of the draft's DOM-only pilot, five-tool architecture and pairing-token flow. We keep opencode as the default any-model path rather than adding a competing interactive API-key lane. The coordinator's MCP additions are included. The one-selected-tab pilot and the order of browser capabilities below are delivery choices, not changes to the browser design or engine roster.

## Architecture

- **Desktop window.** Electron displays a React shell and Jini chat. The renderer can ask only through a small, typed preload bridge. Electron main verifies the sending window and frame, and owns file pickers, app lifetime, permissions, and credentials.
- **Assistant host.** Start Jini's `createAssistantHost` in Electron main. Jini runs the installed CLIs as child processes. The host owns runs, event replay, tool dispatch, and approvals. Changing pages only detaches the view. Stop cancels the run. Quitting ends owned work in the first release. Use a supervised sidecar only if later background requirements or measured load justify it.
- **Agent engines.** The shipping defaults are native Claude Code (the user's unmodified binary), native Codex app-server, and opencode over ACP (Agent Client Protocol) on stdio. Pin opencode, download on first enable, use a DIFM assistant prompt and strict permissions, and never start its HTTP server. Other compatible ACP engines are advanced, best-effort options. Hermes is never offered, including under Advanced. Pi is not a DIFM engine. Jini's own loop is for bounded background work using a user-supplied API key, not the interactive any-model engine.
- **Chrome processes.** The MV3 extension talks to a native-messaging helper, which forwards to the running app over private local IPC. The helper has no app database, model, or agent runtime. It is not a second daemon.

| Reuse from Jini | Role in DIFM |
| --- | --- |
| `desktop-host`, `sidecar`, `devops` | Electron bridge, lifecycle, private local IPC, packaging and verification |
| `chat`, `ui`, `protocol`, `agentic` | Bridged chat, sidebar shell, run events, A2UI render tool and renderer, MCP-UI cards |
| `daemon` (`/host`, SQLite stores), `agent-runtime`, `db`, `artifacts` | Assistant host, events and agent links, scoped tool runs, agents, stores and file outputs |
| `agent-plugins`, `plugins`, `plugin-catalog` | Portable agent plugins, regular plugin host, lifecycle and catalog metadata |
| `mcp`, `oauth`, `platform` | Tool federation, external-server readiness and grants, OAuth, credentials and vault primitives |
| `memory`, `daemon/routines/sqlite` | Memory helpers and the starting point for later routines |
| Proposed `browser-control` | Generic engine and transports from the browser design, not an existing dependency |

The package map is based on checkout evidence. Verify the needed exports and native modules in a packed, non-Tovu consumer before pinning published 0.x versions. Tovu's desktop chat wiring demonstrates the bridge, but its site coupling, JSON conversations, and in-memory event path are not DIFM's storage plan. Reuse Open Marketing's explicit dependencies, feature boundaries, and test handoffs, not its deployment model or marketing rules. No DIFM `packages/` directory until actual shared code needs one.

### Local data

| Store in DIFM's private app-data folder | Owns |
| --- | --- |
| `chats.db` | Threads, messages, run events and cursors, agent-session links, and attachment references |
| `app.db` | Non-secret settings, plugin installs and grants, marketplace/catalog cache, saved visualization specs, memory and its search index, and redacted action receipts |
| `plugins/<stable-id>/<name>.db` | A plugin's own schema and data, next to the app's databases. For Jobs, `plugins/jobs/jobs.db`. |
| `attachments/` and `artifacts/` | Validated private copies of drops and separate outputs. The host issues opaque run/chat-scoped references and stages only approved inputs read-only. Users can export outputs. |
| OS-backed credential store | Secret values and tokens. The rest of the app stores references, not secret material. |

No cross-database joins or transactions in the first release. Only the host opens stores. When recovering from a crash, show unfinished work as interrupted or outcomes as unknown where appropriate. Replay saved events, never their effects. Unknown writes are not blindly retried.

## Pages

- **Chat** is the home page. Threads, file/image drops, agent picker, run status, Stop, approvals, and MCP-UI cards live here. Include running, waiting, done, failed and interrupted states.
- **Playground** opens a visualization from Chat or takes a new request through Chat. Start with documents and data tables, then add vetted chart components. A2UI is a validated description of the view. Save the description and source references, not generated HTML or code.
- **Plugins** shows the bundled catalog, install/enable controls, permissions, and External MCP connections and readiness. **Settings** manages agents, local data, and Chrome pairing and site rules.
- **Jobs** is a plugin page. It appears only when enabled. Use stable page IDs so the owner can add pages later without changing existing routes or resetting chat.

## Plugins and the first workflows

- **Agentic plugins teach and equip the assistant.** Reuse Jini's portable manifest, optional `mcp.json`, skills, references and lifecycle. Add a DIFM guidance overlay only for product-specific instructions. Installation grants nothing. Enablement adds eligible guidance and only approved tools. Use a fresh registry snapshot for new runs or reconnect where needed. Disablement blocks the next call, even from an existing run. Prompts never grant permission.
- **Regular plugins extend the app.** Use Jini's plugin host for declared pages, settings, and typed backend operations. Start with reviewed bundled modules, versioned contributions, and no arbitrary npm code in Electron. A plugin may use both systems, with each face declaring its capabilities separately.
- **Plugin-owned SQLite.** A plugin can request its own DB by stable ID and name. It supplies its schema, ordered checksummed migrations, and typed operations. The host resolves the path, runs migrations in order and atomically where supported, and grants only that store. No raw SQL or filesystem paths go to the agent. A failed migration keeps the plugin disabled and preserves its data. Disabling removes its page and tools, not its data. Purge is a separate user action.
- **Jobs** uses both systems. Its skill helps read a pasted listing or attachment and flags uncertain fields. A typed operation initializes its DB on first use, then saves or updates the listing by stable identity. The Jobs page reads the same store and lets the user update application status. A draft never implies the user applied. Do not submit applications in this workflow.
- **Higgsfield** shows where a vendor belongs. Reuse Jini's bundled skill and hosted MCP declaration behind a DIFM overlay, not a vendor branch in the shell. Separate discovery and status from generation. Keep credentials host-side and confirm paid or unknown-cost generation. Cloud checks use a fake server, with no live generation required.
- **PDF forms** start with fillable AcroForms (text, checkboxes and common choices) through a replaceable PDF adapter. Inspect fields, show proposed values for correction, save a separate copy, and reopen it to verify the fields. Give a clear unsupported result for scanned, XFA, encrypted or signed PDFs. No signing or submission.

## MCP

1. **Tools for DIFM's runs.** Feed each supported adapter the same admitted tool registry via Jini's run-scoped MCP bridge. The host scopes credentials to the run, makes approval decisions and rechecks on each dispatch. A raw shell or personal MCP configuration is not a grant to use DIFM tools. An adapter that cannot enforce the required scope does not get restricted tools.
2. **User-added External MCP servers.** Reuse Jini's federation, External MCP settings components, readiness probe, and OAuth. Adding a server, signing in, and granting selected tools are distinct steps. Show readiness and failures. Keep grants per server and tool, with writes separately authorized. Revocation, removal, or incompatible tool changes stop affected calls. Credentials stay with the host. Plugin-declared servers go through the same host admission rules.
3. **MCP-UI in Chat.** Use Jini's sandboxed card renderer. Only validated, scoped actions can return to the host for permission checks. A card gains no privileged IPC, filesystem access, or approval authority. A2UI in Playground is a separate surface.
4. **DIFM's own MCP endpoint.** Later, optionally let outside agents use a selected DIFM tool catalog. This is separate from the internal run bridge and off until the owner chooses its network reach, client identity and permissions. It must never inherit a desktop run's credentials, browser access, or grants.

## Memory and background work

- **One SQLite source of truth across engines.** Use a memory table in `app.db` with SQLite FTS5 full-text search. Keep recall short by putting pinned entries first, then choosing relevant and recent entries within a fixed budget. Expose bounded host-owned search and write tools and let the user view, edit, pin or delete items.
- **Markdown is derived.** Build a short Markdown digest from SQLite for each run and hold it fixed for that run. No second writable Markdown memory store. Reject oversized writes and scan them for prompt injection, leakage and invisible characters. Treat extracted facts as candidates, not authority.
- **Reuse what exists.** Jini's `memory` package brings note validation, scanning and extraction helpers where verified. Its current Markdown/`INDEX.md` store is not DIFM's authority. Add SQLite storage and digest seams rather than copying or mirroring whole note stores. Embeddings come later only as an opt-in `sqlite-vec` plugin.
- **Later.** Borrow Hermes's bounded memory and write scanning, schedule tools on Jini routines, and deny-by-default owner-channel pairing, not the engine. When scheduled work is added, bound time, tokens and cost. No unattended pay, send or delete authority without explicit schedule-specific consent. Jini's provider tool loop can run short tasks such as scheduling decisions, memory consolidation, or an independent reviewer. These are separate from the first release.

## AINSEP in Chrome

Follow the [browser design](browser-extension-design.md) for the protocol, tool list and Chrome limits. The same app-owned engine serves real Chrome and an isolated Electron browser pane, with Playwright over a per-tab debugger transport. The pane is first a contract check, not a new public sidebar page. The branded MV3 extension relays only allowed operations and independently enforces tab ownership, blocked sites and Stop. Chrome starts the allowlisted native helper, which uses a current-user socket or pipe to reach DIFM. The app asks once per Chrome profile, with no token to copy. The design's authenticated WebSocket fallback stays off by default and out of the first Chrome delivery.

- Start with one tab the user selects in their real Chrome profile. The design supports tabs opened, shared or claimed by a session later. A tab has only one owner. Before reads or actions, check the active run, tab, current document, allowed site and, where relevant, target frame. Block browser and extension pages and unrelated tabs. Apply the same checks on navigation and redirects. Stop, disconnect, restart, detachment, or tab close invalidates pending actions. A reconnect does not replay a write.
- Use bounded accessibility snapshots, readable text and masked screenshots. Page content is untrusted. Element references expire when their snapshot or document changes. No raw script, debugger commands, browser-wide debugging, or cookie access for agents. The extension pauses on Stop even if the app is unavailable. Login and CAPTCHA hand off to the person.
- The host applies deterministic site rules and asks before sensitive actions in trusted app UI, not chat. Submit, pay, send and delete cannot silently bypass that gate. Approval binds the exact action and target, expires, and is rechecked at dispatch. Keep redacted receipts, not page contents or typed values. Preview screenshots before sending to an agent and omit them from history by default.
- Add allowed ordinary form actions only after the confirmation path works. Test origin-bound vault fills and user-picked uploads behind their own gates before enabling either. The model never receives the secret or an arbitrary path. Pay, send, delete, wider tab control and download management are not part of the first Chrome release. Keep the design's confirmation rules if those capabilities are added later.
- Any DIFM-driven agent can use these tools once its adapter passes the same scoped MCP and approval contract. Verify against the default three engines plus `agy` in the browser compatibility matrix, per the all-CLIs rule. `agy` is not an extra shipping default. Cloud workflow checks use owned fixture tabs; unsupported adapters get no browser tools.

## Build slices

After confirmation, start with the cleanup gate below. Then Codex writes all code and tests, one slice at a time. Opus runs the checks in the cloud and reviews evidence before the next slice starts. Each handoff in `development/` includes commands, fixtures, expected results, and the required OS/browser. Use fake accounts, a local fixture site and disposable app data. Where real CLI protocol coverage is needed, prove the actual adapter contract with controlled inputs and keep live account or paid effects out of automated checks.

| Slice and scope | Jini reuse or change | Done when the cloud run shows |
| --- | --- | --- |
| **1. Packaged desktop and durable text chat.** Fake agent, streaming, Stop and restart. | `desktop-host`, `ui/app-shell`, `chat`, `daemon/host`, `db`, `devops`. Bridge the chat store to the host port. | Fresh packaged app streams a turn, cancels a run, reopens the saved thread and rejects IPC from the wrong frame. Restart never replays an effect. |
| **2. Drop files and use native agents.** File/image drop and Claude Code/Codex selection. | `chat`, daemon attachment staging, `agent-runtime`, `mcp`. | Both adapter harnesses get only approved files and scoped tools. Forged refs fail. Switching pages does not cancel a run or duplicate its events. |
| **3. One MCP-UI card in Chat.** A bounded action on a local fixture card. | `chat`, `ui/mcp-ui`, `protocol/mcp-ui`, `daemon` surface exchanges. | Card renders and a valid action reaches the right run. Bad payloads, forged approvals and privileged IPC attempts fail. |
| **4. Save a Playground view from Chat.** Render a fixture document or CSV as a table. | `agentic/render-surface`, `protocol/a2ui`, `ui/a2ui`, `db`. | Valid view saves, opens and survives restart. Invalid view is rejected with an honest result to the agent. |
| **5. Install both kinds of plugin.** A fixture agent skill/tool and a regular sidebar page. | `agent-plugins`, `plugins/host`, `plugin-catalog`. Add a generic page contribution if needed. | Valid installs start disabled. Enabling contributes the page and admitted tool. Disabling revokes the next call. Invalid packages add nothing. |
| **6. Connect one user-added External MCP server.** OAuth, readiness and selected grants beside plugin management. | `mcp` federation/probe/External MCP panel, `oauth`, `platform`, `daemon`. | Local OAuth fixture reaches ready, a selected tool works, an ungranted tool fails and revocation blocks a live run's next call. No token appears in chat or logs. |
| **7. Track a role in Jobs.** One listing from Chat to a status change on the Jobs page. | `agent-plugins`, `plugins`, `db`. Scoped storage contribution. | Fixture DB upgrades, duplicate listing produces one record, status survives restart and another plugin cannot open the store. |
| **8. Fill a PDF copy.** Review a fixture's proposed field values and export. | `daemon` approvals, existing attachment path, `artifacts`; PDF adapter stays in DIFM. | Final copy reopens with expected field values, original bytes stay unchanged, denial saves nothing and unsupported files get a clear response. |
| **9. Add opencode over ACP.** Pinned onboarding, assistant prompt and scoped tools. | `agent-runtime` opencode ACP pilot, `daemon`, `mcp`. Promote only after parity. | Pinned stdio adapter streams, cancels and calls the same tool path. Denial and revocation work, only approved files are staged and no opencode server is started. |
| **10. Remember one preference across engines.** Edit, search, pin and include a bounded run digest. | `memory`, `db` SQLite/FTS5, `daemon`, `agent-runtime` context hooks. | Stored fact survives restart, ranks with pin/recency, appears in a different agent's run digest, and stops appearing after deletion. Suspicious and oversized writes fail. |
| **11. Prove the shared browser engine in the pane.** Read a controlled fixture via the pane transport. | Proposed `browser-control`, `core`, `desktop-host`, `daemon`, `mcp`. | Installed pane reads a fixture snapshot through Chat, stale references and unowned targets fail, and no browser-wide debugging listener exists. |
| **12. Pair Chrome and read a selected tab.** Native bridge, navigate, snapshot, read and screenshot preview. | `browser-control` extension/native seams, `sidecar`, `daemon`, `mcp`. | Real Chrome and the unpacked extension pair against the fixture. Wrong origin, unrelated tab, disconnect and stale session fail closed. Reconnect after idle does not restore old authority. Masked screenshot previews stay out of history. |
| **13. Review and act in Chrome.** Click, type and review an ordinary fixture form submission. | `browser-control` policy, Jini confirmation and dispatch recheck, `agent-runtime` adapters. | Each required CLI path works on the same fixture. Denial, replay, redirect, injected instructions, stale targets and Stop cause no unauthorized write. |
| **14. Prove gated secret fill and picked-file upload.** Controlled test pages, first-release exposure only if the owner wants it. | `browser-control`, `platform` vault, `daemon` approval and attachment ports. | Synthetic secrets are origin-bound and absent from logs, snapshots and screenshots. A picked file uploads only after exact approval, and a wrong origin or unpicked file sends nothing. |
| **15. Package the owner beta.** Fresh desktop installation and Chrome pairing, including update/data checks. | `devops`, `desktop-host`, `db`, `browser-control` native registration. | Install and relaunch with a clean profile, upgrade seeded data, pair the intended extension, and quit without orphaned children. The cloud checks the beta package and disclosure checklist. Store approval is separate. |
| **16. Later, optional DIFM MCP endpoint.** Start with one explicitly granted read tool after owner confirmation. | `mcp` server, `daemon` permissions; add client auth binding only as needed. | Unauthenticated and revoked clients fail, an allowed client gets only its granted tool, and outside clients cannot inherit desktop or browser capabilities. |

## Jini changes — fold into the Tovu/Jini cleanup

Start with the items needed for slice 1. Track later seams alongside their first DIFM consumer. Check the packed export before extending anything, and ship generic fixes in 0.x without DIFM or Tovu policy in Jini.

1. **Desktop chat handoff.** Verify or extract neutral start, reattach, stop, event replay and approval IPC from Tovu. Prove sender validation and an approve/deny round trip in a packed, non-CMS consumer with no Tovu imports.
2. **Durable SQLite and trusted files.** The Jini checkout has `chat/store/sqlite` and daemon SQLite run stores, but the host's `ConversationStorePort` is a distinct interface. Verify or add the narrow adapter instead of a new chat store. Reuse daemon attachment storage and prove trusted opaque refs become `ApprovedAttachments` with scoped staging and cleanup.
3. **Adapter parity.** Verify run-scoped MCP, approved files, system context, cancellation and host approvals for native Claude Code, Codex and opencode ACP. Promote the ACP pilot only after cloud parity and include `agy` for browser compatibility. Unsupported scope must be explicit. Jini's provider loop still uses the same host policy for later background jobs.
4. **UI, plugin and External MCP seams.** Reuse A2UI routing and MCP-UI cards, External MCP OAuth/readiness/grants, and both plugin lifecycles. Extract only missing host-neutral wiring. Add page and scoped database contributions with the first consuming plugin, not a new plugin framework.
5. **Memory.** Verify reusable scanners and extraction helpers. Add or expose a neutral storage/digest seam and FTS5 support where missing. DIFM owns ranking and retention policy. No competing Markdown write path.
6. **Browser-control.** Track the proposed generic Jini package from the browser design with `core` as its only Jini domain dependency and the browser driver injected. Land it with the browser slices, not before slice 1. Keep branding, extension identity, manifest installation, app policy, approvals, and registration in DIFM.
7. **Packed-consumer proof.** Verify the public 0.x exports, native SQLite/FTS5, and a staged dependency closure using devops checks. No sibling checkout dependencies. Keep the PDF adapter, Jobs, and desktop product decisions in DIFM.

## Open questions for the owner

1. **Blocks slice 1.** Is macOS the first packaged cloud target, or must slice 1 also pass on Windows or Linux?
2. Which installed agent should onboarding recommend first, Claude Code or Codex, while still shipping the agreed defaults?
3. Which selected-tab workflow should be the first Chrome demo, and does it require a reviewed submission or picked-file upload?
4. Which redacted, fillable PDF should we use to validate the first PDF workflow?
5. How long should DIFM keep chat history, memory, résumés and outputs, and what should backups include?
6. Is a bundled plugin catalog enough for the owner beta, or do you need third-party distribution by then?
7. Should the first Chrome beta expose vault fill, or hand all sign-ins back to the user?
8. Should any future scheduled work keep running after the desktop quits?
9. When DIFM exposes its own MCP endpoint, should it be local-only, and which clients and tools should be eligible?
