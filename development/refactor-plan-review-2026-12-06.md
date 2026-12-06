# DIFM refactor master plan review — 2026-12-06

**Verdict — APPROVE WITH CHANGES.** Keep the direction, but do not dispatch the draft as written. First give the two hosts a stable composition API, give every shared integration file one editor, and keep data migrations and export-engine replacement out of the move-only cutovers. The replacement briefs below are ready for dispatch after the owner approves.

Reviewed `codex/refactor` at `7ebf13fa`. The architectural recommendations are grounded in the private template (§1, §1b, §3, §3b and §10). No template text is reproduced.

## Wrong, missing, or likely to collide

| Finding | What the checkout says | Required correction |
| --- | --- | --- |
| Scope is larger than the Wave 2 examples | `main/` has 119 direct files and 23 subtrees. `renderer/pages/` has 37 direct files and 21 subtrees. There are 11 existing feature directories, but `first-call` has no main and `codex-startup` has no renderer. The plan leaves out Memory, action items, schedules, workspace/setup, login routes, action modes, Playground and several host/kernel files. | Use the complete ownership map below. Bind host and UI sides only where they exist. Do not create empty layers or blanket new ports. |
| Main → renderer is transitive, not three import statements | `renderer/nav/panels.ts` pulls in Library, Office, Notes, PDF, Slides, Design and Memory metadata. `workspace-panels.ts` also imports Views routes. `main/commands/sidebar.ts` reaches sortable/sidebar layout and `main/localized-dialog.ts` takes nine renderer catalogs/helpers. `check-route-tool-parity.ts` imports some of the same route modules. | Extract pure route descriptors/types and native catalog data first, including the transitive inputs. Keep JSX, actual route rendering and the main-only localization adapter out of contracts. Preserve hash routes, order, aliases, copy and dictionary precedence. Follow the import chain to its leaves. |
| Cycles need classification | `tasks/TaskDetails.tsx` → `task-runner/TaskRunControls.tsx` → `tasks/task-query.ts`. `tasks/TasksPage.tsx` → `notifications/notification-location.ts`, while `NotificationBell.tsx`, `NotificationSettings.tsx` and `notification-inbox.ts` import `taskError`. These establish reciprocal **directory** edges, not necessarily file SCCs. `first-call/renderer/index.ts` imports Files' `ViewerContext` as a type. Files renderer imports First Call at runtime, while app contracts `workspace-context.ts` and `agent-page-route.ts` reach into Files contracts. | Separate the type, module and runtime graphs. Move shared viewer/route/context contracts without pulling either feature renderer into contracts. Extract the framework-free notification route and generic query error code, and consolidate Tasks/Task Runner. Do not claim the type import is a runtime cycle or that moving one type alone clears all edges. |
| Direct PDF/chat calls are not necessarily unredacted | `startServices` wraps the passed IPC adapter in `redactedIpc` before wiring both `wireChatIpc` and PDF. The diff should preserve that redaction and sender validation, including web mode's IPC adapter. Chat has 18 registration sites by source inspection. PDF's seven lexical `.handle` call sites undercount real channels because helpers and loops register multiple channels. Some PDF paths already validate through the command registry. | Inventory actual channels, polymorphic input, shared/bound registration and special call sites. Migrate Chat and PDF first to a common checked receiver, delegating command payload parse where the registry already owns it. Retain a named exception or later worklist for entry-point/specialized paths such as app version and the native control banner. Preserve rejected-frame behavior and errors, including events outside `.handle`. |
| Security scope misses the first port decision and an intentional non-web OS action | `apps/desktop/scripts/dev-port.ts` defaults web mode to 5176 and probes before the host's separate fallback. `main/index.ts` uses fixed macOS/Windows notification-settings deep links. Skill access currently accepts an absolute path but has only `workDir` at registration, not a protected profile root. | R0a owns both port entry paths, injects userData into the path guard, applies the same protection to reads/listings/writes, and preserves a separate fixed native settings action. Use the generic HTTP(S) guard only for public/caller-provided URLs. Preserve approvals and cover valid commands/paths as well as denials. |
| Command conversion changes real policy if treated as a mechanical rename | `registerAction` already wraps `command()`, conditionally enforcing `uiOnly` and normalizing JSON results. `registerNativeAction` supplies UI-only behavior, opaque output and an explicit output schema. `commands/legacy.ts` is not just registration. It resolves grants, approval revisions and real undo inverses, and calls original policy. The package derives `undoable` from `inverse`, not from a new `reversible` boolean. AJV currently handles both draft versions and formatting in `features/command-gate/main/legacy-input.ts`. | R1c snapshots IDs, visibility, risk, approval/undo, input variants, output envelopes and turn-one discoverability per domain. Keep a thin Jini registry bridge for runtime/host integration. Remove AJV only when all remaining legacy paths validate equivalently or have no consumers. No generic bypass across plugin/MCP and first-party policy. |
| Tool parity is not a merge-friendly append-only JSON task | `development/scripts/check-route-tool-parity.ts` reads legacy aliases/names, renderer route imports, contract-derived action variants, literal channels and recognized declaration forms. `parity-inventory.ts` is part of its detector. An unrecognized post-codemod declaration can falsely remove a command. A matching ID alone does not show that a specific UI variant, list/find or active context still works. | R1a/R1b rehome stable route/channel inputs and R1c teaches the detector its final forms. Freeze IDs and parity entries in move-only work. The coordinator owns intentional manifest edits and uses after-merge Cloud parity plus owner chat checks. Document human-only exemptions, especially signing, and preserve what AI can do before/after the human act. |
| The two hosts and preload are separate contracts | `main/index.ts` and `web-host/index.ts` both call `startServices`. Web also reaches into backups, word-worker, notifications, chat and MCP internals. `tsconfig.web.json` follows imported main modules under Node, which cannot use Electron as runtime API. `preload.cts` is deliberately self-contained. `main/main.test.ts` asserts selected literal groups and the bridge global, not the entire preload surface, and its suite will not run in the allowed workflow. | Publish one common start/stop API and small host-specific adapters, including the synthetic web sender path. Keep `preload/*.cts` placement, global, invoke/send/event symmetry, listener cleanup and both browser/Electron bridge mappings stable. Add read-only contract coverage to an allowed Cloud gate and schedule owner staged-app smoke separately. Do not replace preload literals with relative imports. |
| Calendar extraction is already a plugin migration, not creating a plugin | `plugins/agent/google-calendar/{plugin.json,mcp.json,server.mjs}` already ship the provider, OAuth metadata and tools. Vendor assumptions also live in Calendar command copy, `local-services.ts` proposal logic, `plugins/credential-tool.ts`, nav, Dashboard and calendar UI. Existing provider states/command IDs and persisted connection IDs are compatibility surfaces. | R1b uses the existing plugin to supply the vendor-specific capability and configuration through the neutral provider port. Preserve state/connection IDs, proposal-vs-write approval, source values and translated display copy. Use manifest data or a narrow plugin adapter, not a static import of the plugin server into the core. Reserve shared Dashboard/nav files until R1b lands. |
| Document, Office, Library and Views do not cut on directory lines | `main/library-wiring.ts` holds sheets along with library resources. Office has Notes and Sheets consumers. `renderer/live-document.ts` dynamically loads `pages/slides/export.ts`. `main/views/embedded-exports.ts` is a separate document exporter with font dependencies. `main/design/images.ts` reaches sharp. `HtmlDeckTools.tsx` imports Design dialogs and CSS. | Stage the Office→Documents, Views→Documents and Design→Library ports and renderer slots before dispatch. Give one job ownership of each exporter/worker and of path/export-map/lockfile edits. Retain PDF fonts, viewer worker/cMap assets and frame isolation. The named shared exporter is a follow-up, not a reason for two lanes to edit the same module. |
| Electron capture does not replace the browser-host implementation | `main/slides/render.ts` already has an isolated offscreen Electron path and a Playwright/CDP path for browser mode. Both provide more than screenshot pixels, including readiness, scaling and PDF behavior. There is a separate renderer export path. The root `playwright-core` dev dependency also serves `evals/lib/{browser,companion}.mjs`. The earlier input says Electron `printToPDF` for host PDF writing while the master proposes pdfmake for one writer. | Cut over the source layout first. Bind a static Electron adapter only from Electron composition, keep web export behavior or get explicit approval for a typed missing-capability outcome, and retain the dev-only package for its remaining users. Distinguish print-layout PDFs from document/blob writers. Share a capture port where the semantics match. Workspace page screenshot handles and isolated slide pages are distinct host concerns. Verify 0.7.8 port signatures before wiring them. |
| Setup, lifecycle and storage need serialized edits | `local-services.ts` wires phone/chat/tasks, trash, calendars, records and notifications together. Tasks also consumes Library/Notes/plugin grants. Settings embeds Messaging, Notifications, Action Modes, Voice, Trash and Workspace. Dashboard composes Calendar. Vault filenames and encrypted scope assumptions are encoded in `backups/{archive,snapshot,restore}.ts`, not just Secrets. Browser and Electron use separate relative `.cjs` Word workers. | Preserve start order, rollback/shutdown, timers, key files, schema names and worker packaging for the moves. Assign cross-feature glue to composition. Job pairs can implement using ports, but only the coordinator switches shared registrations. Vault migration is serial with backup/restore after the structural wave. Worker dedup is separately reviewable. |
| Freeze applies to imports too | Frozen `renderer/views/ViewCanvas.tsx` imports `pages/slides/DeckEmbed.tsx`, `components/{ShellChrome,ChatCharts,ChatDataView}.tsx`, First Call and Page Check. Frozen Design `engine.tsx` imports `ScreenFrame.tsx`. `capture.ts` imports `screen-document.ts`. Frozen `CanvasEditor.tsx` imports multiple relative Views members. | Byte-preserve all 13 files and keep their relative entry points stable. Where a neighbor must move, use a narrow compatibility entry that introduces no cycle, or leave the neighbor in place. Record each retained edge in the baseline. Do not slide a canvas migration or CSS redesign into Views. |
| “Append-only” and shared dependencies are not a parallelization model | `App.tsx` includes static and lazy route paths. `renderer/i18n/dictionaries.ts` imports and orders translated bundles, and renderer-effects keys debt by file path. Files moving without content changes can appear to add debt. A shared `node_modules` is neither a safe worktree contract nor a reason for a fixed concurrency limit. | Coordinator owns the boot list, App/Settings shell wiring, dictionaries, public route metadata, bridge/preload, parity and debt JSON, root manifests/lockfiles and packaging. Give slices their own binds, catalog exports and before/after debt keys. Use rename-aware, non-growing transfers and serial final registration. Use each worktree's approved dependency setup and schedule by file ownership. |

