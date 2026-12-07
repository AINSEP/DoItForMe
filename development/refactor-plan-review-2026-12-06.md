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

1. **Use npm workspace feature packages (owner decision, 15:45 PT).** This supersedes the review’s original in-app recommendation. Extract each Wave 2 lane to `features/<f>` as `@difm/<f>`. R1a establishes pure `@difm/contracts` and the Library–Media pilot proves the five-entry package boundary, live-source and emitted builds. See the [package setup](refactor-package-setup-2026-12-06.md).
2. **Do R1c before Wave 2, with domain-sized commits.** That gives later jobs a single first-party declaration shape and a working parity detector. Keep transport adapters and validation for unconverted external schemas. Don't combine moving a feature with changing its contract, metadata or registration.
3. **Don't add a blanket `max-params: 2` error.** Arity does not enforce object shape, and it flags callback/implementation signatures unrelated to the goal. For new hand-authored public service/binder APIs, prefer the agreed required input/optional options objects. If needed enforce that scoped shape with an AST rule later and ratchet existing findings. Keep cognitive-10, depth-3 and no-empty-catch ratchets now.

| Dispatch | Cutover / gate |
| --- | --- |
| **R0a → R0b** | Correct the contradictory “serial”/“parallel” direction. R0a deletes a UI file and its renderer-effects debt entry, changes shared launch wiring, and should land before R0b captures the first approved baseline. Prepare guard tooling in isolation if useful, but take the authoritative snapshot only after R0a. |
| **R1a → R1b → R1c** | R1a creates pure `packages/contracts` (`@difm/contracts`) and extracts shared renderer seams. R1b publishes the per-slice binder, bridge and contribution seams over one procedure surface for both hosts. R1c normalizes declarations and updates parity detection for future feature paths. Cloud verifies parity, i18n, dependency rules, lint, types and build on the authorized integration ref. |
| **R2 Library–Media pilot (serial)** | Absorb `packages/library` and prove the npm template from a clean install. Land root TypeScript references, source-condition resolution for Vite/tsx/IDE, emitted Node/Electron resolution, conformance/scaffolding and staged Electron dependency/worker/native-asset evidence before dispatching later package cutovers. Keep Files independent. |
| **R2 parallel implementations, serial registrations** | After pilot acceptance, run disjoint lanes in parallel. Chat and Vault seams precede Messaging–Notify, and Tasks integrates after Chat, Library, Notes and Notifications seams. Notes–Office and Documents agree on Office/Sheets and export slots before either switches. Views–Design integrates after Documents, Library images and Extensions contributions. Extensions needs Vault. Admin integrates after Messaging settings, activity and Trash/backup seams. The coordinator serializes app workspace dependencies, lockfile, project references, composition/renderer registration and baseline transfers. |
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
| `/Users/la/Programming/Jini/scripts/check-hook-injection.mjs`, `/Users/la/Programming/Jini/scripts/check-hook-injection-lib.mjs` | **Adapt** CLI scope and trusted-base comparison and reuse the AST scanner. Existing CLI defaults to packages/examples and compares counts against the working baseline only. | Scan `src/renderer`, remaining `src/features/*/renderer`, new `features/*/src/react` and relevant horizontal package React source. Preserve component/hook occurrence identity on moves, disambiguating common names across features. Enforce new view-hook injection, with normal React built-ins exempt and wired hooks allowed at the composition boundary. |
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
| Tasks | `action-items/`, `scheduler/`, `scheduler-wiring.ts`, `task-runner-context.ts`, `task-runner-external.ts`, `task-runner-host.ts`, `task-runner-storage.ts`, `task-runner-tools.ts`, `task-runner-workspace.ts`, `tasks/` | `action-items/`, `schedules/`, `task-runner/`, `tasks/` | Consolidate Tasks Run within the Tasks package and retain the independent Schedules binder/catalog. `task-runner-external.ts` uses a narrow external-tool capability. Task and phone review views read Chat through a port. |
| Notes–Office | `notes/`, `notes-wiring.ts` | `notes/`, `office/` | After the R1a shared split. Office sheet opening/rendering is wired by composition to Documents. |
| Library–Media | `library/`, `library-wiring.ts`, `ocr/` | `library/` | Absorb `packages/library`. Existing Files remains a distinct viewer/file-browser surface with Library-facing ports. `library-wiring.ts` currently includes sheets, so split the binding before moving it. |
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
| 5. A feature builds in the monorepo but fails at boot or in the staged artifact | R1b preserves migrations, boot order and shutdown for Electron and Node web host. Notes–Office verifies emitted Word worker paths. Documents/Library verify PDF fonts/assets, native resources and capture backend. Extensions verifies plugin/companion packaging. Secrets/Admin retain key/backup format. Cloud build is only the first check. Before the other Wave 2 cutovers, prove that the isolated Library–Media artifact resolves compiled packages and assets without the repo. Prerelease owner smoke uses a staged package with disposable data to exercise these shipped paths and restore an existing-format fixture. |