Two other scope corrections. The existing desktop lint already scans TypeScript/TSX for complexity and length under the app. The specific TSX blind spot is renderer-effects. The i18n scanner only checks TSX under the renderer and does not prove dictionary key coverage. Package lint scripts have different scopes, so making a glob bigger inside the desktop config does not on its own run it outside the desktop directory. Also, the repo uses `node:sqlite` for desktop storage. The reference to better-sqlite3 in the inputs is not permission to change the driver.

## Order and the three decisions

1. **Keep slices inside `apps/desktop/src/features/<f>`.** Follow the current source and Vite/NodeNext conventions and existing bounded `@difm/*` packages. A feature need not have all three sides. Promote only when there is a real second consumer or a release/package need, with a public API and isolated staged build. §§3 and 3b distinguish the desktop retrofit from the new-app packaging model.
2. **Do R1c before Wave 2, with domain-sized commits.** That gives later jobs a single first-party declaration shape and a working parity detector. Keep transport adapters and validation for unconverted external schemas. Don't combine moving a feature with changing its contract, metadata or registration.
3. **Don't add a blanket `max-params: 2` error.** Arity does not enforce object shape, and it flags callback/implementation signatures unrelated to the goal. For new hand-authored public service/binder APIs, prefer the agreed required input/optional options objects. If needed enforce that scoped shape with an AST rule later and ratchet existing findings. Keep cognitive-10, depth-3 and no-empty-catch ratchets now.

| Dispatch | Cutover / gate |
| --- | --- |
| **R0a → R0b** | Correct the contradictory “serial”/“parallel” direction. R0a deletes a UI file and its renderer-effects debt entry, changes shared launch wiring, and should land before R0b captures the first approved baseline. Prepare guard tooling in isolation if useful, but take the authoritative snapshot only after R0a. |
| **R1a → R1b → R1c** | Extract pure contracts and shared renderer seams before binding. R1b preserves two-host boot, publishes composition slots and a plan for remaining IPC sites, and inventories cross-slice adapters. R1c owns parity semantics and is last to bulk-edit command contributors. At the checkpoint, Cloud verifies parity, i18n, dependency rules, lint, types and build on the authorized integration ref. |
| **Wave 2 pilot → paired cutovers** | Pilot **Library–Media** to prove the entry, bind, CSS/catalog and no-growth baseline rekeying. Once those mechanics and all R1 seams are confirmed, parallelize disjoint implementations only. On the communication path, land **Chat** and **Secrets–Vault** seams before **Messaging–Notify** and cut over **Tasks** after Chat, Library, Notes and Notifications ports are available. On the editing path, **Notes–Office** and **Documents** agree on Office/Sheets and export slots before either switches, then **Views–Design** cuts over after Documents, Library image and Extensions contribution ports. **Extensions** needs the Vault seam. **Admin** can prepare concurrently but integrates after the messaging/settings, activity and trash/backup seams exist. These are dependency constraints on integration, not reasons to duplicate glue. |
| **Wave 3 / 4** | Split behavior-changing keyring migration from the Secrets move and run it with Admin backup/restore review. Serialize storage and UI cutovers that share adapters/contracts. Defer dependencies on unreconciled Jini APIs, the canvas host migration and removal of browser runtime capture until published/version-aligned support and both hosts are verified. Scope any Jini UI swap to the owner-approved surface. |

For each cutover, the coordinator reconciles shared files and debt transfers against the integration base, and checks existing channel, route, input variant, catalog and asset manifests before asking the owner about a push. Cloud is the code gate. Any visual/chat check is a separate authorized owner activity on disposable data and a non-5176 port. Evals and journeys are optional owner-requested follow-ups, never CI or a condition for completing the local briefs.

## Guard decisions and baseline design

Use isolated, deterministic guard scripts in DIFM. Compare both findings and the proposed allowance to a **trusted integration base**, requiring a resolved base and sufficient history in Cloud. On first adoption, generate against the source at the agreed post-R0a SHA and review the snapshot in a dedicated commit. Never synthesize empty allowances when a base should exist. Stable identities should include rule, owning module/symbol (and occurrence when needed), with value or multiplicity. Exact Git rename mappings or individually reviewed equivalent moves may rekey the *same* debt without raising it, including no relaxation for frozen files. Fail new or worsened entries, remove stale allowances and drop reduced counts. Don't use whole slices or frozen paths as ignored debt.

| Source inspected | Decision | DIFM baseline / execution |
| --- | --- | --- |
| `/Users/la/Programming/Jini/eslint.config.mjs`, `/Users/la/Programming/Jini/development/quality/sonarjs.config.mjs` | **Adapt** the strict scoped SonarJS setup. **Skip** copying the full Jini presets and path scopes. Merge into DIFM's actual source/CLI config, using supported parser/plugin versions in the sole lockfile. | Keep existing in-scope function limits. Start cognitive-10, depth-3, no-empty-catch and any newly covered scopes with findings from the trusted base. Use one blocking baseline-aware invocation per metric. Don't leave a second raw-error invocation that ignores the allowance. Add why/recovery to targeted existing catches. |
| `/Users/la/Programming/Jini/scripts/lib/debt-base.mjs`, `/Users/la/Programming/Jini/scripts/lib/debt-base.d.mts` | **Copy the helpers as-is** (including the declaration if read by TS callers). They are repo-agnostic. Require the caller to set the trusted base and first-push metadata in Cloud. | The reader is not a baseline generator. Caller distinguishes deliberately absent on adoption vs unavailable history/later disappearance. Don't silently fall back to current HEAD in CI. |
| `/Users/la/Programming/Jini/scripts/check-complexity.mjs` | **Adapt.** Keep AST function labels and two-way debt comparisons, but replace package/config/glob, baseline and invocation roots. | Cyclomatic 10 and cognitive 10 per function. Add depth and empty-catch scans if the same runner can identify nodes reliably. Keep separate rule records. Do not invent cyclomatic debt in the existing enforced app scope. |
| `/Users/la/Programming/Jini/scripts/check-size.mjs` | **Adapt only the scanner/diagnostics.** **Skip** its 80-line error, blocking 500-line comparisons and unreviewed exception file. | Keep DIFM's current 50-line function error. Report files over 500 lines and trend against a snapshot without making that report a gate failure. Use the existing line-count semantics where already enforced. |
| `/Users/la/Programming/Jini/scripts/check-hook-injection.mjs`, `/Users/la/Programming/Jini/scripts/check-hook-injection-lib.mjs` | **Adapt** CLI scope and trusted-base comparison and reuse the AST scanner. Existing CLI defaults to packages/examples and compares counts against the working baseline only. | Scan `src/renderer`, `src/features/*/renderer` and relevant package React source. Preserve component/hook occurrence identity on moves, disambiguating common names across features. Enforce new view-hook injection, with normal React built-ins exempt and wired hooks allowed at the composition boundary. |
| `/Users/la/Programming/Jini/scripts/check-why-comments.mjs`, `/Users/la/Programming/Jini/scripts/check-why-comments-lib.mjs`, `/Users/la/Programming/Jini/scripts/check-why-comments-lexer.mjs` | **Adapt** the CLI and source suffixes and reuse the comment matching. **Skip** Jini's `origin/refactor/terra` fallback and sibling Tovu search. It is a loss-of-comments guard, not a detector of new non-obvious code. | Compare committed base/head, include `.mts`/`.cts`, let moved rationale survive in maintained DIFM source, and exclude job reports, baselines, vendored/generated code from the evidence corpus. Start loss allowances at zero after R0a, or keep a reviewed exact-hash exception for an intentional deletion. New rationale is code review. |
| `/Users/la/Programming/Tovu/eslint.config.mjs` references `/Users/la/Programming/Tovu/development/sonarjs/policy.mjs`, `/Users/la/Programming/Tovu/development/scripts/complexity-eslint.config.mjs` and `/Users/la/Programming/Tovu/development/scripts/size-eslint.config.mjs` | **Skip wholesale copy.** Adapt the split between reports and focused enforcement if useful. The config pulls in Tovu local policy and rules, and some scopes warn at cognitive 15, not 10. | Don't adopt Tovu's project references, rank maps, broad recommended policies or suppressions. Use the DIFM thresholds and ownership graph. No separate duplicate baseline for the same rule. |
| `/Users/la/Programming/Open-Marketing/development/scripts/boundaries.mjs` (imports `/Users/la/Programming/Open-Marketing/development/scripts/workspace.mjs` and `/Users/la/Programming/Open-Marketing/development/scripts/studio-tool-parity.mjs`) | **Adapt** import reading, rule-table shape and dependency-cruiser invocation. **Skip** OM's package/kind rules, Studio parity, Policy exception, CLI and reporting checks and workspace helpers as-is. | Resolve actual TS/TSX/MTS/CTS, package exports, Vite/CSS/asset paths and known runtime plugin loaders. Include type-only edges in layering, and distinguish module/type SCCs from runtime file SCCs. Baseline exact directional edges and cycle membership or normalized edges, not counts alone. Gate new edges/cycles, add public-entry and one-bind-per-real-feature checks and report unresolved static edges. |
| DIFM's `apps/desktop/{eslint-renderer-effects.mjs,eslint-renderer-ui.mjs,scripts/i18n-check.mjs}`, `development/{scripts,parity}/` | **Extend in place** instead of copying other apps' parity, theme or i18n code. | Preserve live parity variants and true exemptions. Include all feature renderer TSX in the same real TS project, include package CSS virtual files in lint, keep palette files exempt by exact path, and verify translated key/placeholder coverage in addition to hardcoded-copy detection. Use path/semantic count baselines only for pre-existing newly visible findings. |

Gradually enforce architecture, not theoretical dependencies. Types, pure policies and schema data belong in contracts or shared code. Concrete adapters are constructed by binds and injected. Keep existing runtime plugin discovery and intentional loading edges, and don't convert optional/browser-incompatible imports into top-level side effects. Use an honest memory double for meaningful ports, with a shared behavioral specification. No automated suite runs here.

## Corrected slice map

Every Git-tracked immediate file and directory is listed exactly once. Main names are relative to `apps/desktop/src/main/`. Page names are relative to `apps/desktop/src/renderer/pages/`. A directory assigns ownership of its contents, not blanket permission to move imports that the freeze or a shared caller pins. The map is the ownership target, not a renaming script.