## Ready-to-paste job briefs

Each copy below matches its standalone brief. R1a–R2 incorporate the owner’s workspace-package decision. All paths in a brief refer to this repo. Shared integration edits are coordinated through the ownership rule above. Each implementation job records its work and verification in `development/refactor-<job>-2026-12-06.md`.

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

- Depends on R0b. Create the private npm workspace `packages/contracts` (`@difm/contracts`), using the pure root export and `@difm/source`/declaration/JS layout in the [package setup](../refactor-package-setup-2026-12-06.md). Coordinate its manifest/lockfile and build entry with the integrator.
- Contracts have no Node, React, app or feature imports. Own the pure nav DTOs, native i18n data, channel/schema types and narrow procedure/contribution types needed by R1b and Wave 2.
- Extract pure data down the transitive chain behind `renderer/nav/{panels,workspace-panels,nav-model,sidebar-layout}.ts`. Repoint local services, native dialogs, navigation/sidebar commands and parity. Preserve hash routes, order, aliases and dictionary precedence.
- Move File viewer/page context from app Files, First Call, `bridge`, `workspace-context` and `agent-page-route` to pure contracts. Separate type-only edges from runtime cycles.
- Move shared Notes helpers and ShellChrome, IconButton, PageLayout and WorkspaceDialog into `renderer/shared/` as appropriate. Keep JSX, publication effects and page-specific commands out of contracts.
- Split shared query/error/hash helpers to break Tasks↔Task Runner and Tasks↔Notifications directory cycles. Keep same-domain consolidation acyclic.
- Keep frozen canvas files byte-identical and their legacy entry paths working. Keep literal wire values, request types, labels and translated keys stable, including the sandboxed preload literals.
- Done when main no longer reaches renderer code, affected boundary/SCC debt shrinks and parity/i18n surfaces are unchanged. No feature package extraction in R1a.
- Mac: only `node --check` on applicable touched files. Report pending Cloud gates and owner UI/chat scenarios in `development/`. Do not push.
```

</details>

<details>
<summary>R1b — Composition, transport and provider seams · <a href="codex-jobs/refactor-composition.md">standalone brief</a></summary>

```markdown
# R1b — Composition, transport and provider seams