| Owner | Main files and trees | Renderer page files and trees | Ambiguities / pins |
| --- | --- | --- | --- |
| Chat | `assistant-bridge.ts`, `chat-ag-ui-approvals.ts`, `chat-ag-ui-turn.ts`, `chat-agent-plugins.ts`, `chat-approval-cards.ts`, `chat-database.ts`, `chat-files.ts`, `chat-ipc.test.ts`, `chat-ipc.ts`, `chat-live-document.ts`, `chat-mcp-transport.ts`, `chat-migration.ts`, `chat-references.ts`, `chat-render-tool.ts`, `chat-reply-stream.ts`, `chat-run-projection.ts`, `chat-run-stream.ts`, `chat-run-watchdog.ts`, `chat-runs.ts`, `chat-search.ts`, `chat-startup-tools.ts`, `desktop-agent-inventory.test.ts`, `desktop-agent-inventory.ts`, `desktop-agent-runtime.test.ts`, `desktop-agent-runtime.ts`, `desktop-agent-selection.test.ts`, `desktop-agent-selection.ts`, `desktop-agent-turn-policy.ts`, `desktop-chat-main.ts`, `desktop-inventory-cache.test.ts`, `desktop-inventory-cache.ts`, `memory/`, `memory-wiring.ts`, `phone-artifacts.ts`, `phone-chat.ts`, `phone-reviews.ts`, `phone-run-store.ts`, `surface-upgrades.ts`, `workspace-tools.ts` | `memory/` | Memory is a distinct bounded subdomain, with `packages/memory` retained. Chat owns phone-run lifecycle. Tasks owns its queue UI. |
| Tasks | `action-items/`, `scheduler/`, `scheduler-wiring.ts`, `task-runner-context.ts`, `task-runner-external.ts`, `task-runner-host.ts`, `task-runner-storage.ts`, `task-runner-tools.ts`, `task-runner-workspace.ts`, `tasks/` | `action-items/`, `schedules/`, `task-runner/`, `tasks/` | Tasks-run and Schedules keep independent existing bind entries. `task-runner-external.ts` uses a narrow external-tool capability. Task and phone review views read Chat through a port. |
| Notes–Office | `notes/`, `notes-wiring.ts` | `notes/`, `office/` | After the R1a shared split. Office sheet opening/rendering is wired by composition to Documents. |
| Library–Media | `library/`, `library-wiring.ts`, `ocr/` | `library/` | Existing Files remains a distinct feature with Library-facing ports. `library-wiring.ts` currently includes sheets, so split the binding before moving it. |
| Documents | `pdf/`, `sheets/`, `sheets-wiring.ts`, `slides/` | `pdf/`, `pdfs/`, `sheets/`, `slides/` | Includes both PDF surfaces. Frozen Views pins the legacy `slides/DeckEmbed.tsx` entry. |
| Messaging–Notify | `desktop-notification-adapter.ts`, `messaging-approvals.ts`, `messaging-channel-mcp.ts`, `messaging-chat.ts`, `messaging-events.ts`, `messaging-notifications.ts`, `messaging-tools.ts`, `messaging-vault-adapter.ts`, `messaging-voice.ts`, `messaging-webhook.ts`, `messaging-wiring.ts`, `notification-channel-registration.ts`, `notification-sources.ts`, `notifications-migration.ts`, `notifications-wiring.ts` | `messaging/`, `notifications/` | Phone execution, secret material and voice are ports. Settings and Dashboard get injected sections/data. |
| Secrets–Vault | `api-key-declarations.ts`, `api-key-status.ts`, `api-keys-ipc.ts`, `api-keys.ts`, `desktop-vault-migration.ts`, `desktop-vault-wiring.ts`, `desktop-vault.ts`, `fast-api-keys.ts`, `login-approvals.ts`, `login-commands.ts`, `login-csv.ts`, `secret-cards.ts`, `secret-refs.ts`, `secrets-ipc.ts`, `secrets-schema.ts`, `secrets.test.ts`, `secrets.ts`, `website-logins.ts` | `Secrets.tsx`, `passwords/`, `secrets-i18n.ts`, `secrets.css` | Reference metadata flows across slices. Admin keeps backup format and restore ownership. Website login relations to Browser are wired, not copied. |
| Extensions | `action-modes/`, `ainsep/`, `browser-tab/`, `computer-use/`, `desktop-mcp-wiring.ts`, `external-mcp-adapter.ts`, `external-mcp-confirmation.ts`, `external-mcp-connection.ts`, `external-mcp-credentials.ts`, `external-mcp-elicitation.ts`, `external-mcp-ipc.ts`, `external-mcp-oauth.ts`, `external-mcp-store.ts`, `external-mcp-tools.ts`, `external-mcp.ts`, `fast-api-executor.ts`, `mcp-ui-sandbox.ts`, `plugins/`, `skills/`, `web-tools.ts` | `AgentPlugins.tsx`, `ExternalMcpPanel.tsx`, `Integrations.tsx`, `PackageInspector.tsx`, `PackageInstall.tsx`, `PackageLayout.tsx`, `PackageList.tsx`, `PluginCatalog.tsx`, `PluginLayerViews.tsx`, `Plugins.tsx`, `SkillImport.tsx`, `Skills.tsx`, `action-modes/`, `agent-plugins/`, `integrations-i18n.ts`, `integrations.css`, `package-inspector.css`, `packages.css`, `plugins-i18n.ts`, `skills/` | Fast API execution also serves Chat/Tasks and gets an explicit port. The browser-host MCP sandbox import needs a host entry. Generic slots stay composition-owned. |
| Admin | `backups/`, `command-activity.ts`, `dashboard-day.ts`, `dashboard.ts`, `records/`, `run-activity.ts`, `saved-charts.ts`, `tool-activity.ts`, `tool-row-summary.ts`, `trash/`, `workspace-setup.ts` | `Activity.tsx`, `Dashboard.tsx`, `Settings.tsx`, `Trash.tsx`, `activity-i18n.ts`, `activity.css`, `dashboard-i18n.ts`, `dashboard.css`, `settings-i18n.ts`, `settings.css`, `trash-i18n.ts`, `trash.css`, `workspace/` | Admin owns shell-facing settings UI/data, but integration wiring for Settings/Dashboard is reserved to the coordinator. Saved chart data and Records have other consumers. |
| Views–Design | `design/`, `views/` | `Playground.tsx`, `design/`, `playground/`, `playground.css` | Only eligible code moves. Some currently non-frozen modules remain pinned, pending stable shims or the canvas migration. `renderer/views/*` is also in scope with the same exception. |
| Shared | `app-values.ts`, `adapters/`, `localized-dialog.ts`, `sqlite-client.ts`, `workspace-files.ts` | `InlinePageTabs.tsx`, `PageLayout.tsx`, `pages.css` | `adapters/` is host infrastructure, not a core dependency. Keep `workspace-files.ts` grant policy shared. `localized-dialog.ts` stays a host adapter with pure catalog data extracted. R1a owns shared UI moves. |
| Composition | `app-data-ipc.ts`, `app-version-ipc.ts`, `audio.ts`, `background-login.ts`, `background-residency.ts`, `commands/`, `desktop-database.ts`, `index.ts`, `local-services.ts`, `main.test.ts`, `profile-lease.ts`, `renderer-target.ts`, `window.ts` | — | App-data combines sidebar, chart, workspace and view wiring. `commands/` stays the kernel. Per-domain contributors are split by R1c. Audio is shared host wiring across chat, meeting, messaging and settings. Boot/preload contract coverage stays host-owned. |

The 13 frozen paths (under `apps/desktop/src/renderer/`) remain at the same path and byte content through Wave 2.