- Depends on R1a and `@difm/contracts`. Own the app's shared composition API. No vertical package extraction yet.
- Split `main/local-services.ts` into `main/composition/index.ts`, a one-line-per-slice `manifest.ts`, `slices/<f>.ts` binders and named pairwise `bridges/`. Define the shared descriptor and stage renderer shell/Settings/Dashboard slots.
- Both host entry points use the same start/stop API. Preserve readiness, subscriptions, migrations, cleanup, rollback and profile lease behavior.
- Move Chat and PDF first to transport-agnostic, typed Zod procedures bound to ports. The app mounts the same procedures through checked `handleIpc` and HTTP adapters, preserving both real and synthetic senders, redaction and registry-owned validation.
- Inventory concrete channels including loops and shared handlers, response/error/stream envelopes, event cleanup and specialized sender exceptions. Leave sandboxed preload CJS, globals and literal channels unchanged. Add static contract coverage to an allowed Cloud gate.
- Use the existing `plugins/agent/google-calendar` through a neutral provider port and app binder. Own Calendar wiring, credential seams and affected nav/Dashboard copy. Preserve provider IDs, OAuth grants, proposal/write approval and translations.
- Stage Tasks–Chat, Library–Documents, Office–Documents, Views–Documents, Vault–Extensions and Admin Trash/Settings bridges. Define neutral contribution interfaces in contracts and inject Settings, health, extension and command contributions through composition.
- Done when both hosts consume public inputs and Wave 2 has owned binder paths, transport mappings, contribution slots and integration handoffs. Maintain the freeze, parity and UI behavior.
- Mac: only `node --check` on applicable touched files. Report the remaining IPC worklist and Cloud/owner scenarios in `development/`. Do not push.
```

</details>

<details>
<summary>R1c — Normalize first-party command registration · <a href="codex-jobs/refactor-commands.md">standalone brief</a></summary>

```markdown
# R1c — Normalize first-party command registration

- Depends on R1b. Convert domain by domain before extraction. Keep `packages/commands` as the horizontal kernel and the Jini ToolRegistry as its projection, never a second first-party registry.
- Own `main/commands/{actions,aliases,legacy,service}.ts`, `features/command-gate/main`, first-party contributors and their app bindings. Do not create feature workspaces in this pass.
- Normalize first-party definitions to `command()`. Stage per-domain contributors for each future `@difm/<f>/tools` export and `main/composition/slices/<f>.ts`. Hand off command contributions to Extensions through composition.
- Handlers depend on typed domain ports, not transports or concrete adapters. Preserve JSON normalization, conditional UI-only behavior and native binary/opaque output.
- Preserve IDs/aliases, visibility, caller, defaults, output envelopes, timeouts, startup guidance, failures and existing read/list and active-context coverage.
- Preserve risk, approval revisions and true undo inverses, including dynamic grants and phone, messaging and scheduled callers. Keep external plugin/MCP validation separate.
- Use domain Zod schemas. Keep legacy validation for unconverted inputs. Remove direct AJV and ajv-formats only after verifying the last consumer is gone or equivalent.
- Own parity JSON and `development/scripts/{check-route-tool-parity.ts,parity-inventory.ts,check-turn-one-tools.mts}`. Teach detectors the final declaration forms and new package roots without losing route/channel variants or human-only exemptions.
- Done when first-party registration is single-source, surviving bridges are explicit and command/undo/AI parity is unchanged. Keep frozen paths unchanged.
- Mac: only `node --check` on applicable touched files. Report counts, exceptions and pending Cloud/owner scenarios in `development/`. Do not push.
```

</details>

<details>
<summary>R2 — Chat and phone-run lifecycle · <a href="codex-jobs/refactor-chat.md">standalone brief</a></summary>

```markdown
# R2 — Chat and phone-run lifecycle