- `pages/design/` — `BoardCanvas.tsx`, `scene.ts`, `reconcile.ts`, `grow.ts`, `board-sync.ts`, `canvas-guards.ts`, `screen-store.ts`, `engine.tsx`, `capture.ts`.
- `views/` — `ViewCanvas.tsx`, `CanvasEditor.tsx`, `canvas-draft.ts`, `rebase-canvas.ts`.

## Five ways this breaks and who owns the check

| Risk | Guard and evidence |
| --- | --- |
| 1. A control works by hand but AI cannot locate or execute it, or gets the wrong approval | R1c inventories stable ID, visibility, variant, caller, risk/revision, undo, context and matching list/read. Each R2 job carries the relevant rows forward and supplies the owner a UI + equivalent in-app chat case. Cover main chat, side panel and any phone/schedule variant where relevant. R0a and Secrets preserve true human-only paths rather than bypassing controls. |
| 2. Renames silently drop translation or styles | R0b covers feature TSX, dictionary drift and package CSS. R1a extracts only pure catalogs and preserves dictionary ordering/placeholders. Each R2 owner carries styles, translated keys, lazy load order, accessible labels and known en/es variants. Coordinator updates the explicit dictionary assembly once, and owner checks both locales after Cloud. |
| 3. IPC silently changes channel, validation, approval or error/stream behavior | R0a keeps URL handling safe and R1b inventories real IPC names and both transports with sender/parse/redaction invariants. R1c preserves command boundary semantics. Chat, Documents and Messaging preserve registration cardinality, payload defaults, return/stream/notification shapes and cancellation. Cloud checks contract correspondence. |
| 4. Preload works in dev but cannot load or subscribe in sandbox | R1a/R1b keep literal channels and the global stable and keep imports external to preload. R0b/R1b protect one-file CJS, Electron-only require and symmetric bridge events. Each R2 lane reports any bridge need to the coordinator. The owner verifies an actual staged window's bridge, an invoke and a push event. |
| 5. A feature builds in the monorepo but fails at boot or in the staged artifact | R1b preserves migrations, boot order and shutdown for Electron and Node web host. Notes–Office verifies emitted Word worker paths. Documents/Library verify PDF fonts/assets, native resources and capture backend. Extensions verifies plugin/companion packaging. Secrets/Admin retain key/backup format. Cloud build is only the first check. Prerelease owner smoke uses a staged package with disposable data to exercise these shipped paths and restore an existing-format fixture. |

## Ready-to-paste job briefs

Each copy below matches the separately committed brief. All paths in a brief refer to this repo. Shared integration edits are coordinated through the ownership rule above. Each implementation job records its work and verification in `development/refactor-<job>-2026-12-06.md`.

<details>
<summary>R0a — Security and port footguns · <a href="codex-jobs/refactor-security.md">standalone brief</a></summary>

```markdown
# R0a — Security and port footguns

- Depends on owner approval of the reviewed plan. Land before R0b takes its baseline.
- Own `apps/desktop/src/main/skills/access.ts` and its registration in `main/local-services.ts`.
- Require the selected skill's declared executable to be present and allowed before approval and again at use.
- Inject the actual profile root. Apply one path policy to reads, directory listings and writes.
- Deny userData, vault keys and DB/sidecars. Account for canonical parent paths, new targets, symlinks and platform path behavior.
- Reuse `contracts/external-link.ts` for the shared opener and align `main/{desktop-mcp-wiring,index,window,local-services}.ts` and applicable web shell/Views paths.
- Keep native notification settings as a separate fixed OS action. Do not accept non-web URLs from callers.
- Own `apps/desktop/scripts/{dev-port,launch-dev}.ts`, `src/web-host/index.ts` and `apps/desktop/README.md` for the explicit browser port contract.
- Require valid browser port configuration before probing or binding. Do not probe or bind 5176 during work.
- Confirm no dynamic import/registration before deleting `main/plugins/toggle-tool.ts` and `renderer/pages/sheets/SheetEditor.tsx`.
- Remove only the corresponding renderer-effects baseline entry. Keep skill IDs, approvals and allowed ordinary file/link behavior.
- Done when both entry paths follow the same port policy and security denials are typed/plain and do not expose private paths.
- Mac verification is source review and only `node --check` where applicable. No tests, browsers or gates here.
- Handoff for approved Cloud/owner verification lists denied/protected cases and allowed cases on disposable data. Write the job report. Do not push.
```

</details>

<details>
<summary>R0b — Guard coverage and ratchets · <a href="codex-jobs/refactor-guards.md">standalone brief</a></summary>

```markdown
# R0b — Guard coverage and ratchets

- Depends on R0a landing. Capture debt from the agreed post-R0a baseline commit in Codex Cloud.
- Own `apps/desktop/eslint*.mjs`, `apps/desktop/scripts/i18n-check.mjs`, `development/{scripts,parity,quality}/` guard files, npm manifests and lockfile.
- Preserve existing in-scope 50-line and cyclomatic-10 errors. Add cognitive-10, depth-3 and empty-catch rules without a blanket exemption.
- Use the source/disposition table in the plan review. Keep 500-line file size informational.
- Defer blanket `max-params`. If enforcing the object-argument convention, start with new hand-authored public functions.
- Include renderer feature TSX in renderer-effects and i18n. Add package CSS in a real root/workspace lint invocation, including processor-generated virtual files.
- Keep i18n catalogs, legacy paths and frozen modules visible. Baseline findings, not excluded directories.
- Adapt OM's AST ownership/edge table, depcruise, and separate runtime/type-cycle reports. Keep tsconfig aliases, CSS and approved plugin loader edges visible.
- Cover independent ownership of features and composition, public entry points, bind completeness, and no core-to-driver or production-to-testing imports.
- Compare current findings and committed allowances to a trusted base ref, not just HEAD. Document first adoption, shallow-history failure and rename-only rekeying.
- Wire blocking checks into root `gates` with normal failure propagation. Keep size/file output and deferred checks distinguishable.
- Done when Cloud confirms the actual existing debt baseline and negative fixtures catch a new edge, missing bind and moved/worsened finding.
- Mac verification is source review and only `node --check` on applicable files. Baseline generation and guard execution belong in approved Cloud.
- Record exact scanner scopes, ref, counts and pending Cloud verification in the job report. Do not push.
```

</details>

<details>
<summary>R1a — Shared contracts and cycle cleanup · <a href="codex-jobs/refactor-contracts.md">standalone brief</a></summary>

```markdown
# R1a — Shared contracts and cycle cleanup

- Depends on the R0b baseline and scanner ownership being available.
- Own route DTOs under `contracts/nav/` and pure shared dictionaries under `contracts/i18n/`.
- Split data from renderer navigation wiring. Include the transitive panel/route modules behind `renderer/nav/{panels,workspace-panels,nav-model,sidebar-layout}.ts`.
- Repoint `main/{local-services,localized-dialog}.ts`, `main/commands/{navigation,sidebar}.ts` and parity route imports.
- Move the File viewer and page-context pieces needed across `features/{files,first-call}` and `contracts/{bridge,workspace-context,agent-page-route}.ts` to pure contracts.
- Put page publication helpers and genuinely reusable UI under `renderer/shared/` without dragging in page-specific commands.
- Own shared extraction from `pages/notes/shared.ts` and `{components/ShellChrome,components/IconButton,components/WorkspaceDialog,pages/PageLayout}.tsx`.
- Split shared query/error/hash helpers to eliminate Tasks↔Task Runner and Tasks↔Notifications cycles. Keep an acyclic same-domain implementation when appropriate.
- Keep frozen canvas import paths working with narrow legacy entry shims. Do not edit or move any frozen file.
- Use existing contract channel constants and keep literal wire values, request types, nav ordering, aliases, and ES keys identical.
- Done when no main import reaches renderer code, affected type/runtime SCCs are reduced, and parity/i18n still cover the same surfaces.
- Mac verification is import and diff review plus only `node --check` where applicable. List follow-up Cloud gate and owner UI/chat scenarios in the job report. Do not push.
```

</details>

<details>
<summary>R1b — Composition, transport and provider seams · <a href="codex-jobs/refactor-composition.md">standalone brief</a></summary>

```markdown
# R1b — Composition, transport and provider seams

- Depends on R1a. This job owns the shared main composition registry and the renderer integration seams Wave 2 will consume.
- Split `main/local-services.ts` into `main/composition/index.ts`, explicit bind slots and named pairwise bridges.
- Repoint `main/index.ts` and `web-host/index.ts` through that public input/result. Preserve readiness, subscriptions, migrations, cleanup, rollback and profile lease behavior.
- Separate renderer-shell composition (App/Settings, routes and dictionaries) from domain components via slots or stable entry shims. No shell redesign.
- Own `main/chat-ipc.ts`, `main/pdf/ipc.ts`, the sender/redaction wrapper and browser RPC adapters when needed for compatibility.
- Funnel requests through checked, redacting adapters. Parse once per actual boundary, delegating command-forwarding payload validation to the existing registry.
- Inventory concrete channel names including loop registrations and shared handlers. Preserve error/response/stream envelopes and guarded specialized senders.
- Leave sandboxed `preload/*.cts` unchanged. Add static channel/global coverage to an allowed Cloud gate and track other IPC sites for later conversion.
- Own `features/calendar/{main,renderer,contracts}`, applicable dashboard/nav strings, `main/plugins/credential-tool.ts`, provider composition and `plugins/agent/google-calendar`.
- Use the existing Google Calendar plugin and narrow provider port. Preserve OAuth identifiers, grants, proposal flow, source identifiers and translations.
- Stage port/bridge contracts for Tasks–Chat, Library–Documents, Office–Documents, Views–Documents, Vault–Extensions and Trash/Settings dependencies.
- Done when each Wave 2 job knows its owned bind and integration handoff, and neither host depends on feature-private wiring.
- Mac verification is channel/boot/teardown diff review and only `node --check` where applicable. Cloud and owner verify both hosts and calendar with disposable fixtures. Report. Do not push.
```

</details>

<details>
<summary>R1c — Normalize first-party command registration · <a href="codex-jobs/refactor-commands.md">standalone brief</a></summary>

```markdown
# R1c — Normalize first-party command registration

- Depends on R1b. Convert domain by domain before broad file moves.
- Own `packages/commands`, `main/commands/{actions,aliases,legacy,service}.ts`, `features/command-gate/main`, composition and first-party contributors.
- Keep the Jini ToolRegistry as a projection/adapter, not a second source of first-party definitions.
- Normalize first-party definitions to `command()`. Preserve `registerAction` JSON normalization and conditional UI-only checks, and `registerNativeAction` binary/opaque output.
- Preserve IDs/aliases, tool visibility, caller, output shapes, defaults, timeouts, validation, failure paths, guidance and startup visibility.
- Preserve approval and risk resolution (including dynamic grants and messaging/phone/scheduled paths), revision receipts and real undo inverses.
- Use domain Zod schemas where owned. Keep the legacy validator/bridge for any schema that cannot yet be migrated faithfully.
- Remove direct AJV and ajv-formats only after the last verified consumer. Using JSON Schema at a transport boundary is not itself a reason to delete validation.
- Own `development/scripts/{check-route-tool-parity.ts,parity-inventory.ts,check-turn-one-tools.mts}` and parity JSON edits.
- Validate analyzer recognition for the approved declaration/wrapper forms. Keep every existing channel/route/input variant and recognized exemption accounted for.
- Done when first-party registration is single-source, all surviving adapters are explicit, and command parity/undo visibility is unchanged.
- Mac verification is before/after code and manifest review plus only `node --check` when applicable. Cloud gates plus owner parity/approval scenarios remain pending.
- Record per-domain counts, validation exceptions and any request for Jini in the job report. Do not push.
```

</details>

<details>
<summary>R2 — Chat and phone-run lifecycle · <a href="codex-jobs/refactor-chat.md">standalone brief</a></summary>

```markdown
# R2 — Chat and phone-run lifecycle

- Depends on Waves 0–1 and approved Chat boundary slots. Pair integration with Messaging and Tasks in the stated order.
- Own `main/chat-*.ts`, `main/desktop-agent-*.ts`, `main/desktop-inventory-cache*.ts`, `main/desktop-chat-main.ts`, `main/phone-*.ts`, `assistant-bridge.ts` and `surface-upgrades.ts` under main.
- Also own `main/{memory,memory-wiring.ts,workspace-tools.ts}`, the Memory page and chat-only renderer/components, hooks, streaming and UI.
- Keep existing `features/{first-call,codex-startup,meeting}` independent. Preserve page, tab, selection, reference and dash/sidebar context publication.
- Provide phone history/review and scoped chat execution capabilities to Tasks and Messaging through composition, not direct slice imports.
- Bind memory/Notes/Files/Meetings and engine/plugin capabilities through ports. Do not redesign lifecycle or adopt durable-runs this wave.
- Preserve run IDs, events and terminal ordering, attach/detach/stop/reconnect, approval cards, startup tool visibility, redaction and conversation storage.
- Move only owned files and binder. Keep legacy entry paths pinned by frozen canvas for any shared chart, data-view or ShellChrome usage.
- Add injected view hooks and a useful run/context double without importing test code in production.
- Done when both chat surfaces and phone flow reach the same registry, transports, approval and history without sibling imports.
- Mac verification is source/contract/baseline review and only `node --check` where applicable. Owner verifies streaming, cancel and approval in main chat and side panel after Cloud gates.
- Record boundaries, pending host checks and any unmoved shared consumer in the job report. Do not push.
```

</details>

<details>
<summary>R2 — Tasks, action items and schedules · <a href="codex-jobs/refactor-tasks.md">standalone brief</a></summary>

```markdown
# R2 — Tasks, action items and schedules

- Depends on Waves 0–1. Use the R1 chat/library/notification/office/calendar contracts and schedule this cutover after their required seams are available.
- Own `main/{tasks,action-items,scheduler}`, `task-runner-*.ts`, `scheduler-wiring.ts`, and `renderer/pages/{tasks,task-runner,action-items,schedules}`.
- Consolidate task runner into existing `features/tasks-run`. Keep `features/schedules` as its own bind with its own dictionary. Do not import Tasks directly.
- Own task queue/board, draft, tracker, schedule/feed and review UI. The phone-run displays in Tasks consume Chat's typed query and review capabilities.
- Wire Task↔Chat, Task↔Library, Task↔Notes, Task↔Schedules and Task↔Notifications via composition. Do not recreate the renderer cycles.
- Keep page-check, calendar and meetings consumers working through public/query ports rather than task storage reach-ins.
- Preserve task type/plugin registration, file grants, action IDs/variants, review approval, schedule timezones/watches and SQLite names.
- Use injected hooks and memory doubles for task/read and schedule policy where needed. Do not replace scheduler or change tables this wave.
- Done when board/queue, action items, tracker import, resuming runs and schedule controls still resolve to the same tools and context.
- Mac verification is source/diff review plus only `node --check` where applicable. Cloud/owner scenarios cover both tool-driven and UI task and schedule operations.
- Report moved files, external bridge needs, baseline reductions and pending checks. Do not push.
```

</details>

<details>
<summary>R2 — Notes and Office session · <a href="codex-jobs/refactor-notes-office.md">standalone brief</a></summary>

```markdown
# R2 — Notes and Office session

- Depends on Waves 0–1. Cut over after agreeing the Notes/Office–Documents contract and keeping Library/Chat consumers stable.
- Own `main/{notes,notes-wiring.ts}`, the existing `features/office-session` and `renderer/pages/{notes,office}`, excluding R1a shared code.
- Keep `packages/notes` and the editor package as existing boundaries. Do not replace Tiptap or pull in Docs/Sheets implementation.
- Keep Notes and Office in one UI ownership group. The Office sheet surface consumes a Documents port/slot, not a sibling renderer import.
- Preserve note graph/backlinks, file associations, Office open/file routes, tabs, active editor/selection and doc import/export tool verbs.
- Coordinate duplicate .doc worker cleanup with `web-host/{word-process.ts,word-worker.cts}` through the integrator.
- If consolidating the worker, confirm both compiled .cjs paths and launch semantics. Otherwise keep both and hand off to the published reader migration.
- Move own catalog/styles and preserve native copy owned by R1a. Add injected view hooks and an honest in-memory note/editor port.
- Done when Notes and Office read/write/navigation and library/chat references work through bound ports with no storage or schema migration.
- Mac verification is path and contract review, only `node --check` where applicable. Cloud verifies both emissions, and the owner verifies Notes, .doc and Office via UI/chat.
- Write the job report with worker follow-up, pending checks and baseline changes. Do not push.
```

</details>

<details>
<summary>R2 — Library, files and media · <a href="codex-jobs/refactor-library-media.md">standalone brief</a></summary>

```markdown
# R2 — Library, files and media

- Depends on Waves 0–1. Preferred Wave 2 pilot for the shared entry, binder and debt-rename process.
- Own `main/{library,library-wiring.ts,ocr}`, `renderer/pages/library`, and this job's integrations with existing `features/files`.
- Keep `packages/library` and `features/files` separate bounded surfaces. Files owns file-browser/viewer state. Library owns asset/media operations.
- Split the Sheets/PDF adapter assembly out of `main/library-wiring.ts` first. Use injected OCR/media adapters and the existing sharp boundary for Design.
- Bind Files/Library to Tasks/Notes/Chat/Docs/Views through narrow read/reference or attachment ports. Do not import sibling implementations.
- Split library-to-notes query dependencies and preserve stable routes, aliases, file references, format limits and media navigation.
- Preserve permissions, blob/path grants, deletion/trash behavior, Vite asset URLs, and the rows/viewer behavior on big lists.
- Move owned tools/renderer/catalog and add memory doubles for relevant ports. Keep existing media packaging resources reachable.
- Done when library/file viewer actions and context resolve through the same command and grant paths, with no new unowned edges.
- Mac verification is source and asset-path review plus only `node --check` where applicable. Cloud/owner checks cover read, asset attach, annotate, OCR and trash/restore.
- Report installed package/asset assumptions and any public seam other jobs must retain. Do not push.
```

</details>

<details>
<summary>R2 — PDF, sheets and slides · <a href="codex-jobs/refactor-documents.md">standalone brief</a></summary>

```markdown
# R2 — PDF, sheets and slides

- Depends on Waves 0–1. Move behavior first. Treat capture/export replacement as a separately reviewable follow-up within this lane.
- Own `main/{pdf,sheets,sheets-wiring.ts,slides}` and `renderer/pages/{pdf,pdfs,sheets,slides}`. Keep frozen import paths such as the DeckEmbed entry working.
- Keep Office session navigation, shared Library assets and Views embedded editors on declared ports. Views owns `embedded-exports.ts`. Coordinate any shared exporter API before either lane touches it.
- Preserve signing as human-only with its existing AI assistance, protected workspace/revision behavior and native file dialogs.
- Preserve PDF.js/font/cMap/worker asset resolution, sheet adapter limitations, slide HTML/PPTX/PDF output and renderer live-document route.
- Define narrow export, merge and capture ports only if needed. Own agreed `packages/{pdf,sheets}/` subpaths. Coordinate manifest/lockfile edits with the integrator.
- Use statically imported Electron capture only in the Electron composition adapter. Keep Node web host and Vite graphs Electron-free at runtime.
- Do not remove browser-host capture until it has a verified replacement or owner-approved typed degradation. Keep root playwright-core for its separate dev/eval consumers.
- Preserve isolated capture, cancel/cleanup, output dimensions, print fidelity and byte limits. Jini page.screenshot wiring waits for the verified release.
- Done when both transport paths preserve document capabilities, exceptions, prompts and saved outputs, or documented owner-approved availability.
- Mac verification is source/output-path review and only `node --check` where applicable. Cloud gates and owner staged-app PDF/assets/slide smoke remain required.
- Report adapter ownership, remaining dependencies, and pending host checks. Do not push.
```

</details>

<details>
<summary>R2 — Messaging and notifications · <a href="codex-jobs/refactor-messaging-notify.md">standalone brief</a></summary>

```markdown
# R2 — Messaging and notifications

- Depends on Waves 0–1 and stable Chat, Vault and Tasks ports. Cut over after the Chat and Vault seams are confirmed.
- Own `main/messaging*`, `main/notifications*`, `main/notification-*.ts`, `desktop-notification-adapter.ts` and `renderer/pages/{messaging,notifications}`.
- Keep telephone run creation/history in Chat and queue display in Tasks. Call them through composition-bound ports, with the existing idempotency and approval path.
- Treat audio, credentials, plugins, outbox sinks and native/browser delivery as injected capabilities. Do not migrate the outbox or move vendor implementations from plugins.
- Preserve `packages/{messaging,notifications}` storage, dedup keys, delivery receipts, notification link routing and publish subscriptions.
- Inject Notification/Messaging Settings through the composition-owned Settings slots, not by editing the Admin or Extensions UI.
- Keep confirmation semantics, user-visible unread/retention behavior, localized text and native settings separate from generic web links.
- Move owned tools and catalogs and add in-memory delivery/read doubles. Do not add network work at import time.
- Done when owner and in-app AI use the same command/context paths, and local/scheduled/remote delivery variants retain their original behavior.
- Mac verification is source/wiring review and only `node --check` where applicable. Cloud/owner scenarios use disposable channels and cover approval, alerts and navigation.
- Report any provider-specific scenario that needs owner accounts. Do not push.
```

</details>

<details>
<summary>R2 — Secrets, API keys and website logins · <a href="codex-jobs/refactor-secrets-vault.md">standalone brief</a></summary>

```markdown
# R2 — Secrets, API keys and website logins

- Depends on Waves 0–1. Coordinate with Extensions, Messaging and Admin before cutover. Do not combine credential relocation with a storage migration.
- Own `main/{secrets*,desktop-vault*,secret-*.ts,api-key*.ts,fast-api-keys.ts,login-approvals.ts,login-commands.ts,login-csv.ts,website-logins.ts}`.
- Own `renderer/pages/{Secrets.tsx,secrets-i18n.ts,secrets.css,passwords}` and credential-specific UI/bridge bindings.
- Expose only typed credential/reference/status APIs to extensions, messaging, chat and backup. Keep fast-api execution and OAuth policy with their own slices.
- Retain the three existing key identities, environments, encrypted schemas, scope names, file paths and backup/restore compatibility for the move.
- Preserve current login grants, redaction, approvals, secret-once behavior and parity exemptions. Never use keychain or safeStorage.
- Plan vault/keyring consolidation as a serial follow-up with Admin backups, rollback and explicit migration review. Do not read real profile material.
- Add caller/credential status doubles using fixture data only. Do not leak secret values into logs, props, reports or tools.
- Done when credential IDs and status UX survive the move on both hosts, and backups can still restore the same format and key scopes.
- Mac verification is source and format review plus only `node --check` where applicable. Cloud/owner check using empty and legacy-shaped disposable profiles.
- Report external handoffs, untouched keys and migration prerequisites. Do not push.
```

</details>

<details>
<summary>R2 — Extensions, plugins, skills and external MCP · <a href="codex-jobs/refactor-extensions.md">standalone brief</a></summary>

```markdown
# R2 — Extensions, plugins, skills and external MCP

- Depends on Waves 0–1 and the Vault capability boundary. Coordinate with Views, Chat and Admin before switching the shared composition bindings.
- Own `main/{plugins,skills,browser-tab,computer-use,ainsep,action-modes}`, `external-mcp*.ts`, `desktop-mcp-wiring.ts`, `mcp-ui-sandbox.ts`, `fast-api-executor.ts` and `web-tools.ts`.
- Own mapped plugin/package/skill/integration/action-mode renderer files. Preserve right-rail and Settings adapters through composition.
- Keep vendor implementation/manifests in `plugins/agent/<id>` and existing plugin catalog/resources. Avoid hard-coding new vendor IDs in core.
- Keep MCP/OAuth grants, caller and redaction, skill access policy, process isolation, WSS/stdio framing and approval semantics unchanged.
- Do not migrate `packages/mcp-oauth` now. Keep native host, browser companion, shared transports and runtime-loaded paths compatible.
- Use ports for Chat availability, secret references and Views contributions, including optional missing capability behavior.
- Move owned command contributors and injectable views. Document any allowed loader edge and why it cannot be static.
- Done when extension/chat surfaces see the same enabled tool IDs, compatibility/setup state, consent and context on both hosts.
- Mac verification is read-only resource/manifest/source review plus only `node --check` where applicable. Cloud and owner validate staged plugin/companion discovery and allowed workflows.
- Write the job report and list owner-only checks without trying real accounts. Do not push.
```

</details>

<details>
<summary>R2 — Administration, workspace and records · <a href="codex-jobs/refactor-admin.md">standalone brief</a></summary>

```markdown
# R2 — Administration, workspace and records

- Depends on Waves 0–1. Own the Admin feature. The coordinator owns the final Settings and shell slot wiring.
- Own `main/{trash,records,backups}`, `{command-activity,run-activity,tool-activity,tool-row-summary,dashboard,dashboard-day,saved-charts,workspace-setup}.ts` under main and mapped renderer pages.
- Integrate the existing activity-undo port. Keep app-data IPC and shared settings data in composition/shared as mapped, not in a feature reaching across all peers.
- Inject Notification/Messaging/Action Modes/Voice/Calendar views/data into Settings/Dashboard. Do not move their implementations into Admin.
- Keep trash/provider bindings for Chat, Library, Files and Views in composition. Preserve restore/purge rules and day/calendar/notification routes.
- Keep backup/restore formats, encryption and legacy key filenames stable. Vault migrations are a separate serialized follow-up.
- Add injected admin hooks and honest record/backup doubles. Do not migrate SQL helpers or storage while moving packages.
- Preserve activity actor/undo metadata, retention, setup workflow, saved chart IDs and AI context/read entries.
- Done when Settings, Dashboard, Activity, Workspace setup and Trash controls have unchanged commands and visible state.
- Mac verification is contract/backup/slot diff review plus only `node --check` where applicable. Cloud/owner verify disposable backup/restore, undo and Trash flows.
- Record shared wiring requests and follow-up storage risks in the job report. Do not push.
```

</details>

<details>
<summary>R2 — Views and Design, outside the freeze · <a href="codex-jobs/refactor-views-design.md">standalone brief</a></summary>

```markdown
# R2 — Views and Design, outside the freeze

- Depends on Waves 0–1 and the Documents, Library, Tasks, Admin and Extensions bridge contracts.
- Own `main/{views,design}`, `renderer/pages/{design,playground}`, `Playground.tsx`, `playground.css`, plus the eligible files of `renderer/views`.
- Protect the exact 13 frozen files listed in the review. Keep their imports, their reachable non-frozen legacy entries and CSS behaving identically.
- If a moved dependency would break frozen imports, leave an acyclic compatibility entry or defer that dependency's move. Record each pinned edge.
- Keep `ScreenFrame.tsx` and canvas engine/import changes until the verified Jini host migration. Do not move or swap frozen canvas code.
- Own `main/views/embedded-exports.ts`. Consume an agreed Documents export port later rather than landing duplicate vendor adapters.
- Wire record/task queries, plugin contributions, grants, slides/widgets and Library image processing through named composition bridges.
- Preserve URLs, layouts, page grants, effect approvals, generated preview isolation, selection publication, and embedded editor behavior.
- Move eligible Tools/UI/catalog and inject hooks where allowed. Add memory doubles for eligible page and design ports.
- Done when Views/Design/Playground capabilities retain the same visible contract and every frozen path remains byte-identical.
- Mac verification is frozen-path/import/diff inspection and only `node --check` where applicable. Cloud/owner verify opening existing canvases and UI/chat page effects with disposable data.
- Report deferred compatibility edges and any Jini migration need. Do not push.
```

</details>

## Review run and results

- Read `AGENTS.md`, the job brief, master plan, audit and freeze/port input. Read the required private template sections and external guard sources in place. No template or guard source was copied into DIFM.
- The codebase graph tools were not exposed. Used Git-tracked path inventories and static source/import inspection. Mapped 142 immediate main entries and 58 immediate page entries to exactly one owner. Authored all 15 requested Wave 0–2 briefs.
- `npm ci` was required because `node_modules` was absent. The first attempt could not write to the default npm cache. Retried with an isolated temporary cache and browser downloads disabled. It completed with 1,345 packages added. npm reported existing dependency advisories (39) and install-script policy notices. No dependency changes or remediation attempted.
- This review changes Markdown only, so there was no JavaScript file to pass to `node --check`. No gates, lint, typecheck, builds, test suites, evals, journeys, browser runs or browser downloads. No code or frozen paths changed. No push.