- Depends on R1c and the Library–Media package pilot. Confirm Chat seams before Messaging or Tasks integrates.
- Create `features/chat` (`@difm/chat`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own `main/{chat-*.ts,desktop-agent-*.ts,desktop-inventory-cache*.ts,desktop-chat-main.ts,phone-*.ts,assistant-bridge.ts,surface-upgrades.ts,memory,memory-wiring.ts,workspace-tools.ts}`, the Memory page and chat-only renderer streams, hooks and views.
- Keep the memory kernel and existing First Call, Codex Startup and Meeting surfaces independent. Preserve published page, tab, selection, reference and sidebar context.
- Bind typed Zod procedures in app `main/composition/slices/chat.ts` for IPC and HTTP/streaming. Use only app `bridges/` for phone execution/history/review with Messaging and Tasks, and for Memory, Notes, Files, Meetings and Extensions providers.
- Preserve run IDs, event and terminal ordering, attach/detach/stop/reconnect, approval cards, turn-one tool visibility, redaction and conversation storage. Do not adopt durable-runs here.
- Keep chart/data/ShellChrome paths pinned by frozen canvas. Preserve catalogs and route variants. Pass applicable health/activity contributions to Admin through composition.
- Move commands and AI context to `./tools`. Inject hooks as props, never a hooks Provider. Export run/context doubles and shared `run<Port>ContractTests(factory)` suites in `./testing` for memory and SQLite where persisted.
- Done when both chat surfaces and phone flows see the same registry, grants, transport behavior and history. Record retained edges and non-growing baseline transfers.
- Mac: only `node --check` on applicable touched files. Report Cloud and owner streaming, cancel and approval scenarios in `development/`. Do not push.
```

</details>

<details>
<summary>R2 — Tasks, action items and schedules · <a href="codex-jobs/refactor-tasks.md">standalone brief</a></summary>

```markdown
# R2 — Tasks, action items and schedules

- Depends on R1c and the Library–Media package pilot. Integrate after Chat, Library, Notes and Notifications ports are ready. Agree Calendar and Meetings seams before cutover.
- Create `features/tasks` (`@difm/tasks`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports. Move `packages/tasks` into it atomically with workspace/import updates so npm never sees duplicate names.
- Own `main/{tasks,action-items,scheduler,task-runner-*.ts,scheduler-wiring.ts}` and `renderer/pages/{tasks,task-runner,action-items,schedules}`. Consolidate the existing Tasks Run code and task-specific scheduler policy, retaining Schedules' independent binder/catalog and the reusable cron/store engine in `packages/scheduler`.
- Bind typed Zod procedures in app `main/composition/slices/tasks.ts` for IPC and HTTP. Use app `bridges/` for phone review/query, Library/Notes references, schedules and notification routing, page checks, calendar, meetings and plugin capabilities.
- Preserve registrations, grants, action variants, review approvals, run resume, schedule time zones/watches and SQLite names. Do not recreate renderer cycles or change schema and scheduler engine.
- Move the board, queue, tracker, draft, feed and review UI plus owned command/context coverage. Inject hooks as props, never a hooks Provider, and supply optional activity/settings contributions through composition.
- Export memory task/read or schedule doubles and `run<Port>ContractTests(factory)` in `./testing` for memory and SQLite where persisted. Keep frozen paths unchanged.
- Done when task and schedule UI/AI controls work through the same tools/context. Record bridge handoffs and baseline reductions.
- Mac: only `node --check` on applicable touched files. Report pending Cloud/owner workflow cases in `development/`. Do not push.
```

</details>

<details>
<summary>R2 — Notes and Office session · <a href="codex-jobs/refactor-notes-office.md">standalone brief</a></summary>

```markdown
# R2 — Notes and Office session

- Depends on R1c and the Library–Media package pilot. Agree the Office–Documents port/slot before either cutover.
- Create `features/notes-office` (`@difm/notes-office`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own `main/{notes,notes-wiring.ts}`, existing Office Session and `renderer/pages/{notes,office}` excluding R1a shared code. Absorb `packages/notes` domain and storage into the feature and repoint its callers. Keep reusable editor/Tiptap engine and styles in `packages/editor`, moving only Notes/Office-specific integration.
- Bind typed Zod procedures in app `main/composition/slices/notes-office.ts` for IPC and HTTP. Use app `bridges/` for Office sheet opening/rendering and Library/Chat references. Use composition slots and contributions instead of sibling renderer imports.
- Preserve graphs/backlinks, file associations, tabs, editor/selection context, Office open/file routes and import/export commands. Carry own CSS/catalog and keep native copy ordering from R1a.
- Coordinate the duplicate Word worker follow-up with the integrator. Keep both compiled `.cjs` paths and launch semantics in the move unless dedup is separately reviewed for both hosts. No schema change or frozen-path edits.
- Move commands/context into `./tools` and inject hooks as props, never a hooks Provider. Export note/editor doubles and `run<Port>ContractTests(factory)` in `./testing` for memory and SQLite where persisted.
- Done when Notes/Office navigation and edits plus Library/Chat references work unchanged. Record worker follow-up and non-growing baseline transfers.
- Mac: only `node --check` on applicable touched files. Report Cloud emission and owner UI/chat and Word scenarios in `development/`. Do not push.
```

</details>

<details>
<summary>R2 pilot — Library, files and media · <a href="codex-jobs/refactor-library-media.md">standalone brief</a></summary>

```markdown
# R2 pilot — Library, files and media

- Depends on R1c. Land this pilot before dispatching the other Wave 2 package cutovers. Follow the [package setup](../refactor-package-setup-2026-12-06.md) and prove it from a clean install and isolated staged output.
- Create `features/library-media` (`@difm/library-media`, `kind: feature`). Its five exports are `.`, `./adapters`, `./tools`, `./react`, `./testing`, each with `@difm/source` first. No sibling or app imports.
- Own `main/{library,library-wiring.ts,ocr}` and the Library page. Absorb `packages/library`, repoint every caller including demo scripts, and retire the old workspace and exports. Existing Files remains a separate viewer/file-browser surface.
- Own the shared template with the integrator: root `tsconfig.base.json`, project references/asset build, npm workspaces/lockfile, Vite (including web middleware), tsx and electron-builder resolution, conformance gate and scaffolder.
- Bind typed Zod procedures in app `main/composition/slices/library-media.ts` and mount on IPC and HTTP. Split Sheets/PDF binding first. Wire Files, Notes, Tasks, Chat, Documents and Views through narrow `bridges/` and pass Admin trash/settings contributions through composition.
- Put storage, OCR and media I/O in adapters and host-only protocol code in the app. Keep sharp behind `ImageProcessor` and preserve typed capability absence, packaged Tesseract worker/data and native binaries.
- Preserve routes, grants, references, limits, blob/path handling, media navigation, delete/restore, row/viewer behavior and relative assets. Carry CSS/catalogs and frozen compatibility paths without editing the freeze.
- Move command/context coverage into `./tools` and use hooks as props, never a hooks Provider. Export memory doubles and `run<Port>ContractTests(factory)` from `./testing` for the memory and SQLite adapters.
- Done when both hosts and staged resolution preserve Library/Files UI and AI actions, pilot conformance is ready, and baseline moves do not increase debt. Coordinator owns shared registrations and lockfile.
- Mac: only `node --check` on applicable touched files. Report Cloud and owner staged-asset, OCR, attach and trash scenarios in `development/`. Do not push.
```

</details>

<details>
<summary>R2 — PDF, sheets and slides · <a href="codex-jobs/refactor-documents.md">standalone brief</a></summary>

```markdown
# R2 — PDF, sheets and slides

- Depends on R1c and the Library–Media package pilot. Agree Office/Sheets and Views export seams first. Separate behavior-preserving moves from capture/export replacements.
- Create `features/documents` (`@difm/documents`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own `main/{pdf,sheets,sheets-wiring.ts,slides}` and `renderer/pages/{pdf,pdfs,sheets,slides}`. Fold app-specific PDF/Sheets domain wiring into Documents and keep reusable `packages/{pdf,sheets}` engines and adapters. Preserve pinned entries like DeckEmbed without editing frozen files.
- Bind typed Zod procedures in app `main/composition/slices/documents.ts` for IPC and HTTP. Use app `bridges/` for Office sessions, Library assets and Views export/editor services. Views owns `embedded-exports.ts`. Supply optional contributions through composition.
- Preserve PDF.js fonts/cMaps/workers, native dialogs, sheet limitations, slide HTML/PPTX/PDF fidelity, renderer live-document routes and protected workspace/revision semantics. Keep signing human-only with existing AI support.
- Use narrow `FileExporter`, `PdfMerger` and capture ports with static adapters. Keep local html-to-docx and pdfmake until a verified replacement. Use the app’s offscreen Electron `webContents.capturePage` adapter for native capture, not a Node/web import of Electron. Preserve browser-host output until verified replacement or owner-approved typed absence, including readiness, cancellation, dimensions, print and byte limits.
- Coordinate playwright-core shipping with Extensions and keep any remaining dev/eval users resolvable. Await verified Jini release for screenshot port wiring. Do not edit Jini.
- Move commands/context and inject hooks as props, never a hooks Provider. Export document port doubles and `run<Port>ContractTests(factory)` in `./testing` for memory and SQLite where persisted.
- Done when both hosts preserve document capabilities/assets or documented owner-approved availability. Record adapter ownership and non-growing baseline transfers.
- Mac: only `node --check` on applicable touched files. Report Cloud and owner staged PDF/assets/slide and AI/UI scenarios in `development/`. Do not push.
```

</details>

<details>
<summary>R2 — Messaging and notifications · <a href="codex-jobs/refactor-messaging-notify.md">standalone brief</a></summary>

```markdown
# R2 — Messaging and notifications

- Depends on R1c and the Library–Media package pilot. Integrate after Chat and Vault seams, using the agreed Tasks queue port.
- Create `features/messaging-notify` (`@difm/messaging-notify`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own `main/{messaging*,notifications*,notification-*.ts,desktop-notification-adapter.ts}` and `renderer/pages/{messaging,notifications}`. Fold feature-specific domain and storage wiring from `packages/{messaging,notifications}` into the feature. Retain only independently reusable delivery/outbox machinery in the horizontal tier.
- Bind typed Zod procedures in app `main/composition/slices/messaging-notify.ts` for IPC and HTTP. Phone execution/history stays in Chat and queue display stays in Tasks. Use app `bridges/` for both, credentials, audio, plugin capabilities and native/browser sinks.
- Preserve outbox format, dedup keys, delivery receipts, idempotency, confirmation and approval, retention/unread, link routing, localization and subscriptions. Do not migrate the outbox or move vendor implementations out of plugins.
- Supply Notifications/Messaging Settings and dashboard contributions through composition and keep native settings actions separate from web links.
- Move owned commands, context and hooks as props, never a hooks Provider. Export delivery/read doubles and `run<Port>ContractTests(factory)` in `./testing` for memory and SQLite where persisted. No network work at import time or frozen-path changes.
- Done when local/scheduled/remote variants retain their existing behavior and owner and AI use the same command/context paths. Record non-growing baseline transfers.
- Mac: only `node --check` on applicable touched files. Report Cloud/owner disposable-channel approval, alerts, navigation and account-only cases in `development/`. Do not push.
```

</details>

<details>
<summary>R2 — Secrets, API keys and website logins · <a href="codex-jobs/refactor-secrets-vault.md">standalone brief</a></summary>

```markdown
# R2 — Secrets, API keys and website logins

- Depends on R1c and the Library–Media package pilot. Confirm Vault seams before Extensions and Messaging integrate, and coordinate backup compatibility with Admin.
- Create `features/secrets-vault` (`@difm/secrets-vault`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own `main/{secrets*,desktop-vault*,secret-*.ts,api-key*.ts,fast-api-keys.ts,login-approvals.ts,login-commands.ts,login-csv.ts,website-logins.ts}` and `renderer/pages/{Secrets.tsx,secrets-i18n.ts,secrets.css,passwords}`.
- Bind typed Zod procedures in app `main/composition/slices/secrets-vault.ts` for IPC and HTTP. Expose caller-scoped reference/status or credential-use ports to Extensions, Messaging, Chat and backups only through app `bridges/`. Do not move fast-API execution or OAuth policy here.
- Preserve the three key identities, environments, encrypted schemas, scopes, file paths and backup compatibility. No keychain, safeStorage, real profile reads or keyring migration in this move. Serialize consolidation later with Admin restore and rollback.
- Preserve login grants, redaction, approval, secret-once behavior and existing parity exemptions. Keep values out of logs, props, reports, tools and Admin contributions.
- Move owned command/context coverage and hooks as props, never a hooks Provider. Export fixture-only caller/status doubles and `run<Port>ContractTests(factory)` from `./testing` for memory and SQLite where persisted. Keep frozen paths unchanged.
- Done when credentials, status UI/chat and restore format are unchanged on both hosts. Document backup handoffs and non-growing baseline transfers.
- Mac: only `node --check` on applicable touched files. Report Cloud/owner scenarios for empty and legacy-shaped disposable profiles in `development/`. Do not push.
```

</details>

<details>
<summary>R2 — Extensions, plugins, skills and external MCP · <a href="codex-jobs/refactor-extensions.md">standalone brief</a></summary>

```markdown
# R2 — Extensions, plugins, skills and external MCP

- Depends on R1c, the Library–Media package pilot and Vault capability seams. Agree Chat, Views and Admin bindings before integration.
- Create `features/extensions` (`@difm/extensions`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own `main/{plugins,skills,browser-tab,computer-use,ainsep,action-modes,external-mcp*.ts,desktop-mcp-wiring.ts,mcp-ui-sandbox.ts,fast-api-executor.ts,web-tools.ts}` and the mapped plugin/package/skills/integrations/action-mode views. Keep vendor code and manifests in `plugins/agent/<id>`.
- Bind typed Zod procedures in app `main/composition/slices/extensions.ts` for IPC and HTTP. Use app `bridges/` for Chat tool availability, scoped Vault references and Views. Accept typed extension-point/command contributions from composition and hand Settings/health contributions to Admin the same way.
- Preserve MCP/OAuth grants, redaction, skill access policy, process isolation, WSS/stdio, approvals, optional missing-capability behavior and runtime-discovered paths. Retain `packages/mcp-oauth` and keep native host and companion packaging stable.
- Place the real-browser driver behind one static playwright-core adapter. Declare playwright-core where the adapter imports it and ship it in app production dependencies as planned. Keep root dev/eval resolution until those callers are repointed. Coordinate with Documents and the integrator. No browser download or real-account checks.
- Move owned command/context contributions and hooks as props, never a hooks Provider. Export port doubles and `run<Port>ContractTests(factory)` in `./testing` for memory and SQLite where persisted. Document intentional loader edges. Keep frozen paths unchanged.
- Done when both hosts preserve tool IDs, startup/compatibility state, consent and context. Record non-growing baseline transfers and packaging handoffs.
- Mac: only `node --check` on applicable touched files. Report Cloud and owner staged plugin/companion scenarios in `development/`. Do not push.
```

</details>

<details>
<summary>R2 — Administration, workspace and records · <a href="codex-jobs/refactor-admin.md">standalone brief</a></summary>

```markdown
# R2 — Administration, workspace and records

- Depends on R1c and the Library–Media package pilot. Prepare independently, then integrate after Settings, activity and Trash/backup seams. The coordinator owns the final shell slots.
- Create `features/admin` (`@difm/admin`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own `main/{trash,records,backups,command-activity.ts,run-activity.ts,tool-activity.ts,tool-row-summary.ts,dashboard.ts,dashboard-day.ts,saved-charts.ts,workspace-setup.ts}` and mapped Admin UI. Keep app-data transport and shared settings assembly in the app.
- Bind typed Zod procedures in app `main/composition/slices/admin.ts` for IPC and HTTP. Receive typed Settings, health and dashboard contributions from composition, including Notification, Messaging, Action Modes, Voice and Calendar. Do not implement sibling features in Admin.
- Use app `bridges/` for Trash providers (Chat, Library, Files, Views), undo and records queries. Preserve restore/purge behavior, retention, activity actor/undo, charts, setup and routes.
- Keep backup/restore formats, encryption and legacy key filenames stable. Serialize any Vault migration with Admin later and do not migrate SQL/storage here.
- Move owned command/read/context coverage. Inject hooks as props, never a hooks Provider. Export honest record/backup doubles and `run<Port>ContractTests(factory)` in `./testing` for memory and SQLite where persisted. Keep frozen paths unchanged.
- Done when both hosts preserve Settings, Dashboard, Activity, Setup and Trash controls and their AI equivalents. Record shared wiring requests and non-growing baseline transfers.
- Mac: only `node --check` on applicable touched files. Report Cloud/owner disposable restore, undo and Trash scenarios and storage risks in `development/`. Do not push.
```

</details>

<details>
<summary>R2 — Views and Design, outside the freeze · <a href="codex-jobs/refactor-views-design.md">standalone brief</a></summary>

```markdown
# R2 — Views and Design, outside the freeze

- Depends on R1c and the Library–Media package pilot. Agree the Documents, Library, Tasks, Admin and Extensions bridge contracts before integration.
- Create `features/views-design` (`@difm/views-design`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own eligible `main/{views,design}`, `renderer/pages/{design,playground,Playground.tsx,playground.css}` and `renderer/views` neighbors. Preserve all [13 frozen files](../refactor-plan-review-2026-12-06.md#corrected-slice-map) byte-for-byte and their relative entry points and CSS.
- If a move would break a frozen import, leave an acyclic app shim or defer the move. Record each pinned edge. Defer ScreenFrame and canvas engine/import changes to the verified Jini host migration.
- Bind typed Zod procedures in app `main/composition/slices/views-design.ts` for IPC and HTTP. Use app `bridges/` for record/task queries, Library image work, grants, embedded editors/slides/widgets and contributions consumed by Extensions and Admin.
- Keep ownership of `embedded-exports.ts`. Adopt an agreed Documents export port later, without duplicate vendor adapters. Preserve routes, layouts, grants, effect approvals, preview isolation and selection publication.
- Move eligible commands/context, views and catalogs. Inject hooks as props, never a hooks Provider. Export eligible port doubles and `run<Port>ContractTests(factory)` in `./testing` for memory and SQLite where persisted.
- Done when Views, Design and Playground preserve UI/AI behavior and every frozen path is unchanged. Record compatibility edges and baseline transfers.
- Mac: only `node --check` on applicable touched files. Report Cloud and owner open-canvas and UI/chat page-effects scenarios in `development/`. Do not push.
```

</details>

## Review run and results

- Read `AGENTS.md`, the job brief, master plan, audit and freeze/port input. Read the required private template sections and external guard sources in place. No template or guard source was copied into DIFM.
- The codebase graph tools were not exposed. Used Git-tracked path inventories and static source/import inspection. Mapped 142 immediate main entries and 58 immediate page entries to exactly one owner. Authored all 15 requested Wave 0–2 briefs.
- `npm ci` was required because `node_modules` was absent. The first attempt could not write to the default npm cache. Retried with an isolated temporary cache and browser downloads disabled. It completed with 1,345 packages added. npm reported existing dependency advisories (39) and install-script policy notices. No dependency changes or remediation attempted.
- This review changes Markdown only, so there was no JavaScript file to pass to `node --check`. No gates, lint, typecheck, builds, test suites, evals, journeys, browser runs or browser downloads. No code or frozen paths changed. No push.
